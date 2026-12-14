"""Ejercicios, rutinas y la descarga completa para restaurar un móvil.

- Ejercicios: gana el móvil (se sobrescriben). Clave (cuenta, ID).
- Rutinas: gana el cambio más reciente (updatedAt).
- Descarga: devuelve las copias fieles (payload) de todo lo de la cuenta.
Todo se filtra por el usuario del token (anti-IDOR).
"""

import json
from datetime import datetime
from typing import Annotated, Any, Literal

import pymysql
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import Field

from app.db import DB, get_db, utcnow
from app.models import AppModel, payload_json, to_utc
from app.security import current_user_id

router = APIRouter(prefix="/api", tags=["sincronización"])

CONFLICT = "Ese ID ya pertenece a otra cuenta."


class ExerciseIn(AppModel):
    id: str = Field(max_length=64)
    name: str = Field(min_length=1, max_length=120)
    measurement_type: str = Field(default="weight_reps", max_length=30)
    source: str | None = Field(default=None, max_length=30)
    category: str | None = Field(default=None, max_length=60)
    equipment: str | None = Field(default=None, max_length=60)
    muscles: Any = None
    created_at: datetime


class RoutineIn(AppModel):
    id: str = Field(max_length=64)
    name: str = Field(min_length=1, max_length=120)
    mode: Literal["log", "guided"] = "log"
    accent_color: str | None = Field(default=None, max_length=20)
    status: Literal["active", "archived"] = "active"
    days: list[dict[str, Any]]
    created_at: datetime
    updated_at: datetime


def _routine(db: DB, routine_id: str) -> dict | None:
    with db.cursor() as cursor:
        cursor.execute("SELECT user_id, updated_at, payload FROM routines WHERE id = %s", (routine_id,))
        return cursor.fetchone()


def _check_path(path_id: str, body_id: str) -> None:
    if path_id != body_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El ID de la URL y el del cuerpo no coinciden.")


@router.put("/exercises/{exercise_id}")
def put_exercise(
    exercise_id: str,
    exercise: ExerciseIn,
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, str]:
    _check_path(exercise_id, exercise.id)
    # La clave es (user_id, id), así que el mismo ID en otra cuenta es otra
    # fila: no hay forma de pisar lo de nadie. Gana el móvil: si ya existe,
    # se sobrescribe; si no, se crea.
    with db.cursor() as cursor:
        cursor.execute(
            "INSERT INTO exercises (user_id, id, name, measurement_type, source, category,"
            " equipment, muscles, created_at, payload)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
            " ON DUPLICATE KEY UPDATE name = VALUES(name), measurement_type = VALUES(measurement_type),"
            " source = VALUES(source), category = VALUES(category), equipment = VALUES(equipment),"
            " muscles = VALUES(muscles), payload = VALUES(payload)",
            (
                user_id, exercise_id, exercise.name, exercise.measurement_type, exercise.source,
                exercise.category, exercise.equipment,
                json.dumps(exercise.muscles) if exercise.muscles else None,
                to_utc(exercise.created_at), payload_json(exercise),
            ),
        )
    db.commit()
    return {"status": "stored"}


@router.put("/routines/{routine_id}")
def put_routine(
    routine_id: str,
    routine: RoutineIn,
    response: Response,
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, Any]:
    _check_path(routine_id, routine.id)
    existing = _routine(db, routine_id)
    if existing and existing["user_id"] != user_id:
        raise HTTPException(status.HTTP_409_CONFLICT, CONFLICT)
    if _routine_deleted(db, routine_id, user_id):
        # Otro móvil de la cuenta la borró: el borrado gana. El móvil que la
        # sube la quitará al descargar.
        return {"status": "deleted"}
    if routine.status == "archived":
        # Una versión vieja de la app aún archiva al eliminar: se trata como
        # lo que es, un borrado.
        _delete_routine(db, routine_id, user_id)
        return {"status": "deleted"}
    incoming = to_utc(routine.updated_at)
    if existing and incoming <= existing["updated_at"]:
        # Llega una versión igual o más vieja que la guardada (otro móvil la
        # cambió después). No se toca nada y se devuelve la buena para que el
        # móvil se ponga al día.
        return {"status": "stale", "routine": json.loads(existing["payload"])}
    values = (
        routine.name, routine.mode, routine.accent_color, routine.status,
        json.dumps(routine.days, ensure_ascii=False), incoming, payload_json(routine),
    )
    try:
        with db.cursor() as cursor:
            if existing:
                cursor.execute(
                    "UPDATE routines SET name = %s, mode = %s, accent_color = %s, status = %s,"
                    " days = %s, updated_at = %s, payload = %s WHERE id = %s AND user_id = %s",
                    (*values, routine_id, user_id),
                )
            else:
                cursor.execute(
                    "INSERT INTO routines (name, mode, accent_color, status, days, updated_at,"
                    " payload, id, user_id, created_at)"
                    " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (*values, routine_id, user_id, to_utc(routine.created_at)),
                )
                response.status_code = status.HTTP_201_CREATED
        db.commit()
    except pymysql.err.IntegrityError:
        # Dos subidas simultáneas del mismo ID nuevo: la segunda pierde.
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, CONFLICT)
    return {"status": "stored"}


def _delete_routine(db: DB, routine_id: str, user_id: str) -> None:
    with db.cursor() as cursor:
        cursor.execute("DELETE FROM routines WHERE id = %s AND user_id = %s", (routine_id, user_id))
        # La lápida avisa a los otros móviles de la cuenta en su próxima descarga.
        cursor.execute(
            "INSERT INTO deleted_routines (user_id, routine_id, deleted_at) VALUES (%s, %s, %s)"
            " ON DUPLICATE KEY UPDATE deleted_at = VALUES(deleted_at)",
            (user_id, routine_id, utcnow()),
        )
    db.commit()


def _routine_deleted(db: DB, routine_id: str, user_id: str) -> bool:
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT 1 FROM deleted_routines WHERE user_id = %s AND routine_id = %s", (user_id, routine_id)
        )
        return cursor.fetchone() is not None


@router.delete("/routines/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_routine(
    routine_id: str,
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> None:
    """Borra una rutina de verdad. Solo la propia (el WHERE lleva user_id).
    204 aunque no exista: borrar dos veces no es un error, y así tampoco se
    puede usar para averiguar IDs de otras cuentas."""
    _delete_routine(db, routine_id, user_id)


@router.get("/sync")
def download_all(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, list[Any]]:
    """Todo lo de la cuenta, tal como lo mandó el móvil, para restaurarlo.

    ponytail: devuelve el historial entero en cada llamada. Con unos pocos
    usuarios sobra; si crece, añadir un parámetro "desde" (received_at).
    """
    result = {}
    with db.cursor() as cursor:
        for key, sql in (
            ("exercises", "SELECT payload FROM exercises WHERE user_id = %s ORDER BY created_at"),
            ("routines", "SELECT payload FROM routines WHERE user_id = %s ORDER BY created_at"),
            ("sessions", "SELECT payload FROM sessions WHERE user_id = %s ORDER BY started_at"),
        ):
            cursor.execute(sql, (user_id,))
            result[key] = [json.loads(row["payload"]) for row in cursor.fetchall()]
        cursor.execute("SELECT routine_id FROM deleted_routines WHERE user_id = %s", (user_id,))
        result["deletedRoutines"] = [row["routine_id"] for row in cursor.fetchall()]
    return result
