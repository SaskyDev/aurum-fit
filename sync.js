// Sincronización con el servidor (cuentas).
//
// El móvil sigue siendo la fuente de verdad: este archivo solo copia hacia el
// servidor lo que falta allí y trae lo que falta aquí. Si no hay conexión, no
// pasa nada: lo pendiente se sube la próxima vez.
//
// No hay una "cola" aparte. Lo pendiente se calcula comparando el estado con
// unas marcas de "esto ya está en el servidor" (SYNC_KEY). Así no hace falta
// tocar cada sitio de la app que guarda algo, y la primera vez que alguien
// entra con su cuenta, como no hay marcas, se sube todo lo que ya tenía.
//
// Sin imports a propósito: así no arrastra el ?v= de caché de core.js.

export const ACCOUNT_KEY = "aurum-fit-account";
export const SYNC_KEY = "aurum-fit-sync";
// Puerto 8443 y no 443: el plugin de Tailscale de Unraid reserva el 443 para
// su propia web y borra cualquier Funnel que lo use.
export const PRODUCTION_API = "https://saskynas.tail2deda2.ts.net:8443";

export const API_OVERRIDE_KEY = "aurum-fit-api-base";

export function apiBaseFor(hostname, storage) {
  // Solo para probar: apuntar a otra API desde la consola del navegador con
  // localStorage.setItem("aurum-fit-api-base", "http://127.0.0.1:8001").
  const override = storage?.getItem(API_OVERRIDE_KEY);
  if (override) return override;
  // En el Mac, la API de desarrollo; publicada, el servidor de casa.
  return ["localhost", "127.0.0.1"].includes(hostname) ? "http://127.0.0.1:8000" : PRODUCTION_API;
}

function readJson(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function loadAccount(storage) {
  const account = readJson(storage, ACCOUNT_KEY, null);
  return account?.token && account?.userId ? account : null;
}

export function saveAccount(storage, account) {
  if (account) storage.setItem(ACCOUNT_KEY, JSON.stringify(account));
  else storage.removeItem(ACCOUNT_KEY);
}

// Las marcas van por cuenta: si en este móvil se entra con otra cuenta, esa
// cuenta empieza sin marcas y recibe su propia copia completa.
export function loadMarks(storage, userId) {
  const all = readJson(storage, SYNC_KEY, {});
  const marks = all[userId] ?? {};
  return {
    sessions: marks.sessions ?? {},
    routines: marks.routines ?? {},
    exercises: marks.exercises ?? {},
    rejected: marks.rejected ?? {},
  };
}

export function saveMarks(storage, userId, marks) {
  const all = readJson(storage, SYNC_KEY, {});
  all[userId] = marks;
  storage.setItem(SYNC_KEY, JSON.stringify(all));
}

const isReal = (item) => !item.isDemo; // la demo nunca sale del móvil

export function pendingChanges(state, marks) {
  const training = state.training;
  return {
    exercises: training.exercises.filter(
      (item) => isReal(item) && marks.exercises[item.id] !== JSON.stringify(item),
    ),
    routines: training.routines.filter(
      (item) => isReal(item) && marks.routines[item.id] !== item.updatedAt,
    ),
    // Rutinas que estaban en el servidor y ya no están en el móvil: se han
    // eliminado aquí y hay que borrarlas allí. Sin cola aparte: lo dicen las
    // marcas, así que un borrado sin conexión se manda al volver.
    deletedRoutines: Object.keys(marks.routines).filter(
      (id) => !training.routines.some((item) => item.id === id),
    ),
    // Solo las terminadas: una sesión en curso aún cambia. Las rechazadas por
    // el servidor no se reintentan en bucle (se avisa en Ajustes).
    sessions: training.sessions.filter(
      (item) => isReal(item) && item.status === "completed"
        && !marks.sessions[item.id] && !marks.rejected[item.id],
    ),
  };
}

export function countPending(state, marks) {
  const pending = pendingChanges(state, marks);
  return pending.exercises.length + pending.routines.length + pending.sessions.length
    + pending.deletedRoutines.length;
}

const newer = (a, b) => new Date(a).getTime() > new Date(b).getTime();

// Mete en el estado lo que hay en el servidor y falta aquí, y quita las
// rutinas que otro móvil borró. Nunca borra ni sobrescribe una sesión local (el historial es inmutable); de una rutina gana
// la versión más reciente; de un ejercicio, el móvil.
export function mergeRemote(state, remote, marks) {
  const training = state.training;
  const added = { sessions: 0, routines: 0, exercises: 0 };

  const localExercises = new Set(training.exercises.map((item) => item.id));
  for (const exercise of remote.exercises ?? []) {
    if (!localExercises.has(exercise.id)) {
      training.exercises.push(exercise);
      added.exercises += 1;
      marks.exercises[exercise.id] = JSON.stringify(exercise);
    }
  }

  // Rutinas que otro móvil de la cuenta ha borrado: se borran aquí también.
  for (const id of remote.deletedRoutines ?? []) {
    const index = training.routines.findIndex((item) => item.id === id && !item.isDemo);
    if (index !== -1) {
      training.routines.splice(index, 1);
      if (training.undo?.routineId === id) training.undo = null;
      added.routines += 1;
    }
    delete marks.routines[id];
  }

  for (const routine of remote.routines ?? []) {
    const index = training.routines.findIndex((item) => item.id === routine.id);
    // Marcada y ya no está aquí: se eliminó en este móvil y el borrado aún no
    // ha llegado al servidor. No se resucita.
    if (index === -1 && marks.routines[routine.id] !== undefined) continue;
    if (index === -1) {
      training.routines.push(routine);
      added.routines += 1;
    } else if (newer(routine.updatedAt, training.routines[index].updatedAt)) {
      training.routines[index] = routine;
      added.routines += 1;
    } else {
      continue;
    }
    marks.routines[routine.id] = routine.updatedAt;
  }

  const localSessions = new Set(training.sessions.map((item) => item.id));
  for (const session of remote.sessions ?? []) {
    marks.sessions[session.id] = true;
    if (!localSessions.has(session.id)) {
      training.sessions.push(session);
      added.sessions += 1;
    }
  }
  training.sessions.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
  return added;
}

export class AuthError extends Error {}

async function request(base, path, { method = "GET", token, body, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, data };
}

function apiMessage(result, fallback) {
  const detail = result.data?.detail;
  if (typeof detail === "string") return detail;
  // 422 de FastAPI: lista de errores por campo.
  if (Array.isArray(detail) && detail[0]?.msg) {
    if (detail[0].loc?.includes("message")) return "Escribe entre 3 y 1000 caracteres.";
    if (detail[0].loc?.includes("email")) return "Revisa el email y la contraseña (mínimo 8 caracteres).";
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  return fallback;
}

export async function authenticate(base, mode, email, password, { fetchImpl } = {}) {
  let result;
  try {
    result = await request(base, `/api/auth/${mode}`, {
      method: "POST",
      body: { email, password },
      fetchImpl,
    });
  } catch {
    throw new Error("No se pudo conectar con el servidor. Prueba cuando tengas conexión.");
  }
  if (result.status >= 300) throw new Error(apiMessage(result, "No se pudo entrar."));
  return { token: result.data.token, userId: result.data.user_id, email: email.trim().toLowerCase() };
}

// Si la cuenta es la maestra (la del administrador). Sin conexión, null: la
// app se queda con lo último que supo.
export async function fetchIsAdmin(base, account, { fetchImpl } = {}) {
  try {
    const result = await request(base, "/api/me", { token: account.token, fetchImpl });
    return result.status === 200 ? Boolean(result.data?.is_admin) : null;
  } catch {
    return null;
  }
}

export async function logout(base, account, { fetchImpl } = {}) {
  // Si no hay conexión, el token se olvida igual en el móvil; en el servidor
  // caduca solo.
  try {
    await request(base, "/api/auth/logout", { method: "POST", token: account.token, fetchImpl });
  } catch {
    // sin conexión: no importa
  }
}

// Un ciclo completo: subir lo pendiente y traer lo que falta.
// getState / applyRemote las pone app.js para no tocar el estado desde aquí.
export async function syncOnce({ base, account, storage, getState, applyRemote, fetchImpl }) {
  const marks = loadMarks(storage, account.userId);
  const pending = pendingChanges(getState(), marks);
  const report = { uploaded: 0, rejected: 0, downloaded: 0 };
  const call = (path, options = {}) => request(base, path, { token: account.token, fetchImpl, ...options });

  const upload = async (kind, item) => {
    const result = await call(`/api/${kind}/${encodeURIComponent(item.id)}`, { method: "PUT", body: item });
    if (result.status === 401) throw new AuthError("La sesión ha caducado. Vuelve a entrar.");
    if (result.status >= 500) throw new Error("El servidor ha fallado. Se reintentará.");
    return result;
  };

  // Ejercicios y rutinas antes que sesiones: es el orden natural del dato.
  for (const exercise of pending.exercises) {
    const result = await upload("exercises", exercise);
    // Aceptado o rechazado, se marca: uno rechazado no se reintenta en bucle.
    marks.exercises[exercise.id] = JSON.stringify(exercise);
    report[result.status < 300 ? "uploaded" : "rejected"] += 1;
  }
  for (const routine of pending.routines) {
    const result = await upload("routines", routine);
    // "stale": el servidor tiene una versión más nueva. No se marca: la
    // descarga de abajo la trae y la mete en el móvil.
    if (result.data?.status === "stale") continue;
    // "deleted": otro móvil la borró. La descarga de abajo la quita de aquí.
    if (result.data?.status === "deleted") continue;
    marks.routines[routine.id] = routine.updatedAt;
    report[result.status < 300 ? "uploaded" : "rejected"] += 1;
  }
  for (const id of pending.deletedRoutines) {
    const result = await call(`/api/routines/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (result.status === 401) throw new AuthError("La sesión ha caducado. Vuelve a entrar.");
    if (result.status >= 500) throw new Error("El servidor ha fallado. Se reintentará.");
    delete marks.routines[id];
    report.uploaded += 1;
  }
  for (const session of pending.sessions) {
    const result = await upload("sessions", session);
    if (result.status < 300) {
      marks.sessions[session.id] = true;
      report.uploaded += 1;
    } else {
      // 409 o 422: el servidor no la acepta tal cual. Se aparta para no
      // reintentarla siempre; sigue intacta en el móvil.
      marks.rejected[session.id] = result.status;
      report.rejected += 1;
    }
  }
  saveMarks(storage, account.userId, marks);

  const download = await call("/api/sync");
  if (download.status === 401) throw new AuthError("La sesión ha caducado. Vuelve a entrar.");
  if (download.status >= 300) throw new Error("No se pudo descargar la copia del servidor.");
  const added = applyRemote((state) => mergeRemote(state, download.data, marks));
  saveMarks(storage, account.userId, marks);
  report.downloaded = added.sessions + added.routines + added.exercises;
  report.pending = countPending(getState(), marks);
  return report;
}

// --- Buzón de sugerencias --------------------------------------------------
// Sin cola: si no hay conexión se avisa y la persona lo envía después. Una
// sugerencia no es un dato de entrenamiento que se pueda perder.

export async function sendFeedback(base, account, kind, message, { fetchImpl } = {}) {
  let result;
  try {
    result = await request(base, "/api/feedback", {
      method: "POST",
      token: account?.token,
      body: { kind, message },
      fetchImpl,
    });
  } catch {
    throw new Error("Sin conexión. Guárdalo y envíalo cuando tengas cobertura.");
  }
  if (result.status >= 300) throw new Error(apiMessage(result, "No se pudo enviar. Prueba más tarde."));
}

// null = esta cuenta no es la del administrador (o no hay conexión).
export async function loadFeedback(base, account, { fetchImpl } = {}) {
  try {
    const result = await request(base, "/api/feedback", { token: account.token, fetchImpl });
    return result.status === 200 ? result.data : null;
  } catch {
    return null;
  }
}

export async function toggleFeedbackDone(base, account, id, { fetchImpl } = {}) {
  await request(base, `/api/feedback/${id}/done`, { method: "PUT", token: account.token, fetchImpl });
}

// --- Cuenta maestra -------------------------------------------------------

export async function loadUsers(base, account, { fetchImpl } = {}) {
  const result = await request(base, "/api/admin/users", { token: account.token, fetchImpl });
  if (result.status !== 200) throw new Error(apiMessage(result, "No se pudo cargar la lista de cuentas."));
  return result.data;
}

// Devuelve la contraseña provisional que ha generado el servidor.
export async function resetPassword(base, account, userId, { fetchImpl } = {}) {
  const result = await request(base, `/api/admin/users/${encodeURIComponent(userId)}/password`, {
    method: "PUT",
    token: account.token,
    fetchImpl,
  });
  if (result.status !== 200) throw new Error(apiMessage(result, "No se pudo resetear la contraseña."));
  return result.data.password;
}

// ¿La cuenta maestra ha borrado esta cuenta? null si no se puede saber
// (sin conexión): en ese caso no se toca nada.
export async function accountDeleted(base, userId, { fetchImpl } = {}) {
  try {
    const result = await request(base, `/api/accounts/${encodeURIComponent(userId)}/deleted`, { fetchImpl });
    return result.status === 200 ? result.data?.deleted === true : null;
  } catch {
    return null;
  }
}

// Vacía todo lo que la app guarda en este móvil. Solo se usa cuando la cuenta
// ha sido borrada. La dirección del servidor de pruebas no es un dato
// personal y se conserva.
export function wipeLocalData(storage) {
  const keys = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key.startsWith("aurum-fit") && key !== API_OVERRIDE_KEY) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
}

export async function deleteUser(base, account, userId, { fetchImpl } = {}) {
  const result = await request(base, `/api/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    token: account.token,
    fetchImpl,
  });
  if (result.status !== 204) throw new Error(apiMessage(result, "No se pudo borrar la cuenta."));
}

export async function changePassword(base, account, currentPassword, newPassword, { fetchImpl } = {}) {
  const result = await request(base, "/api/auth/password", {
    method: "PUT",
    token: account.token,
    body: { current_password: currentPassword, new_password: newPassword },
    fetchImpl,
  });
  if (result.status === 401) throw new AuthError();
  if (result.status !== 204) throw new Error(apiMessage(result, "No se pudo cambiar la contraseña."));
}
