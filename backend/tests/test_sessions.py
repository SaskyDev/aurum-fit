"""Pruebas de la subida de sesiones contra la MariaDB real de Docker.

Ejecutar (desde backend/): uv run --env-file .env pytest
"""

import copy
import uuid

import pytest
from fastapi.testclient import TestClient

from app.db import connect
from app.main import app

client = TestClient(app)


def uid(prefix):
    return f"{prefix}-{uuid.uuid4()}"


@pytest.fixture
def make_account():
    """Crea cuentas de prueba (devuelve su cabecera de auth) y las borra al acabar."""
    emails = []

    def _make():
        email = f"prueba-{uuid.uuid4().hex[:12]}@test.aurum"
        emails.append(email)
        r = client.post("/api/auth/register", json={"email": email, "password": "contraseña-larga"})
        return {"Authorization": f"Bearer {r.json()['token']}"}

    yield _make
    db = connect()
    with db.cursor() as cursor:
        for email in emails:
            # La cascada borra también sus sesiones, ejercicios y series.
            cursor.execute("DELETE FROM users WHERE email = %s", (email,))
    db.commit()
    db.close()


def strength_session():
    """Una sesión de fuerza terminada, con la forma exacta que guarda la app."""
    return {
        "id": uid("session"),
        "sessionType": "strength",
        "status": "completed",
        "startedAt": "2026-12-14T17:00:00.000Z",
        "endedAt": "2026-12-14T18:05:00.000Z",
        "durationSeconds": 3900,
        "source": {"type": "routine_day", "routineId": uid("routine"), "label": "Torso · Día A",
                   "snapshot": {"routineName": "Torso", "routineDayName": "Día A"}},
        "cardio": None,
        "exercises": [{
            "id": uid("session-exercise"),
            "exerciseId": uid("exercise"),
            "exerciseName": "Press banca",
            "order": 1,
            "status": "active",
            "sets": [
                {"id": uid("set"), "order": 1, "status": "completed", "setType": "effective",
                 "reps": 8, "loadKg": 102.25, "rir": 2, "note": "",
                 "completedAt": "2026-12-14T17:10:00.000Z"},
                # Sin peso anotado (peso corporal): tiene que quedar NULL, no 0.
                {"id": uid("set"), "order": 2, "status": "completed", "setType": "effective",
                 "reps": 12, "loadKg": None, "completedAt": "2026-12-14T17:15:00.000Z"},
            ],
        }],
    }


def put(session, headers):
    return client.put(f"/api/sessions/{session['id']}", json=session, headers=headers)


def db_one(sql, params):
    db = connect()
    with db.cursor() as cursor:
        cursor.execute(sql, params)
        row = cursor.fetchone()
    db.close()
    return row


def test_subir_sesion_la_guarda_entera(make_account):
    me = make_account()
    s = strength_session()
    assert put(s, me).status_code == 201
    assert [x["id"] for x in client.get("/api/sessions", headers=me).json()] == [s["id"]]
    loads = db_one(
        "SELECT GROUP_CONCAT(IFNULL(load_kg, 'NULL') ORDER BY position) AS l FROM sets"
        " WHERE session_exercise_id = %s", (s["exercises"][0]["id"],))
    # 102,25 exacto (DECIMAL) y "sin peso" como NULL, no como 0.
    assert loads["l"] == "102.25,NULL"


def test_subirla_dos_veces_no_la_duplica(make_account):
    me = make_account()
    s = strength_session()
    assert put(s, me).status_code == 201
    second = put(s, me)
    # El reintento no es un error: "ya la tengo", para que el móvil la quite de pendientes.
    assert second.status_code == 200
    assert second.json() == {"status": "already_stored"}
    assert len(client.get("/api/sessions", headers=me).json()) == 1


def test_mismo_id_con_otro_contenido_se_rechaza_y_se_conserva_la_primera(make_account):
    me = make_account()
    s = strength_session()
    put(s, me)
    changed = copy.deepcopy(s)
    changed["exercises"][0]["sets"][0]["reps"] = 20
    assert put(changed, me).status_code == 409
    reps = db_one("SELECT reps FROM sets WHERE id = %s", (s["exercises"][0]["sets"][0]["id"],))
    assert reps["reps"] == 8  # el historial no se reescribe


def test_una_sesion_en_curso_no_se_acepta(make_account):
    s = strength_session()
    s["status"] = "in_progress"
    assert put(s, make_account()).status_code == 422


def test_datos_fuera_de_rango_no_se_aceptan(make_account):
    me = make_account()
    s = strength_session()
    s["exercises"][0]["sets"][0]["reps"] = 0
    assert put(s, me).status_code == 422
    s = strength_session()
    del s["exercises"][0]["sets"][0]["reps"]  # serie "hecha" sin repeticiones
    assert put(s, me).status_code == 422


def test_sin_token_no_se_sube_nada():
    assert put(strength_session(), {}).status_code == 401


def test_otra_cuenta_no_ve_ni_pisa_mis_sesiones(make_account):
    """Anti-IDOR: B no ve las sesiones de A ni puede sobrescribirlas con su ID."""
    a, b = make_account(), make_account()
    s = strength_session()
    put(s, a)
    assert client.get("/api/sessions", headers=b).json() == []
    stolen = copy.deepcopy(s)
    stolen["source"]["label"] = "Pisada por B"
    assert put(stolen, b).status_code == 409
    owner = db_one("SELECT label FROM sessions WHERE id = %s", (s["id"],))
    assert owner["label"] == "Torso · Día A"
    assert [x["id"] for x in client.get("/api/sessions", headers=a).json()] == [s["id"]]


def test_si_algo_falla_no_queda_media_sesion(make_account):
    """Una serie con un ID ya usado hace fallar la subida: no queda NADA guardado."""
    me = make_account()
    first = strength_session()
    put(first, me)
    broken = strength_session()
    broken["exercises"][0]["sets"][1]["id"] = first["exercises"][0]["sets"][0]["id"]
    assert put(broken, me).status_code == 409
    assert db_one("SELECT COUNT(*) AS n FROM sessions WHERE id = %s", (broken["id"],))["n"] == 0
    assert db_one("SELECT COUNT(*) AS n FROM session_exercises WHERE session_id = %s",
                  (broken["id"],))["n"] == 0


def test_sesion_de_cardio(make_account):
    me = make_account()
    s = strength_session()
    s.update(sessionType="cardio", exercises=[], cardio={
        "activityType": "run", "locationType": "outdoor", "distanceKm": 5.2,
        "durationSeconds": 1680, "paceSecondsPerKm": 323, "steps": None,
        "completedAt": "2026-12-14T18:00:00.000Z"})
    assert put(s, me).status_code == 201
    row = db_one("SELECT distance_km, steps FROM session_cardio WHERE session_id = %s", (s["id"],))
    assert float(row["distance_km"]) == 5.2 and row["steps"] is None
