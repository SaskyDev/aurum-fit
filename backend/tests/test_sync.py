"""Pruebas de ejercicios, rutinas, descarga completa y cierre de sesión.

Ejecutar (desde backend/): uv run --env-file .env pytest
"""

import uuid

from fastapi.testclient import TestClient

from app import security
from app.main import app
from tests.test_sessions import make_account, put, strength_session  # noqa: F401 (fixture)

client = TestClient(app)


def exercise(ex_id="dataset-0001", name="Press banca"):
    return {"id": ex_id, "userId": "local-user", "name": name, "measurementType": "weight_reps",
            "source": "catalog", "muscles": {"direct": ["chest"], "secondary": ["triceps"]},
            "createdAt": "2026-12-01T10:00:00.000Z"}


def routine(updated_at="2026-12-10T10:00:00.000Z", name="Torso"):
    return {"id": f"routine-{uuid.uuid4()}", "userId": "local-user", "name": name,
            "accentColor": None, "mode": "log", "status": "active", "suggestedDayId": None,
            "days": [{"id": "day-1", "name": "Día A", "exercises": []}],
            "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": updated_at}


def test_dos_cuentas_pueden_tener_el_mismo_ejercicio_del_catalogo(make_account):
    """Los del catálogo tienen IDs fijos (dataset-0001): no deben chocar entre cuentas."""
    a, b = make_account(), make_account()
    assert client.put("/api/exercises/dataset-0001", json=exercise(), headers=a).status_code == 200
    renamed = exercise(name="Press de banca de B")
    assert client.put("/api/exercises/dataset-0001", json=renamed, headers=b).status_code == 200
    # Cada uno ve el suyo, y lo de B no ha pisado lo de A.
    assert client.get("/api/sync", headers=a).json()["exercises"][0]["name"] == "Press banca"
    assert client.get("/api/sync", headers=b).json()["exercises"][0]["name"] == "Press de banca de B"


def test_un_ejercicio_se_sobrescribe_con_lo_que_manda_el_movil(make_account):
    me = make_account()
    client.put("/api/exercises/dataset-0001", json=exercise(), headers=me)
    client.put("/api/exercises/dataset-0001", json=exercise(name="Press inclinado"), headers=me)
    exercises = client.get("/api/sync", headers=me).json()["exercises"]
    assert [e["name"] for e in exercises] == ["Press inclinado"]


def test_rutina_gana_la_version_mas_reciente(make_account):
    me = make_account()
    r = routine(updated_at="2026-12-10T10:00:00.000Z")
    assert client.put(f"/api/routines/{r['id']}", json=r, headers=me).status_code == 201
    newer = {**r, "name": "Torso nuevo", "updatedAt": "2026-12-11T10:00:00.000Z"}
    assert client.put(f"/api/routines/{r['id']}", json=newer, headers=me).json() == {"status": "stored"}
    # Un móvil atrasado manda la versión vieja: no se acepta y recibe la buena.
    stale = client.put(f"/api/routines/{r['id']}", json=r, headers=me).json()
    assert stale["status"] == "stale" and stale["routine"]["name"] == "Torso nuevo"
    assert client.get("/api/sync", headers=me).json()["routines"][0]["name"] == "Torso nuevo"


def test_otra_cuenta_no_pisa_mi_rutina(make_account):
    a, b = make_account(), make_account()
    r = routine()
    client.put(f"/api/routines/{r['id']}", json=r, headers=a)
    stolen = {**r, "name": "De B", "updatedAt": "2027-01-01T00:00:00.000Z"}
    assert client.put(f"/api/routines/{r['id']}", json=stolen, headers=b).status_code == 409
    assert client.get("/api/sync", headers=a).json()["routines"][0]["name"] == "Torso"
    assert client.get("/api/sync", headers=b).json()["routines"] == []


def test_la_descarga_devuelve_lo_mismo_que_se_subio(make_account):
    """Restaurar en un móvil nuevo: cada objeto vuelve idéntico, con sus campos extra."""
    me = make_account()
    s = strength_session()
    s["exercises"][0]["sets"][0]["campoQueLaApiNoConoce"] = "se conserva"
    r = routine()
    put(s, me)
    client.put(f"/api/routines/{r['id']}", json=r, headers=me)
    client.put("/api/exercises/dataset-0001", json=exercise(), headers=me)
    data = client.get("/api/sync", headers=me).json()
    # Idénticos, campo a campo: ni valores por defecto añadidos ni fechas reescritas.
    assert data["sessions"] == [s]
    assert data["routines"] == [r]
    assert data["exercises"] == [exercise()]


def test_la_descarga_no_mezcla_cuentas(make_account):
    a, b = make_account(), make_account()
    put(strength_session(), a)
    assert client.get("/api/sync", headers=b).json() == {"exercises": [], "routines": [], "sessions": [], "deletedRoutines": []}
    assert client.get("/api/sync").status_code == 401


def test_cerrar_sesion_anula_el_token(make_account):
    me = make_account()
    assert client.get("/api/me", headers=me).status_code == 200
    assert client.post("/api/auth/logout", headers=me).status_code == 204
    assert client.get("/api/me", headers=me).status_code == 401


def test_demasiados_fallos_bloquean_el_login(make_account):
    me = make_account()
    email = client.get("/api/me", headers=me).json()["email"]
    bad = {"email": email, "password": "no-es-la-buena"}
    for _ in range(security.MAX_FAILURES):
        assert client.post("/api/auth/login", json=bad).status_code == 401
    # Ni siquiera con la contraseña buena: el bloqueo frena el ataque.
    good = {"email": email, "password": "contraseña-larga"}
    assert client.post("/api/auth/login", json=good).status_code == 429
    security.clear_failures(email)
    assert client.post("/api/auth/login", json=good).status_code == 200


def test_borrar_una_rutina_la_quita_del_todo_y_solo_la_propia(make_account):
    mine, other = make_account(), make_account()
    body = {"id": f"routine-{uuid.uuid4()}", "name": "Pierna", "days": [],
            "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-01T10:00:00.000Z"}
    assert client.put(f"/api/routines/{body['id']}", json=body, headers=mine).status_code == 201

    # Otra cuenta no puede borrarla (204 igual, pero no pasa nada).
    assert client.delete(f"/api/routines/{body['id']}", headers=other).status_code == 204
    assert [r["id"] for r in client.get("/api/sync", headers=mine).json()["routines"]] == [body["id"]]

    assert client.delete(f"/api/routines/{body['id']}", headers=mine).status_code == 204
    assert client.get("/api/sync", headers=mine).json()["routines"] == []
    assert client.delete(f"/api/routines/{body['id']}", headers=mine).status_code == 204  # dos veces, sin error
    assert client.delete(f"/api/routines/{body['id']}").status_code == 401


def test_una_app_vieja_que_archiva_en_realidad_borra(make_account):
    mine = make_account()
    body = {"id": f"routine-{uuid.uuid4()}", "name": "Pierna", "days": [],
            "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-01T10:00:00.000Z"}
    client.put(f"/api/routines/{body['id']}", json=body, headers=mine)
    archived = {**body, "status": "archived", "updatedAt": "2026-12-02T10:00:00.000Z"}
    assert client.put(f"/api/routines/{body['id']}", json=archived, headers=mine).json() == {"status": "deleted"}
    assert client.get("/api/sync", headers=mine).json()["routines"] == []


def test_un_borrado_llega_a_los_otros_moviles_y_no_se_resucita(make_account):
    phone_a = make_account()
    info = client.get("/api/me", headers=phone_a).json()
    phone_b = {"Authorization": "Bearer " + client.post(
        "/api/auth/login", json={"email": info["email"], "password": "contraseña-larga"}
    ).json()["token"]}
    body = {"id": f"routine-{uuid.uuid4()}", "name": "Pierna", "days": [],
            "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-01T10:00:00.000Z"}
    client.put(f"/api/routines/{body['id']}", json=body, headers=phone_a)

    client.delete(f"/api/routines/{body['id']}", headers=phone_a)
    # El otro móvil se entera al descargar...
    assert client.get("/api/sync", headers=phone_b).json()["deletedRoutines"] == [body["id"]]
    # ...y si la vuelve a subir (aunque la haya tocado), no resucita.
    newer = {**body, "name": "Pierna editada", "updatedAt": "2026-12-05T10:00:00.000Z"}
    assert client.put(f"/api/routines/{body['id']}", json=newer, headers=phone_b).json() == {"status": "deleted"}
    assert client.get("/api/sync", headers=phone_b).json()["routines"] == []
