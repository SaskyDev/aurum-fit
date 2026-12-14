"""Contraseñas, tokens y quién es el usuario de cada petición."""

import hashlib
import os
import secrets
import time
from collections import defaultdict, deque
from datetime import timedelta
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, status

from app.db import DB, get_db, utcnow

# Argon2id: el algoritmo que recomienda OWASP para contraseñas. Es lento a
# propósito, para que probar millones de contraseñas robadas cueste muchísimo.
_hasher = PasswordHasher()

# Cuánto dura un login. Largo porque el móvil puede estar semanas sin conexión.
TOKEN_LIFETIME = timedelta(days=180)

# Hash de una contraseña cualquiera. Se usa cuando el email no existe para
# tardar lo mismo que si existiera: si no, midiendo el tiempo de respuesta se
# podría saber qué emails tienen cuenta.
_DUMMY_HASH = _hasher.hash("contraseña-que-no-es-de-nadie")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    """None = el email no existe: se verifica igual contra el hash falso y se responde que no."""
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except VerifyMismatchError:
        return False
    return password_hash is not None


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_token(db: DB, user_id: str) -> str:
    """Crea un login nuevo y devuelve el token. Solo se guarda su hash."""
    # 32 bytes aleatorios del sistema: imposible de adivinar.
    token = secrets.token_urlsafe(32)
    now = utcnow()
    with db.cursor() as cursor:
        cursor.execute(
            "INSERT INTO auth_tokens (token_hash, user_id, created_at, expires_at)"
            " VALUES (%s, %s, %s, %s)",
            (_token_hash(token), user_id, now, now + TOKEN_LIFETIME),
        )
    db.commit()
    return token


def current_user_id(
    db: Annotated[DB, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """Dependencia que protege una ruta: devuelve el ID del usuario del token.

    LA REGLA ANTI-IDOR: toda ruta con datos de usuario filtra por este ID, que
    sale del token. Nunca por un user_id que mande el móvil, porque ese se
    puede cambiar a mano para pedir los datos de otro.
    """
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Inicia sesión para continuar.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    # La cabecera llega como "Authorization: Bearer <token>".
    if not authorization or not authorization.startswith("Bearer "):
        raise unauthorized
    token = authorization.removeprefix("Bearer ")
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT user_id FROM auth_tokens WHERE token_hash = %s AND expires_at > %s",
            (_token_hash(token), utcnow()),
        )
        row = cursor.fetchone()
    if row is None:
        raise unauthorized
    return row["user_id"]


def revoke_other_tokens(db: DB, user_id: str, authorization: str | None) -> None:
    """Cierra la sesión en todos los móviles menos en el que hace la petición."""
    keep = _token_hash((authorization or "").removeprefix("Bearer "))
    with db.cursor() as cursor:
        cursor.execute("DELETE FROM auth_tokens WHERE user_id = %s AND token_hash <> %s", (user_id, keep))


def revoke_token(db: DB, authorization: str | None) -> None:
    """Cerrar sesión: el token deja de valer en el acto (por eso no es un JWT)."""
    if authorization and authorization.startswith("Bearer "):
        with db.cursor() as cursor:
            cursor.execute(
                "DELETE FROM auth_tokens WHERE token_hash = %s",
                (_token_hash(authorization.removeprefix("Bearer ")),),
            )
        db.commit()


# --- Freno a quien prueba contraseñas -----------------------------------------
# Con la API abierta a internet, alguien podría probar miles de contraseñas
# contra un email. Tras MAX_FAILURES fallos en WINDOW segundos, ese email queda
# bloqueado hasta que pasen. Se cuenta por email, no por IP, porque detrás del
# túnel de Tailscale todas las peticiones llegan con la misma IP.
# ponytail: en memoria y por proceso; se borra al reiniciar. Si un día hay
# varios procesos o servidores, pasarlo a la base de datos.
MAX_FAILURES = 10
WINDOW = 15 * 60
_failures: dict[str, deque[float]] = defaultdict(deque)


def _recent(email: str, now: float) -> deque[float]:
    attempts = _failures[email]
    while attempts and attempts[0] <= now - WINDOW:
        attempts.popleft()
    return attempts


def login_blocked(email: str) -> bool:
    return len(_recent(email, time.monotonic())) >= MAX_FAILURES


def record_failure(email: str) -> None:
    _recent(email, time.monotonic()).append(time.monotonic())


def clear_failures(email: str) -> None:
    _failures.pop(email, None)


def admin_emails() -> set[str]:
    return {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}


def is_admin(db: DB, user_id: str) -> bool:
    """La cuenta maestra: su email está en ADMIN_EMAILS del .env del servidor.

    Fuera del código a propósito: el repositorio es público.
    """
    admins = admin_emails()
    with db.cursor() as cursor:
        cursor.execute("SELECT email FROM users WHERE id = %s", (user_id,))
        row = cursor.fetchone()
    return bool(row) and row["email"] in admins
