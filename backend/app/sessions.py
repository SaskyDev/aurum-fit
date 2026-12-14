"""Subida y listado de sesiones de entrenamiento.

Reglas (ver db/schema.sql):
- Solo suben sesiones TERMINADAS: son inmutables y no pueden entrar en conflicto.
- PUT con el ID del móvil: subir dos veces la misma sesión no la duplica.
- Todo se filtra por el usuario del token (anti-IDOR).
"""

import hashlib
import json
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
import pymysql
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from app.db import DB, get_db, utcnow
from app.security import current_user_id

router = APIRouter(prefix="/api/sessions", tags=["sesiones"])

Note = Annotated[str, Field(max_length=300)]


class AppModel(BaseModel):
    """Base de los modelos: acepta el JSON tal como lo guarda la app.

    La app escribe en camelCase (startedAt) y Python en snake_case (started_at);
    to_camel traduce de uno a otro. extra="ignore": los campos que la API aún no
    usa no hacen fallar la subida (el móvil puede ir por delante del servidor).
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class SetIn(AppModel):
    id: str = Field(max_length=64)
    order: int = Field(ge=1)
    plan_order: int | None = Field(default=None, ge=1)
    status: Literal["completed", "skipped"]
    set_type: Literal["effective", "approach", "warmup"] | None = None
    # Mismos rangos que la app (core.js) y que los CHECK de la base de datos.
    reps: int | None = Field(default=None, ge=1, le=1000)
    load_kg: float | None = Field(default=None, ge=0, le=2000)  # None ≠ 0 kg
    rir: int | None = Field(default=None, ge=0, le=5)
    rpe: float | None = Field(default=None, ge=0, le=10)
    note: Note = ""
    completed_at: datetime | None = None

    @model_validator(mode="after")
    def _done_or_skipped(self):
        # La misma regla que el CHECK chk_sets_completed de la base de datos,
        # pero aquí da un 422 claro en vez de un error de MariaDB.
        if self.status == "completed" and (self.reps is None or self.set_type is None):
            raise ValueError("Una serie hecha necesita repeticiones y tipo.")
        if self.status == "skipped" and (self.reps is not None or self.load_kg is not None):
            raise ValueError("Una serie anulada no lleva repeticiones ni peso.")
        return self


class ExerciseIn(AppModel):
    id: str = Field(max_length=64)
    exercise_id: str | None = Field(default=None, max_length=64)
    exercise_name: str = Field(min_length=1, max_length=120)
    order: int = Field(ge=1)
    status: Literal["active", "skipped"] = "active"
    is_extra: bool = False
    substituted_from: dict[str, Any] | None = None
    planned_sets: int = Field(default=0, ge=0)
    rep_min: int | None = Field(default=None, ge=1, le=1000)
    rep_max: int | None = Field(default=None, ge=1, le=1000)
    target_load_kg: float | None = Field(default=None, ge=0, le=2000)
    plan_note: Note = ""
    session_note: Note = ""
    sets: list[SetIn] = []


class SourceIn(AppModel):
    type: Literal["free", "routine_day"]
    routine_id: str | None = Field(default=None, max_length=64)
    label: str = Field(min_length=1, max_length=200)
    snapshot: dict[str, Any] | None = None


class CardioIn(AppModel):
    activity_type: str = Field(max_length=30)
    location_type: Literal["indoor", "outdoor"]
    source: str = Field(default="manual", max_length=20)
    distance_km: float | None = Field(default=None, ge=0, le=1000)
    duration_seconds: int | None = Field(default=None, ge=0)
    pace_seconds_per_km: int | None = Field(default=None, ge=0)
    pace_seconds_per100m: int | None = Field(default=None, ge=0)
    pace_seconds_per500m: int | None = Field(default=None, ge=0)
    average_speed_kmh: float | None = Field(default=None, ge=0)
    pool_lengths: int | None = Field(default=None, ge=0)
    pool_length_m: int | None = Field(default=None, ge=0)
    steps: int | None = Field(default=None, ge=0)
    elevation_gain_m: float | None = None
    incline_percent: float | None = None
    resistance_level: int | None = Field(default=None, ge=0)
    average_heart_rate_bpm: int | None = Field(default=None, ge=0)
    calories_kcal: int | None = Field(default=None, ge=0)
    cadence_per_minute: int | None = Field(default=None, ge=0)
    average_power_watts: int | None = Field(default=None, ge=0)
    note: Note = ""
    completed_at: datetime | None = None


class SessionIn(AppModel):
    id: str = Field(max_length=64)
    session_type: Literal["strength", "cardio"] = "strength"
    # Solo "completed": una sesión a medias aún cambia y no debe salir del móvil.
    status: Literal["completed"]
    started_at: datetime
    ended_at: datetime
    duration_seconds: int = Field(ge=0)
    source: SourceIn
    cardio: CardioIn | None = None
    exercises: list[ExerciseIn] = []


class SessionSummary(BaseModel):
    id: str
    label: str
    session_type: str
    started_at: datetime
    ended_at: datetime


def _utc(value: datetime | None) -> datetime | None:
    """La app manda "2026-12-14T18:00:00.000Z"; MariaDB guarda UTC sin zona."""
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(UTC).replace(tzinfo=None)


def _payload_hash(session: SessionIn) -> str:
    # sort_keys: el mismo contenido da siempre el mismo texto, y por tanto el
    # mismo hash, aunque las claves lleguen en otro orden.
    canonical = json.dumps(session.model_dump(mode="json"), sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest()


@router.put("/{session_id}")
def put_session(
    session_id: str,
    session: SessionIn,
    response: Response,
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, str]:
    if session.id != session_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "El ID de la URL y el de la sesión no coinciden.")
    digest = _payload_hash(session)

    with db.cursor() as cursor:
        cursor.execute("SELECT user_id, payload_hash FROM sessions WHERE id = %s", (session_id,))
        existing = cursor.fetchone()
    if existing:
        # Misma cuenta y mismo contenido: es un reintento. "Ya la tengo", sin
        # error, para que el móvil la quite de su cola de pendientes.
        if existing["user_id"] == user_id and existing["payload_hash"] == digest:
            return {"status": "already_stored"}
        # Contenido distinto, o una sesión de OTRA cuenta con ese ID: no se
        # toca nada. El mismo mensaje en los dos casos para no revelar que
        # ese ID existe en otra cuenta.
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe otra sesión con ese ID.")

    # Todo en una transacción: o se guarda la sesión entera (ejercicios, series
    # y cardio) o no se guarda nada. Nunca una sesión a medias.
    try:
        with db.cursor() as cursor:
            cursor.execute(
                "INSERT INTO sessions (id, user_id, session_type, source_type, routine_id, label,"
                " snapshot, started_at, ended_at, duration_seconds, received_at, payload_hash)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (
                    session.id, user_id, session.session_type, session.source.type,
                    session.source.routine_id, session.source.label,
                    json.dumps(session.source.snapshot) if session.source.snapshot else None,
                    _utc(session.started_at), _utc(session.ended_at), session.duration_seconds,
                    utcnow(), digest,
                ),
            )
            for ex in session.exercises:
                cursor.execute(
                    "INSERT INTO session_exercises (id, session_id, exercise_id, exercise_name,"
                    " position, status, is_extra, substituted_from, planned_sets, rep_min, rep_max,"
                    " target_load_kg, plan_note, session_note)"
                    " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (
                        ex.id, session.id, ex.exercise_id, ex.exercise_name, ex.order, ex.status,
                        ex.is_extra, json.dumps(ex.substituted_from) if ex.substituted_from else None,
                        ex.planned_sets, ex.rep_min, ex.rep_max, ex.target_load_kg,
                        ex.plan_note, ex.session_note,
                    ),
                )
                for s in ex.sets:
                    cursor.execute(
                        "INSERT INTO sets (id, session_exercise_id, position, plan_order, status,"
                        " set_type, reps, load_kg, rir, rpe, note, completed_at)"
                        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                        (
                            s.id, ex.id, s.order, s.plan_order, s.status, s.set_type, s.reps,
                            s.load_kg, s.rir, s.rpe, s.note, _utc(s.completed_at),
                        ),
                    )
            if session.cardio:
                c = session.cardio
                cursor.execute(
                    "INSERT INTO session_cardio (session_id, activity_type, location_type, source,"
                    " distance_km, duration_seconds, pace_seconds_per_km, pace_seconds_per_100m,"
                    " pace_seconds_per_500m, average_speed_kmh, pool_lengths, pool_length_m, steps,"
                    " elevation_gain_m, incline_percent, resistance_level, average_heart_rate_bpm,"
                    " calories_kcal, cadence_per_minute, average_power_watts, note, completed_at)"
                    " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,"
                    " %s, %s, %s, %s, %s)",
                    (
                        session.id, c.activity_type, c.location_type, c.source, c.distance_km,
                        c.duration_seconds, c.pace_seconds_per_km, c.pace_seconds_per100m,
                        c.pace_seconds_per500m, c.average_speed_kmh, c.pool_lengths,
                        c.pool_length_m, c.steps, c.elevation_gain_m, c.incline_percent,
                        c.resistance_level, c.average_heart_rate_bpm, c.calories_kcal,
                        c.cadence_per_minute, c.average_power_watts, c.note, _utc(c.completed_at),
                    ),
                )
        db.commit()
    except pymysql.err.IntegrityError:
        # P. ej. el ID de una serie ya existe en otra sesión. Gracias a la
        # transacción, rollback deshace TODO lo de esta sesión.
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "La sesión trae IDs que ya existen.")
    except Exception:
        db.rollback()
        raise
    response.status_code = status.HTTP_201_CREATED
    return {"status": "stored"}


@router.get("")
def list_sessions(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> list[SessionSummary]:
    """Las sesiones de la cuenta, de la más reciente a la más antigua."""
    with db.cursor() as cursor:
        # WHERE user_id = el del token: aquí está la regla anti-IDOR.
        cursor.execute(
            "SELECT id, label, session_type, started_at, ended_at FROM sessions"
            " WHERE user_id = %s ORDER BY started_at DESC",
            (user_id,),
        )
        return [SessionSummary(**row) for row in cursor.fetchall()]
