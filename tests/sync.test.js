import assert from "node:assert/strict";
import test from "node:test";

import { createEmptyState, seedDemoData } from "../core.js";
import {
  AuthError,
  countPending,
  loadMarks,
  mergeRemote,
  pendingChanges,
  saveMarks,
  syncOnce,
} from "../sync.js";
import * as sync from "../sync.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

// Un móvil con historial real: la demo de la app sin la marca de demo.
function phoneWithHistory() {
  const state = createEmptyState();
  seedDemoData(state);
  for (const list of [state.training.sessions, state.training.routines, state.training.exercises]) {
    list.forEach((item) => { delete item.isDemo; });
  }
  return state;
}

// Servidor falso en memoria con las mismas reglas que la API real.
function fakeServer() {
  const db = { exercises: new Map(), routines: new Map(), sessions: new Map() };
  const calls = [];
  const fetchImpl = async (url, { method, headers, body }) => {
    const path = new URL(url).pathname;
    calls.push(`${method} ${path}`);
    const reply = (status, data) => ({ status, json: async () => data });
    if (headers.Authorization !== "Bearer t") return reply(401, { detail: "Inicia sesión para continuar." });
    if (method === "GET" && path === "/api/sync") {
      return reply(200, Object.fromEntries(Object.entries(db).map(([k, v]) => [k, [...v.values()]])));
    }
    const [, , kind, id] = path.split("/");
    const item = JSON.parse(body);
    const stored = db[kind].get(decodeURIComponent(id));
    if (kind === "routines" && stored && new Date(item.updatedAt) <= new Date(stored.updatedAt)) {
      return reply(200, { status: "stale", routine: stored });
    }
    if (kind === "sessions" && stored) {
      return JSON.stringify(stored) === JSON.stringify(item)
        ? reply(200, { status: "already_stored" })
        : reply(409, { detail: "Ya existe otra sesión con ese ID." });
    }
    db[kind].set(item.id, structuredClone(item));
    return reply(201, { status: "stored" });
  };
  return { db, calls, fetchImpl };
}

function phone(state, server) {
  const storage = memoryStorage();
  const holder = { state };
  const run = () => syncOnce({
    base: "https://api.test",
    account: { token: "t", userId: "u1", email: "a@test" },
    storage,
    getState: () => holder.state,
    applyRemote: (merge) => {
      const next = structuredClone(holder.state);
      const added = merge(next);
      holder.state = next;
      return added;
    },
    fetchImpl: server.fetchImpl,
  });
  return { holder, storage, run };
}

test("la primera vez que se entra con cuenta se sube todo lo real, y solo una vez", async () => {
  const state = phoneWithHistory();
  const completed = state.training.sessions.filter((s) => s.status === "completed").length;
  const server = fakeServer();
  const { holder, storage, run } = phone(state, server);

  const report = await run();
  assert.equal(server.db.sessions.size, completed);
  assert.equal(server.db.routines.size, state.training.routines.length);
  assert.equal(report.rejected, 0);
  assert.equal(report.pending, 0);

  // Segunda vuelta: nada que subir.
  server.calls.length = 0;
  await run();
  assert.deepEqual(server.calls, ["GET /api/sync"]);
  assert.equal(countPending(holder.state, loadMarks(storage, "u1")), 0);
});

test("la demo y la sesión en curso no salen del móvil", () => {
  const state = createEmptyState();
  seedDemoData(state);
  const inProgress = { ...structuredClone(state.training.sessions.at(-1)), id: "s-live", status: "in_progress" };
  delete inProgress.isDemo;
  state.training.sessions.push(inProgress);
  const pending = pendingChanges(state, loadMarks(memoryStorage(), "u1"));
  assert.deepEqual(pending, { exercises: [], routines: [], sessions: [], deletedRoutines: [] });
});

test("un móvil nuevo recupera exactamente el historial de la cuenta", async () => {
  const server = fakeServer();
  const original = phoneWithHistory();
  await phone(original, server).run();

  const fresh = phone(createEmptyState(), server);
  const report = await fresh.run();
  const ids = (s) => s.training.sessions.filter((x) => x.status === "completed").map((x) => x.id).sort();
  assert.deepEqual(ids(fresh.holder.state), ids(original));
  assert.equal(report.uploaded, 0); // lo recuperado no se vuelve a subir
  const pick = (s, id) => s.training.sessions.find((x) => x.id === id);
  const sample = ids(original)[0];
  assert.deepEqual(pick(fresh.holder.state, sample), pick(original, sample));
});

test("de una rutina gana la versión más reciente, venga de donde venga", () => {
  const state = phoneWithHistory();
  const marks = loadMarks(memoryStorage(), "u1");
  const local = state.training.routines[0];
  const older = { ...structuredClone(local), name: "Vieja", updatedAt: "2000-01-01T00:00:00.000Z" };
  mergeRemote(state, { routines: [older] }, marks);
  assert.equal(state.training.routines[0].name, local.name);

  const newer = { ...structuredClone(local), name: "Nueva", updatedAt: "2999-01-01T00:00:00.000Z" };
  mergeRemote(state, { routines: [newer] }, marks);
  assert.equal(state.training.routines[0].name, "Nueva");
});

test("lo que llega del servidor nunca pisa una sesión del móvil", () => {
  const state = phoneWithHistory();
  const local = state.training.sessions[0];
  const tampered = { ...structuredClone(local), durationSeconds: 1 };
  const added = mergeRemote(state, { sessions: [tampered] }, loadMarks(memoryStorage(), "u1"));
  assert.equal(added.sessions, 0);
  assert.notEqual(state.training.sessions[0].durationSeconds, 1);
});

test("una sesión que el servidor rechaza se aparta y no se reintenta en bucle", async () => {
  const server = fakeServer();
  const state = phoneWithHistory();
  const victim = state.training.sessions.find((s) => s.status === "completed");
  server.db.sessions.set(victim.id, { ...victim, durationSeconds: 1 }); // mismo ID, otro contenido
  const { run } = phone(state, server);
  const report = await run();
  assert.equal(report.rejected, 1);
  server.calls.length = 0;
  await run();
  assert.ok(!server.calls.some((call) => call.includes(victim.id)));
});

test("un token caducado avisa para volver a entrar", async () => {
  const server = fakeServer();
  const { storage, holder } = phone(phoneWithHistory(), server);
  saveMarks(storage, "u1", loadMarks(storage, "u1"));
  await assert.rejects(
    syncOnce({
      base: "https://api.test",
      account: { token: "caducado", userId: "u1", email: "a@test" },
      storage,
      getState: () => holder.state,
      applyRemote: () => ({ sessions: 0, routines: 0, exercises: 0 }),
      fetchImpl: server.fetchImpl,
    }),
    AuthError,
  );
});

test("el buzón pinta los mensajes como texto, nunca como HTML", async () => {
  // Cualquiera puede escribir una sugerencia y solo el administrador las lee:
  // si se pintaran con innerHTML, un mensaje con <script> o <img onerror>
  // ejecutaría código en la sesión del administrador.
  const fs = await import("node:fs");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const inbox = app.slice(app.indexOf("async function renderFeedbackInbox"), app.indexOf('$("feedbackForm")'));
  assert.match(inbox, /text\.textContent = item\.message/);
  assert.doesNotMatch(inbox, /innerHTML|insertAdjacentHTML/);
});

test("cargar la demo es solo de la cuenta maestra", async () => {
  // La tarjeta empieza oculta en el HTML y solo se enseña a la cuenta maestra
  // (o a quien ya tiene la demo cargada, para que pueda quitarla).
  const fs = await import("node:fs");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(html, /id="demoDataCard"[^>]*hidden/);
  assert.match(app, /\$\("demoDataCard"\)\.hidden = !account\?\.isAdmin && !demoActive;/);
  assert.match(app, /\$\("loadDemoDataBtn"\)\.hidden = !account\?\.isAdmin;/);
  assert.match(app, /addEventListener\("click", async \(\) => \{\n  if \(!account\?\.isAdmin\) return;/);
});

test("la pantalla de cuentas es solo de la cuenta maestra y pinta como texto", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(html, /id="adminUsersRow"[^>]*hidden/);
  assert.match(app, /\$\("adminUsersRow"\)\.hidden = !account\?\.isAdmin;/);
  const view = app.slice(app.indexOf("async function renderAdminUsers"), app.indexOf('$("adminUsersRow").addEventListener'));
  assert.doesNotMatch(view, /innerHTML|insertAdjacentHTML/);
});

test("si la cuenta se borra, el móvil se vacía entero (menos la API de pruebas)", async () => {
  const store = new Map([
    ["aurum-fit-v2", "{}"], ["aurum-fit-v2-backup", "{}"], ["aurum-fit-account", "{}"],
    ["aurum-fit-sync", "{}"], ["aurum-fit-api-base", "http://x"], ["otra-app", "1"],
  ]);
  const storage = {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i],
    removeItem: (k) => store.delete(k),
  };
  sync.wipeLocalData(storage);
  assert.deepEqual([...store.keys()].sort(), ["aurum-fit-api-base", "otra-app"]);

  const answer = (deleted) => async () => ({ status: 200, json: async () => ({ deleted }) });
  assert.equal(await sync.accountDeleted("http://api", "u1", { fetchImpl: answer(true) }), true);
  assert.equal(await sync.accountDeleted("http://api", "u1", { fetchImpl: answer(false) }), false);
  // Sin conexión no se sabe, y entonces no se borra nada.
  const offline = async () => { throw new TypeError("offline"); };
  assert.equal(await sync.accountDeleted("http://api", "u1", { fetchImpl: offline }), null);
});

test("una rutina eliminada se borra del servidor, también si se eliminó sin conexión", async () => {
  const state = createEmptyState({ now: "2026-12-01T10:00:00.000Z" });
  const routine = { id: "routine-1", name: "Pierna", status: "active", days: [],
    createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z" };
  state.training.routines.push(routine);
  const marks = { sessions: {}, routines: { "routine-1": routine.updatedAt }, exercises: {}, rejected: {} };

  // Eliminada en el móvil (quizá sin conexión): queda pendiente de borrar.
  state.training.routines = [];
  assert.deepEqual(pendingChanges(state, marks).deletedRoutines, ["routine-1"]);
  assert.equal(countPending(state, marks), 1);

  // Si el servidor aún la devuelve, no se resucita en el móvil.
  mergeRemote(state, { routines: [routine], sessions: [], exercises: [] }, marks);
  assert.equal(state.training.routines.length, 0);

  // Al sincronizar se manda el borrado y deja de estar pendiente.
  const calls = [];
  const storage = new Map();
  const fakeStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  saveMarks(fakeStorage, "u1", marks);
  const fetchImpl = async (url, options) => {
    calls.push(`${options.method} ${new URL(url).pathname}`);
    if (options.method === "DELETE") return { status: 204 };
    return { status: 200, json: async () => ({ routines: [], sessions: [], exercises: [] }) };
  };
  await syncOnce({ base: "http://api", account: { userId: "u1", token: "t" }, storage: fakeStorage,
    getState: () => state, applyRemote: (fn) => fn(state), fetchImpl });
  assert.ok(calls.includes("DELETE /api/routines/routine-1"));
  assert.equal(countPending(state, loadMarks(fakeStorage, "u1")), 0);
});

test("una rutina borrada en otro móvil se borra también en este", () => {
  const state = createEmptyState({ now: "2026-12-01T10:00:00.000Z" });
  const routine = { id: "routine-1", name: "Pierna", status: "active", days: [],
    createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z" };
  const keep = { ...routine, id: "routine-2", name: "Espalda" };
  state.training.routines.push(routine, keep);
  const marks = { sessions: {}, routines: { "routine-1": routine.updatedAt, "routine-2": keep.updatedAt },
    exercises: {}, rejected: {} };

  const added = mergeRemote(state, { routines: [keep], sessions: [], exercises: [], deletedRoutines: ["routine-1"] }, marks);
  assert.deepEqual(state.training.routines.map((item) => item.id), ["routine-2"]);
  assert.equal(added.routines, 1);
  // Y no queda como "pendiente de borrar" en el servidor: ya lo está.
  assert.deepEqual(pendingChanges(state, marks).deletedRoutines, []);
});
