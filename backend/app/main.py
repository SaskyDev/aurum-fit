"""API de Aurum Fit.

Arrancar en el Mac (desde backend/):
    uv run --env-file .env uvicorn app.main:app --reload
Documentación automática del contrato: http://127.0.0.1:8000/docs
"""

import os
import uuid
from typing import Annotated

import pymysql
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field

from app.db import DB, get_db, utcnow
from app.security import (
    clear_failures,
    create_token,
    current_user_id,
    hash_password,
    is_admin,
    revoke_other_tokens,
    login_blocked,
    record_failure,
    revoke_token,
    verify_password,
)
from app.admin import public_router as accounts_router
from app.admin import router as admin_router
from app.feedback import router as feedback_router
from app.sessions import router as sessions_router
from app.sync import router as sync_router

app = FastAPI(title="Aurum Fit API", version="0.1.0")
# Cada recurso en su archivo; aquí solo se enchufan.
app.include_router(sessions_router)
app.include_router(sync_router)
app.include_router(feedback_router)
app.include_router(admin_router)
app.include_router(accounts_router)

# CORS: la app se sirve desde otra dirección (GitHub Pages, o localhost en
# desarrollo) y el navegador solo deja que hable con la API si la API dice
# explícitamente que ese origen está permitido. Lista cerrada, nunca "*".
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in os.environ.get("CORS_ORIGINS", "").split(",") if o],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


# --- Formas de los datos que entran y salen (el "contrato") ------------------
# FastAPI comprueba cada petición contra estas clases antes de ejecutar nada:
# un email mal escrito o una contraseña de 3 letras se rechazan con 422 sin que
# lleguen a la base de datos.


class Credentials(BaseModel):
    email: EmailStr
    # 8 es el mínimo que pide OWASP; 128 de máximo para que nadie mande un
    # texto de megas y haga trabajar a Argon2 en vano.
    password: str = Field(min_length=8, max_length=128)


class TokenOut(BaseModel):
    token: str
    user_id: str


class MeOut(BaseModel):
    id: str
    email: str
    # La app lo usa para enseñar herramientas solo de la cuenta maestra (la
    # demo). Las rutas de administración lo comprueban por su cuenta: esto es
    # solo para la pantalla, no una barrera de seguridad.
    is_admin: bool


# --- Rutas --------------------------------------------------------------------


@app.get("/api/health")
def health() -> dict[str, str]:
    """Para comprobar que la API está viva (lo usará el servidor)."""
    return {"status": "ok"}


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(data: Credentials, db: Annotated[DB, Depends(get_db)]) -> TokenOut:
    user_id = str(uuid.uuid4())
    # En minúsculas: Ana@x.com y ana@x.com son la misma cuenta.
    email = data.email.lower()
    try:
        with db.cursor() as cursor:
            cursor.execute(
                "INSERT INTO users (id, email, password_hash, created_at) VALUES (%s, %s, %s, %s)",
                (user_id, email, hash_password(data.password), utcnow()),
            )
        db.commit()
    except pymysql.err.IntegrityError:
        # La columna email es UNIQUE: la propia base de datos impide la cuenta doble.
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese email.")
    # Registrarse deja la sesión iniciada: no hace falta hacer login después.
    return TokenOut(token=create_token(db, user_id), user_id=user_id)


@app.post("/api/auth/login")
def login(data: Credentials, db: Annotated[DB, Depends(get_db)]) -> TokenOut:
    email = data.email.lower()
    if login_blocked(email):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiados intentos. Espera unos minutos y vuelve a probar.",
        )
    with db.cursor() as cursor:
        cursor.execute("SELECT id, password_hash FROM users WHERE email = %s", (email,))
        user = cursor.fetchone()
    # Mismo mensaje si el email no existe o si la contraseña está mal: así no
    # se puede usar el login para averiguar quién tiene cuenta.
    if not verify_password(user["password_hash"] if user else None, data.password):
        record_failure(email)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email o contraseña incorrectos.")
    clear_failures(email)
    return TokenOut(token=create_token(db, user["id"]), user_id=user["id"])


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


@app.put("/api/auth/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    data: PasswordChange,
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """Cada uno cambia la suya. Se pide la actual para que un móvil olvidado
    abierto no baste para quitarle la cuenta a nadie."""
    with db.cursor() as cursor:
        cursor.execute("SELECT email, password_hash FROM users WHERE id = %s", (user_id,))
        user = cursor.fetchone()
    if login_blocked(user["email"]):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Demasiados intentos. Espera unos minutos.")
    if not verify_password(user["password_hash"], data.current_password):
        record_failure(user["email"])
        raise HTTPException(status.HTTP_403_FORBIDDEN, "La contraseña actual no es correcta.")
    with db.cursor() as cursor:
        cursor.execute("UPDATE users SET password_hash = %s WHERE id = %s", (hash_password(data.new_password), user_id))
    # Este móvil sigue dentro; los demás tendrán que entrar con la nueva.
    revoke_other_tokens(db, user_id, authorization)
    db.commit()


@app.get("/api/me")
def me(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> MeOut:
    """Los datos de la cuenta con la que has entrado. Ejemplo de ruta protegida:
    el ID sale del token, así que es imposible pedir la cuenta de otro."""
    with db.cursor() as cursor:
        cursor.execute("SELECT id, email FROM users WHERE id = %s", (user_id,))
        return MeOut(**cursor.fetchone(), is_admin=is_admin(db, user_id))


@app.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    db: Annotated[DB, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """Borra el token con el que se llama. Sin token no hace nada (ya estás fuera)."""
    revoke_token(db, authorization)
