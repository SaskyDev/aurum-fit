"""Pruebas del registro y el login contra la MariaDB real de Docker.

Ejecutar (desde backend/, con la base de datos arrancada):
    uv run --env-file .env pytest
Cada prueba usa emails inventados y únicos, y al final borra esas cuentas.
"""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import app

client = TestClient(app)
PASSWORD = "una-contraseña-larga"


@pytest.fixture
def new_email():
    """Un email que no existe aún; la cuenta se borra al acabar la prueba."""
    email = f"prueba-{uuid.uuid4().hex[:12]}@test.aurum"
    yield email
    db = connect()
    with db.cursor() as cursor:
        # ON DELETE CASCADE se lleva también sus tokens.
        cursor.execute("DELETE FROM users WHERE email = %s", (email,))
    db.commit()
    db.close()


def register(email, password=PASSWORD):
    return client.post("/api/auth/register", json={"email": email, "password": password})


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_registro_devuelve_token_que_sirve(new_email):
    r = register(new_email)
    assert r.status_code == 201
    me = client.get("/api/me", headers=auth(r.json()["token"]))
    assert me.status_code == 200
    assert me.json()["email"] == new_email


def test_email_se_guarda_en_minusculas_y_no_se_repite(new_email):
    assert register(new_email.upper()).status_code == 201
    # Mismo email en otra combinación de mayúsculas: es la misma cuenta.
    assert register(new_email).status_code == 409


def test_login_correcto(new_email):
    register(new_email)
    r = client.post("/api/auth/login", json={"email": new_email, "password": PASSWORD})
    assert r.status_code == 200
    assert client.get("/api/me", headers=auth(r.json()["token"])).status_code == 200


def test_login_falla_igual_con_contraseña_mala_o_email_inexistente(new_email):
    register(new_email)
    wrong_password = client.post(
        "/api/auth/login", json={"email": new_email, "password": "otra-contraseña-x"}
    )
    no_account = client.post(
        "/api/auth/login", json={"email": "nadie-" + new_email, "password": PASSWORD}
    )
    assert wrong_password.status_code == no_account.status_code == 401
    # El mismo mensaje: el login no revela qué emails tienen cuenta.
    assert wrong_password.json() == no_account.json()


def test_contraseña_corta_se_rechaza_antes_de_llegar_a_la_bd(new_email):
    assert register(new_email, password="corta").status_code == 422


def test_sin_token_o_con_token_falso_no_se_entra():
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers=auth("inventado")).status_code == 401


def test_cada_token_solo_ve_su_propia_cuenta(new_email):
    """Anti-IDOR: con dos cuentas, cada token devuelve SOLO la suya."""
    other_email = "otra-" + new_email
    try:
        token_a = register(new_email).json()["token"]
        token_b = register(other_email).json()["token"]
        assert client.get("/api/me", headers=auth(token_a)).json()["email"] == new_email
        assert client.get("/api/me", headers=auth(token_b)).json()["email"] == other_email
    finally:
        db = connect()
        with db.cursor() as cursor:
            cursor.execute("DELETE FROM users WHERE email = %s", (other_email,))
        db.commit()
        db.close()


def test_la_contraseña_no_se_guarda_en_claro(new_email):
    register(new_email)
    db = connect()
    with db.cursor() as cursor:
        cursor.execute("SELECT password_hash FROM users WHERE email = %s", (new_email,))
        stored = cursor.fetchone()["password_hash"]
    db.close()
    assert PASSWORD not in stored
    assert stored.startswith("$argon2id$")
