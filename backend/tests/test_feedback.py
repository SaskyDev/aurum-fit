"""Buzón de sugerencias: cualquiera escribe, solo el administrador lee."""

from fastapi.testclient import TestClient

from app import feedback
from app.db import connect
from app.main import app
from tests.test_sessions import make_account  # noqa: F401 (fixture)

client = TestClient(app)


def email_of(headers):
    return client.get("/api/me", headers=headers).json()["email"]


def cleanup(marker):
    db = connect()
    with db.cursor() as cursor:
        cursor.execute("DELETE FROM feedback WHERE message LIKE %s", (f"%{marker}%",))
    db.commit()
    db.close()


def test_se_puede_opinar_con_y_sin_cuenta_y_solo_el_admin_lo_lee(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", email_of(admin))
    try:
        assert client.post("/api/feedback", json={"message": "sin cuenta MARCA1"}).status_code == 201
        r = client.post("/api/feedback", json={"kind": "bug", "message": "con cuenta MARCA1"}, headers=user)
        assert r.status_code == 201

        # Ni sin cuenta ni con una cuenta normal se puede leer la lista.
        assert client.get("/api/feedback").status_code == 401
        assert client.get("/api/feedback", headers=user).status_code == 403

        items = [i for i in client.get("/api/feedback", headers=admin).json() if "MARCA1" in i["message"]]
        authors = {i["message"]: i["email"] for i in items}
        assert authors == {"sin cuenta MARCA1": None, "con cuenta MARCA1": email_of(user)}

        target = items[0]["id"]
        assert client.put(f"/api/feedback/{target}/done", headers=user).status_code == 403
        assert client.put(f"/api/feedback/{target}/done", headers=admin).status_code == 200
        done = {i["id"]: i["done"] for i in client.get("/api/feedback", headers=admin).json()}
        assert done[target] is True
    finally:
        cleanup("MARCA1")


def test_sin_admin_configurado_nadie_lee(make_account, monkeypatch):
    monkeypatch.delenv("ADMIN_EMAILS", raising=False)
    assert client.get("/api/feedback", headers=make_account()).status_code == 403


def test_mensajes_vacios_o_enormes_no_se_aceptan():
    assert client.post("/api/feedback", json={"message": "   "}).status_code == 422
    assert client.post("/api/feedback", json={"message": "x" * 1001}).status_code == 422


def test_el_freno_corta_los_envios_masivos(monkeypatch):
    monkeypatch.setattr(feedback, "MAX_PER_HOUR", 2)
    feedback._recent.clear()
    try:
        assert client.post("/api/feedback", json={"message": "freno MARCA2"}).status_code == 201
        assert client.post("/api/feedback", json={"message": "freno MARCA2"}).status_code == 201
        assert client.post("/api/feedback", json={"message": "freno MARCA2"}).status_code == 429
    finally:
        feedback._recent.clear()
        cleanup("MARCA2")


def test_me_dice_quien_es_la_cuenta_maestra(make_account, monkeypatch):
    admin, user = make_account(), make_account()
    monkeypatch.setenv("ADMIN_EMAILS", email_of(admin).upper())  # da igual mayúsculas
    assert client.get("/api/me", headers=admin).json()["is_admin"] is True
    assert client.get("/api/me", headers=user).json()["is_admin"] is False
