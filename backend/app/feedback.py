"""Buzón de sugerencias: cualquiera escribe, solo el administrador lee."""

import os
import time
from collections import deque
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

from app.db import DB, get_db, utcnow
from app.security import current_user_id

router = APIRouter(prefix="/api/feedback", tags=["sugerencias"])

# Freno global: la API está abierta a internet y se puede enviar sin cuenta,
# así que alguien podría llenar la tabla a base de envíos automáticos.
# ponytail: en memoria y para todos a la vez. Si molesta a usuarios reales,
# contar por cuenta o por IP.
MAX_PER_HOUR = 60
_recent: deque[float] = deque()


class FeedbackIn(BaseModel):
    kind: Literal["idea", "bug", "other"] = "idea"
    message: str = Field(min_length=3, max_length=1000)


class FeedbackOut(BaseModel):
    id: int
    kind: str
    message: str
    created_at: datetime
    email: str | None
    done: bool


def _optional_user(
    db: Annotated[DB, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> str | None:
    """El usuario si manda token válido; None si escribe sin cuenta."""
    if not authorization:
        return None
    try:
        return current_user_id(db, authorization)
    except HTTPException:
        return None


def _require_admin(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> str:
    # Los emails de administrador viven en el .env del servidor, no en el
    # código: el repositorio es público.
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}
    with db.cursor() as cursor:
        cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
        row = cursor.fetchone()
    if not row or row["email"] not in admins:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo el administrador puede ver las sugerencias.")
    return user_id


@router.post("", status_code=status.HTTP_201_CREATED)
def send_feedback(
    data: FeedbackIn,
    user_id: Annotated[str | None, Depends(_optional_user)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, str]:
    now = time.monotonic()
    while _recent and _recent[0] <= now - 3600:
        _recent.popleft()
    if len(_recent) >= MAX_PER_HOUR:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Demasiados envíos ahora mismo. Prueba más tarde.")
    message = data.message.strip()
    if len(message) < 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Escribe un poco más.")
    with db.cursor() as cursor:
        cursor.execute(
            "INSERT INTO feedback (user_id, kind, message, created_at) VALUES (%s, %s, %s, %s)",
            (user_id, data.kind, message, utcnow()),
        )
    db.commit()
    _recent.append(now)
    return {"status": "stored"}


@router.get("")
def list_feedback(
    _: Annotated[str, Depends(_require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> list[FeedbackOut]:
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT f.id, f.kind, f.message, f.created_at, f.done, u.email FROM feedback f"
            " LEFT JOIN users u ON u.id = f.user_id ORDER BY f.done, f.created_at DESC"
        )
        return [FeedbackOut(**row) for row in cursor.fetchall()]


@router.put("/{feedback_id}/done")
def mark_done(
    feedback_id: int,
    _: Annotated[str, Depends(_require_admin)],
    db: Annotated[DB, Depends(get_db)],
) -> dict[str, str]:
    with db.cursor() as cursor:
        cursor.execute("UPDATE feedback SET done = NOT done WHERE id = %s", (feedback_id,))
    db.commit()
    return {"status": "ok"}
