"""API de Aurum Fit.

Arrancar en el Mac (desde backend/):
    uv run --env-file .env uvicorn app.main:app --reload
Documentación automática del contrato: http://127.0.0.1:8000/docs
"""

import uuid
from typing import Annotated

import pymysql
from fastapi import Depends, FastAPI, HTTPException, status
from pydantic import BaseModel, EmailStr, Field

from app.db import DB, get_db, utcnow
from app.security import create_token, current_user_id, hash_password, verify_password
from app.sessions import router as sessions_router

app = FastAPI(title="Aurum Fit API", version="0.1.0")
# Cada recurso en su archivo; aquí solo se enchufan.
app.include_router(sessions_router)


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
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT id, password_hash FROM users WHERE email = %s",
            (data.email.lower(),),
        )
        user = cursor.fetchone()
    # Mismo mensaje si el email no existe o si la contraseña está mal: así no
    # se puede usar el login para averiguar quién tiene cuenta.
    if not verify_password(user["password_hash"] if user else None, data.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email o contraseña incorrectos.")
    return TokenOut(token=create_token(db, user["id"]), user_id=user["id"])


@app.get("/api/me")
def me(
    user_id: Annotated[str, Depends(current_user_id)],
    db: Annotated[DB, Depends(get_db)],
) -> MeOut:
    """Los datos de la cuenta con la que has entrado. Ejemplo de ruta protegida:
    el ID sale del token, así que es imposible pedir la cuenta de otro."""
    with db.cursor() as cursor:
        cursor.execute("SELECT id, email FROM users WHERE id = %s", (user_id,))
        return MeOut(**cursor.fetchone())
