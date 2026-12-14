"""Herramientas de la cuenta maestra (el administrador).

Límite a propósito: el administrador ve QUIÉN usa la app y CUÁNTO, nunca QUÉ
entrena. Ni sesiones, ni series, ni rutinas de otra persona. A los usuarios se
les ha dicho que nadie más ve sus datos, y es un dato de salud.
"""

import secrets
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.db import DB, get_db, utcnow
from app.security import admin_emails, current_user_id, hash_password, is_admin

router = APIRouter(prefix="/api/admin", tags=["administración"])
public_router = APIRouter(tags=["cuentas"])


def require_admin(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> str:
    if not is_admin(db, user_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo la cuenta maestra puede hacer esto.")
    return user_id


class UserSummary(BaseModel):
    id: str
    email: str
    created_at: datetime
    sessions: int
    routines: int
    last_upload: datetime | None
    is_admin: bool  # la cuenta maestra; el resto son usuarios normales


class TemporaryPassword(BaseModel):
    password: str


# Sin letras ni números que se confundan al copiarla a mano (l/1, o/0).
ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


@router.get("/users")
def list_users(
    _: Annotated[str, Depends(require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> list[UserSummary]:
    """Cuentas con recuentos. Solo COUNT y MAX: ningún contenido de entrenamiento."""
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT u.id, u.email, u.created_at,"
            " (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sessions,"
            # Solo las activas: las archivadas la persona ya no las ve en su móvil.
            " (SELECT COUNT(*) FROM routines r WHERE r.user_id = u.id AND r.status = 'active') AS routines,"
            " (SELECT MAX(s.received_at) FROM sessions s WHERE s.user_id = u.id) AS last_upload"
            " FROM users u ORDER BY u.created_at DESC"
        )
        rows = cursor.fetchall()
    admins = admin_emails()
    # La cuenta maestra primero; después, las más nuevas.
    users = [UserSummary(**row, is_admin=row["email"] in admins) for row in rows]
    return sorted(users, key=lambda u: not u.is_admin)


@router.put("/users/{user_id}/password")
def reset_password(
    user_id: str,
    _: Annotated[str, Depends(require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> TemporaryPassword:
    """Para quien la ha olvidado (no hay recuperación por email). Se genera una
    provisional; el administrador se la pasa y la persona la cambia al entrar."""
    password = "".join(secrets.choice(ALPHABET) for _ in range(10))
    with db.cursor() as cursor:
        cursor.execute("UPDATE users SET password_hash = %s WHERE id = %s", (hash_password(password), user_id))
        if cursor.rowcount == 0:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Esa cuenta no existe.")
        # Se cierran todas sus sesiones abiertas: si alguien le robó la
        # contraseña, también pierde el acceso.
        cursor.execute("DELETE FROM auth_tokens WHERE user_id = %s", (user_id,))
    db.commit()
    return TemporaryPassword(password=password)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: str,
    admin_id: Annotated[str, Depends(require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> None:
    """Borra una cuenta y todo lo suyo del servidor (por si hay un problema con
    alguien). Las claves foráneas en cascada se llevan sesiones, series,
    rutinas, ejercicios y tokens; sus sugerencias se quedan, sin autor.
    Su app, al conectarse, vacía también el móvil (ver account_deleted)."""
    if user_id == admin_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La cuenta maestra no se puede borrar desde aquí.")
    with db.cursor() as cursor:
        cursor.execute("DELETE FROM users WHERE id = %s", (user_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Esa cuenta no existe.")
        # Se recuerda el ID para que su app vacíe el móvil al conectarse.
        cursor.execute("INSERT INTO deleted_accounts (user_id, deleted_at) VALUES (%s, %s)", (user_id, utcnow()))
    db.commit()


@public_router.get("/api/accounts/{user_id}/deleted")
def account_deleted(user_id: str, db: Annotated[DB, Depends(get_db)]) -> dict[str, bool]:
    """Sin login a propósito: la app lo pregunta justo cuando su token ya no
    vale. El ID es un UUID que solo conoce ese móvil, y la respuesta solo dice
    sí o no."""
    with db.cursor() as cursor:
        cursor.execute("SELECT 1 FROM deleted_accounts WHERE user_id = %s", (user_id,))
        return {"deleted": cursor.fetchone() is not None}
