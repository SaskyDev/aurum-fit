"""Herramientas de la cuenta maestra (el administrador).

Límite a propósito: el administrador ve QUIÉN usa la app y CUÁNTO, nunca QUÉ
entrena. Ni sesiones, ni series, ni rutinas de otra persona. A los usuarios se
les ha dicho que nadie más ve sus datos, y es un dato de salud.
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.db import DB, get_db
from app.security import current_user_id, hash_password, is_admin

router = APIRouter(prefix="/api/admin", tags=["administración"])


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


class NewPassword(BaseModel):
    password: str = Field(min_length=8, max_length=128)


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
            " (SELECT COUNT(*) FROM routines r WHERE r.user_id = u.id) AS routines,"
            " (SELECT MAX(s.received_at) FROM sessions s WHERE s.user_id = u.id) AS last_upload"
            " FROM users u ORDER BY u.created_at DESC"
        )
        return [UserSummary(**row) for row in cursor.fetchall()]


@router.put("/users/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(
    user_id: str,
    data: NewPassword,
    _: Annotated[str, Depends(require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> None:
    """Para quien ha olvidado su contraseña (la app no tiene recuperación por email)."""
    with db.cursor() as cursor:
        cursor.execute("UPDATE users SET password_hash = %s WHERE id = %s", (hash_password(data.password), user_id))
        if cursor.rowcount == 0:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Esa cuenta no existe.")
        # Se cierran todas sus sesiones abiertas: si alguien le robó la
        # contraseña, también pierde el acceso.
        cursor.execute("DELETE FROM auth_tokens WHERE user_id = %s", (user_id,))
    db.commit()
