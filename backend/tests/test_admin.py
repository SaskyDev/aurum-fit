"""Cuenta maestra: ve quién usa la app y cuánto, nunca qué entrena."""

from uuid import uuid4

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
    assert set(row) == {"id", "email", "created_at", "sessions", "routines", "last_upload", "is_admin"}
    assert row["is_admin"] is False and rows[me(admin)["email"]]["is_admin"] is True
    assert client.get("/api/admin/users", headers=admin).json()[0]["email"] == me(admin)["email"]  # la maestra, primera


def test_una_cuenta_normal_no_ve_la_lista_ni_resetea(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    assert client.get("/api/admin/users", headers=user).status_code == 403
    assert client.get("/api/admin/users").status_code == 401
    r = client.put(f"/api/admin/users/{me(admin)['id']}/password", headers=user)
    assert r.status_code == 403


def test_resetear_genera_una_provisional_y_cierra_sus_sesiones(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    info = me(user)
    r = client.put(f"/api/admin/users/{info['id']}/password", headers=admin)
    assert r.status_code == 200
    temporary = r.json()["password"]
    assert len(temporary) == 10
    # Su token viejo ya no vale, la contraseña vieja tampoco y la provisional sí.
    assert client.get("/api/me", headers=user).status_code == 401
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": info["email"], "password": temporary}).status_code == 200
    # Dos reseteos no dan la misma.
    assert client.put(f"/api/admin/users/{info['id']}/password", headers=admin).json()["password"] != temporary


def test_resetear_una_cuenta_que_no_existe_da_404(make_account, monkeypatch):
    admin = make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    r = client.put("/api/admin/users/no-existe/password", headers=admin)
    assert r.status_code == 404


def test_cada_uno_cambia_su_contrasena_con_la_actual(make_account):
    phone, user = make_account(), None
    info = me(phone)
    # Segundo móvil de la misma cuenta.
    other = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}).json()["token"]}

    bad = client.put("/api/auth/password", json={"current_password": "no-es-esta", "new_password": "otra-clave-123"}, headers=phone)
    assert bad.status_code == 403
    assert client.put("/api/auth/password", json={"current_password": "contraseña-larga", "new_password": "corta"}, headers=phone).status_code == 422
    assert client.put("/api/auth/password", json={"current_password": "contraseña-larga", "new_password": "otra-clave-123"}).status_code == 401

    ok = client.put("/api/auth/password", json={"current_password": "contraseña-larga", "new_password": "otra-clave-123"}, headers=phone)
    assert ok.status_code == 204
    assert client.get("/api/me", headers=phone).status_code == 200  # este móvil sigue dentro
    assert client.get("/api/me", headers=other).status_code == 401  # el otro, fuera
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "otra-clave-123"}).status_code == 200


def test_la_maestra_borra_una_cuenta_y_todo_lo_suyo(make_account, monkeypatch):
    admin, user, other = make_account(), make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    info = me(user)
    put(strength_session(), user)
    put(strength_session(), other)

    # Una cuenta normal no puede borrar a nadie, y la maestra no se borra a sí misma.
    assert client.delete(f"/api/admin/users/{me(other)['id']}", headers=user).status_code == 403
    assert client.delete(f"/api/admin/users/{me(admin)['id']}", headers=admin).status_code == 400

    assert client.delete(f"/api/admin/users/{info['id']}", headers=admin).status_code == 204
    assert client.get("/api/me", headers=user).status_code == 401  # fuera
    assert client.post("/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}).status_code == 401
    emails = [r["email"] for r in client.get("/api/admin/users", headers=admin).json()]
    assert info["email"] not in emails
    # Las sesiones de las demás cuentas siguen ahí.
    assert len(client.get("/api/sessions", headers=other).json()) == 1
    assert client.delete(f"/api/admin/users/{info['id']}", headers=admin).status_code == 404
    # Su app puede saber que la cuenta se borró (y vaciar el móvil); otra no.
    assert client.get(f"/api/accounts/{info['id']}/deleted").json() == {"deleted": True}
    assert client.get(f"/api/accounts/{me(other)['id']}/deleted").json() == {"deleted": False}


def test_cuentas_solo_cuenta_las_rutinas_activas(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", me(admin)["email"])
    for i, status_ in enumerate(["active", "active", "archived"]):
        body = {"id": f"routine-{uuid4()}", "name": f"Rutina {i}", "status": status_, "days": [],
                "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-01T10:00:00.000Z"}
        assert client.put(f"/api/routines/{body['id']}", json=body, headers=user).status_code < 300
    rows = {r["email"]: r for r in client.get("/api/admin/users", headers=admin).json()}
    assert rows[me(user)["email"]]["routines"] == 2
