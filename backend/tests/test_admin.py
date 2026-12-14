"""Cuenta maestra: ve quién usa la app y cuánto, nunca qué entrena."""

from fastapi.testclient import TestClient

from app.main import app
from tests.test_sessions import make_account, put, strength_session  # noqa: F401 (fixture)

client = TestClient(app)


def me(headers):
    return client.get("/api/me", headers=headers).json()


def test_la_maestra_ve_cuentas_con_recuentos_pero_no_entrenamientos(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    put(strength_session(), user)
    put(strength_session(), user)

    rows = {r["email"]: r for r in client.get("/api/admin/users", headers=admin).json()}
    row = rows[me(user)["email"]]
    assert row["sessions"] == 2 and row["routines"] == 0 and row["last_upload"]
    # Solo estos campos: ni sesiones, ni series, ni nada de lo que entrena.
    assert set(row) == {"id", "email", "created_at", "sessions", "routines", "last_upload"}


def test_una_cuenta_normal_no_ve_la_lista_ni_resetea(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    assert client.get("/api/admin/users", headers=user).status_code == 403
    assert client.get("/api/admin/users").status_code == 401
    r = client.put(f"/api/admin/users/{me(admin)['id']}/password", json={"password": "secuestrada-123"}, headers=user)
    assert r.status_code == 403


def test_resetear_cambia_la_contrasena_y_cierra_sus_sesiones(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    info = me(user)
    r = client.put(f"/api/admin/users/{info['id']}/password", json={"password": "nueva-clave-123"}, headers=admin)
    assert r.status_code == 204
    # Su token viejo ya no vale, la contraseña vieja tampoco y la nueva sí.
    assert client.get("/api/me", headers=user).status_code == 401
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "nueva-clave-123"}).status_code == 200


def test_resetear_una_cuenta_que_no_existe_da_404(make_account, monkeypatch):
    admin = make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    r = client.put("/api/admin/users/no-existe/password", json={"password": "nueva-clave-123"}, headers=admin)
    assert r.status_code == 404
