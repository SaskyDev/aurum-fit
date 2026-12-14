import {
  CARDIO_ACTIVITY_TYPES,
  MUSCLE_INTENSITY_STEPS,
  MUSCLE_REGIONS,
  addExerciseToRoutineDay,
  addExerciseToSession,
  addCardioToSession,
  addRoutineDay,
  deleteRoutine,
  addSetToExercise,
  cardioDerivedMetrics,
  completeSession,
  cleanupPublishedData,
  computeMuscleVolume,
  exercisePersonalRecords,
  recordsSetBy,
  createRoutineWithWeekdays,
  createFreeSessionDraft,
  deleteSet,
  duplicateSet,
  discardSession,
  discardFreeSessionDraft,
  findLastComparableExercise,
  getActiveSession,
  getFreeSessionDraft,
  loadAppState,
  PUBLIC_CLEANUP_VERSION,
  moveRoutineExercise,
  muscleIntensity,
  muscleRegionLabel,
  normalizeCatalogMuscles,
  normalizeExerciseName,
  parseImportPayload,
  persistState,
  removeDemoData,
  removeExerciseFromRoutineDay,
  removeExerciseFromRoutine,
  removeExerciseFromFreeSessionDraft,
  replaceSessionExerciseForToday,
  restoreLastTrainingUndo,
  routineDayType,
  routineDayWeekdays,
  seedDemoData,
  setSessionExerciseSkipped,
  setSessionExerciseNote,
  setRoutineDayWeekday,
  setRoutineDayWeekdays,
  setRoutineAccentColor,
  startFreeSessionDraft,
  startSessionFromRoutineDay,
  updateSet,
  updateRoutineExercisePlan,
  pendingPlannedSets,
  skipPlannedSet,
  guidedExerciseDeviation,
  validateLabelPhotoFile,
} from "./core.js?v=109";
import { BODY_FIGURES } from "./body-paths.js?v=109";
import * as sync from "./sync.js?v=109";

const defaultTargets = { calories: 2200, protein: 170, steps: 10000 };
const defaultPreferences = {
  accentColor: "lime",
  appearanceMode: "dark",
  effortScale: "rir",
  defaultRestSeconds: 60,
  autoRestTimer: true,
  mapFigure: "male",
};
const appearanceLabels = { system: "Automático", dark: "Oscuro", light: "Claro" };
const accentLabels = {
  lime: "Lima",
  orange: "Naranja",
  blue: "Azul",
  violet: "Violeta",
  red: "Rojo",
  steel: "Acero",
};
const accentPalettes = {
  lime: { accent: "#c7f464", accentStrong: "#a7df2f", success: "#b7ef57", rgb: "199, 244, 100" },
  orange: { accent: "#ff9f1c", accentStrong: "#f97316", success: "#fbbf24", rgb: "255, 159, 28" },
  blue: { accent: "#38bdf8", accentStrong: "#0ea5e9", success: "#7dd3fc", rgb: "56, 189, 248" },
  violet: { accent: "#a78bfa", accentStrong: "#8b5cf6", success: "#c4b5fd", rgb: "167, 139, 250" },
  red: { accent: "#fb7185", accentStrong: "#f43f5e", success: "#fda4af", rgb: "251, 113, 133" },
  steel: { accent: "#e5e7eb", accentStrong: "#cbd5e1", success: "#f8fafc", rgb: "229, 231, 235" },
};
// Paleta del tema claro. `success` es el tono de TEXTO y `accent` el de
// RELLENO: sobre el lienzo claro el tono del relleno se queda en 4,15:1 como
// texto, así que el texto usa siempre el paso oscuro.
// Paleta del tema claro. No es el neón del oscuro bajado de brillo: son sus
// propios tonos, medidos contra blanco para que el texto de acento pase 4,5:1
// y los rellenos con texto blanco encima pasen 4,5:1 también. El oliva
// amarillento anterior cumplía el contraste pero ensuciaba toda la interfaz.
const lightAccentPalettes = {
  lime: { accent: "#4d7c0f", accentStrong: "#3d6408", success: "#3d6408", rgb: "77, 124, 15" },
  orange: { accent: "#b45309", accentStrong: "#92400e", success: "#92400e", rgb: "180, 83, 9" },
  blue: { accent: "#0369a1", accentStrong: "#075985", success: "#075985", rgb: "3, 105, 161" },
  violet: { accent: "#6d28d9", accentStrong: "#5b21b6", success: "#5b21b6", rgb: "109, 40, 217" },
  red: { accent: "#be123c", accentStrong: "#9f1239", success: "#9f1239", rgb: "190, 18, 60" },
  steel: { accent: "#475569", accentStrong: "#334155", success: "#334155", rgb: "71, 85, 105" },
};
const cardioActivityCatalog = [
  { type: "run", label: "Correr", family: "A pie", icon: "cardio-run", metric: "pace", fields: ["distance", "steps", "elevation", "heartRate", "calories"], help: "Distancia y tiempo; calculamos tu ritmo medio." },
  { type: "treadmill_run", label: "Correr en cinta", family: "A pie", icon: "cardio-treadmill", metric: "pace", fields: ["distance", "steps", "incline", "heartRate", "calories"], help: "Añade la inclinación media si la conoces." },
  { type: "trail_run", label: "Carrera de montaña", family: "Montaña", icon: "cardio-trail", metric: "pace", fields: ["distance", "steps", "elevation", "heartRate", "calories"], help: "El desnivel positivo queda separado del ritmo." },
  { type: "walk", label: "Andar", family: "A pie", icon: "cardio-walk", metric: "pace", fields: ["distance", "steps", "elevation", "heartRate", "calories"], help: "Registra únicamente los pasos de esta actividad." },
  { type: "hike", label: "Senderismo", family: "Montaña", icon: "cardio-hike", metric: "pace", fields: ["distance", "steps", "elevation", "heartRate", "calories"], help: "Distancia, tiempo y desnivel para comparar rutas." },
  { type: "cycling", label: "Bici exterior", family: "Bici", icon: "cardio-bike", metric: "speed", fields: ["distance", "elevation", "cadence", "power", "heartRate", "calories"], help: "Calculamos velocidad media, no ritmo por kilómetro." },
  { type: "indoor_cycling", label: "Bici estática", family: "Bici", icon: "cardio-spin", metric: "speed", distanceOptional: true, fields: ["distance", "resistance", "cadence", "power", "heartRate", "calories"], help: "Solo el tiempo es obligatorio; distancia y resistencia son opcionales." },
  { type: "pool_swim", label: "Piscina", family: "Agua", icon: "cardio-pool", metric: "swim", distanceUnit: "m", fields: ["distance", "pool", "heartRate", "calories"], help: "Calculamos ritmo por 100 m y largos según la piscina." },
  { type: "open_water_swim", label: "Aguas abiertas", family: "Agua", icon: "cardio-open-water", metric: "swim", distanceUnit: "m", fields: ["distance", "heartRate", "calories"], help: "Distancia y tiempo; el GPS llegará con la app móvil." },
  { type: "elliptical", label: "Elíptica", family: "Máquinas", icon: "cardio-elliptical", metric: "time", distanceOptional: true, fields: ["distance", "resistance", "heartRate", "calories"], help: "El tiempo manda; añade distancia o nivel solo si la máquina los muestra." },
  { type: "rowing", label: "Remo", family: "Máquinas", icon: "cardio-row", metric: "rowing", fields: ["distance", "resistance", "cadence", "power", "heartRate", "calories"], help: "Calculamos el ritmo estándar por 500 m." },
  { type: "stair_climber", label: "Escaladora", family: "Máquinas", icon: "cardio-stairs", metric: "time", distanceOptional: true, fields: ["resistance", "elevation", "heartRate", "calories"], help: "Tiempo, nivel y metros ascendidos si la máquina los ofrece." },
].filter((activity) => CARDIO_ACTIVITY_TYPES.includes(activity.type));
const cardioActivityByType = new Map(cardioActivityCatalog.map((activity) => [activity.type, activity]));
const $ = (id) => document.getElementById(id);

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const today = localDateKey();
const loadResult = loadAppState(localStorage);
let state = loadResult.state;
let catalog = [];
let diaryPeriod = "total";
let replacementTargetExerciseId = null;
let expandedSessionExerciseId = null;
const exerciseViewStates = new Map();
let catalogResultLimit = 4;
let trainingView = "routines";
let selectedRoutineId = null;
let routinePlannerView = "calendar";
let plannerMonthDate = new Date(today + "T12:00:00");
let selectedPlannedWorkout = null;
let settingsView = "menu";
let routineCreationStep = "basics";
let routineCreationMode = "log";
let newRoutineDraftExercises = [];
let newRoutinePlanFields = null;
const pendingSetSubmissions = new Set();
const restTimerStates = new Map();
let activeRestExerciseId = null;
const promptedDeviationSignatures = new Map();
// Qué años y meses del diario están desplegados, para que renderizar de nuevo
// no cierre lo que la persona acaba de abrir.
const diaryOpenGroups = new Set();
const PROGRESS_ROWS_STEP = 8;
let exerciseProgressExpanded = false;
const noticeTimers = new Map();
let sessionElapsedIntervalId = null;
let navAnimationTimer = null;
// Cuenta y sincronización (ver el bloque de abajo y sync.js). Arriba para que
// commit() pueda usarlas desde el primer momento.
const API_BASE = sync.apiBaseFor(location.hostname, localStorage);
let account = sync.loadAccount(localStorage);
let syncRunning = null;
let syncMessage = "";
let syncTimer = null;

function getTargets(targetState = state) {
  return { ...defaultTargets, ...(targetState.owner?.targets ?? {}) };
}

function getPreferences(targetState = state) {
  return { ...defaultPreferences, ...(targetState.owner?.preferences ?? {}) };
}

const DARK_DEFAULT_VERSION = 1;

function ensureUiState(targetState) {
  targetState.owner ??= {};
  targetState.owner.profile ??= { birthDate: null, heightCm: null, weightKg: null };
  targetState.owner.targets ??= { ...defaultTargets };
  targetState.owner.preferences ??= { ...defaultPreferences };
  targetState.owner.preferences.accentColor ??= defaultPreferences.accentColor;
  targetState.owner.preferences.appearanceMode ??= defaultPreferences.appearanceMode;
  targetState.owner.preferences.effortScale ??= defaultPreferences.effortScale;
  targetState.owner.preferences.defaultRestSeconds ??= defaultPreferences.defaultRestSeconds;
  targetState.owner.preferences.autoRestTimer ??= defaultPreferences.autoRestTimer;
  targetState.owner.preferences.mapFigure ??= defaultPreferences.mapFigure;
  targetState.nutrition ??= { recipes: [], labels: [] };
  targetState.nutrition.recipes ??= [];
  targetState.nutrition.labels ??= [];
  targetState.meta ??= {};
  // La app arranca siempre en oscuro, aunque el móvil esté en claro. Quien ya
  // tenía guardado "system" lo tenía por ser el valor por defecto anterior, no
  // por haberlo elegido, así que se migra una sola vez. La marca evita repetir
  // la migración si después elige "Automático" a propósito.
  if (targetState.meta.darkDefaultVersion !== DARK_DEFAULT_VERSION) {
    if (targetState.owner.preferences.appearanceMode === "system") {
      targetState.owner.preferences.appearanceMode = "dark";
    }
    targetState.meta.darkDefaultVersion = DARK_DEFAULT_VERSION;
  }
  return targetState;
}

const estadoAntesDeNormalizar = JSON.stringify(state.owner?.preferences ?? null) + JSON.stringify(state.meta ?? null);
ensureUiState(state);
if (JSON.stringify(state.owner.preferences) + JSON.stringify(state.meta) !== estadoAntesDeNormalizar) {
  try {
    state = persistState(localStorage, state);
  } catch {
    // Si el almacenamiento falla, la preferencia se aplica igual en esta sesión.
  }
}

const darkModeMedia = window.matchMedia("(prefers-color-scheme: dark)");
const reducedMotionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

// La serie que se acaba de guardar, para que el render que viene detrás la
// destaque. No hace falta reutilizar nodos entre renders: una animación de
// keyframes SÍ se reproduce en un elemento recién creado, y la fila lo es. Solo
// las transiciones necesitarían identidad estable, y aquí no se usa ninguna.
//
// Se consume una sola vez al pintarla. Si no, cualquier render posterior
// —arrancar el descanso, corregir otra serie— repetiría el destello y dejaría
// de significar "acabas de guardar esto".
let freshSet = null;

// prefers-reduced-motion en CSS no cubre scrollTo ni scrollIntoView: ahí el
// "smooth" se decide en JS y se salta la preferencia del sistema. Quien pide
// menos movimiento seguía viendo la página deslizarse en cada cambio de pestaña.
// Se consulta en cada llamada, no se cachea: la preferencia cambia en caliente.
function scrollBehavior() {
  return reducedMotionMedia.matches ? "auto" : "smooth";
}

function applyThemePreferences(targetState = state) {
  const preferences = getPreferences(targetState);
  const root = document.documentElement;
  const appearanceMode = appearanceLabels[preferences.appearanceMode]
    ? preferences.appearanceMode
    : defaultPreferences.appearanceMode;
  const resolvedTheme = appearanceMode === "system"
    ? (darkModeMedia.matches ? "dark" : "light")
    : appearanceMode;
  const themePalettes = resolvedTheme === "light" ? lightAccentPalettes : accentPalettes;
  const palette = themePalettes[preferences.accentColor] ?? themePalettes.lime;
  root.dataset.accent = preferences.accentColor;
  root.dataset.themePreference = appearanceMode;
  root.dataset.theme = resolvedTheme;
  root.style.colorScheme = resolvedTheme;
  root.style.setProperty("--accent", palette.accent);
  // El acento como texto necesita su propio tono: en claro, el del relleno se
  // queda en 4,15:1 sobre el lienzo. En oscuro son el mismo color.
  root.style.setProperty("--accent-ink", resolvedTheme === "light" ? palette.accentStrong : palette.accent);
  root.style.setProperty("--accent-strong", palette.accentStrong);
  root.style.setProperty("--success", palette.success);
  root.style.setProperty("--accent-rgb", palette.rgb);
  root.style.setProperty("--on-accent", resolvedTheme === "light" ? "#ffffff" : "#0b0f0d");
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    "content",
    resolvedTheme === "dark" ? "#080b09" : "#f3f5f0",
  );
}

applyThemePreferences(state);
darkModeMedia.addEventListener?.("change", () => {
  if (getPreferences().appearanceMode === "system") applyThemePreferences(state);
});

function setSettingsView(view = "menu") {
  settingsView = ["menu", "profile", "goals", "appearance", "workout", "data", "sync", "feedback", "users"].includes(view)
    ? view
    : "menu";
  document.querySelectorAll("[data-settings-view]").forEach((element) => {
    const active = element.dataset.settingsView === settingsView;
    element.hidden = !active;
    element.classList.toggle("active", active);
  });
  const titles = {
    menu: "Ajustes",
    profile: "Perfil",
    goals: "Objetivos",
    appearance: "Apariencia",
    workout: "Entrenamiento",
    data: "Datos y copias",
    sync: "Cuenta y copia",
    feedback: "Sugerencias",
    users: "Cuentas",
  };
  $("settingsPageTitle").textContent = titles[settingsView] ?? "Ajustes";
  $("settingsSaveBtn").hidden = !["profile", "goals", "appearance", "workout"].includes(settingsView);
  $("settingsCloseBtn").setAttribute(
    "aria-label",
    settingsView === "menu" ? "Volver al diario" : "Volver a ajustes",
  );
}

if (state.meta.publicCleanupVersion !== PUBLIC_CLEANUP_VERSION) {
  try {
    const cleaned = structuredClone(state);
    // Se cuentan los elementos guardados: si bajan, es que se retiró algo.
    // (cleanupPublishedData también completa campos que falten, así que
    // comparar el texto daría avisos falsos.)
    const countItems = (value) => (Array.isArray(value)
      ? value.length + value.reduce((total, item) => total + countItems(item), 0)
      : value && typeof value === "object"
        ? Object.values(value).reduce((total, item) => total + countItems(item), 0)
        : 0);
    const before = countItems({ ...state, meta: null });
    cleanupPublishedData(cleaned);
    const removedSomething = countItems({ ...cleaned, meta: null }) < before;
    state = persistState(localStorage, cleaned);
    // Solo se avisa si de verdad se quitó algo: en una app nueva o recién
    // vaciada no hay nada que retirar.
    if (removedSomething) {
      loadResult.notices.push(
        "Se retiraron los datos de demostración y las rutinas identificadas exactamente como pruebas. Tus registros reales se conservaron.",
      );
    }
  } catch (error) {
    console.warn("No se pudo completar la limpieza segura de datos ficticios.", error);
    loadResult.notices.push(
      "No se pudo retirar la demostración automáticamente. Tus datos existentes no se modificaron.",
    );
  }
}

function showNotice(message, { error = false, area = "trainingNotice" } = {}) {
  const notice = $(area);
  notice.textContent = message;
  notice.classList.toggle("error", error);
  notice.hidden = false;
  if (noticeTimers.has(area)) window.clearTimeout(noticeTimers.get(area));
  const timerId = window.setTimeout(() => {
    if (notice.textContent === message) notice.hidden = true;
    noticeTimers.delete(area);
  }, 4200);
  noticeTimers.set(area, timerId);
}

function commit(change, successMessage = "Guardado automáticamente.", { preserveUpdatedAt = false } = {}) {
  try {
    const next = structuredClone(state);
    change(next);
    state = persistState(localStorage, next, preserveUpdatedAt ? next.meta.updatedAt : new Date().toISOString());
    render();
    if (successMessage) showNotice(successMessage);
    scheduleSync();
    return true;
  } catch (error) {
    showNotice(error.message || "No se pudo guardar el cambio.", { error: true });
    return false;
  }
}

function getLegacyDay(date = $("entryDate").value || today, create = false, targetState = state) {
  const days = targetState.legacy.days;
  if (!days[date] && create) days[date] = { foods: [], workouts: [] };
  return days[date] ?? { foods: [], workouts: [] };
}

function numberValue(id) {
  const raw = $(id).value;
  return raw === "" ? null : Number(raw);
}

function normalizeCatalogSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es");
}

const catalogNameTranslations = [
  [/\bclose[- ]grip\b/g, "agarre cerrado"],
  [/\bwide[- ]grip\b/g, "agarre amplio"],
  [/\breverse[- ]grip\b/g, "agarre inverso"],
  [/\bone[- ]arm\b/g, "unilateral"],
  [/\bsingle[- ]leg\b/g, "unilateral de una pierna"],
  [/\bone[- ]leg\b/g, "unilateral de una pierna"],
  [/\bbent[- ]over\b/g, "inclinado"],
  [/\bseated\b/g, "sentado"],
  [/\bstanding\b/g, "de pie"],
  [/\bkneeling\b/g, "arrodillado"],
  [/\blying\b/g, "tumbado"],
  [/\bdecline\b/g, "declinado"],
  [/\bincline\b/g, "inclinado"],
  [/\boverhead\b/g, "por encima de la cabeza"],
  [/\bfront\b/g, "frontal"],
  [/\brear\b/g, "posterior"],
  [/\blateral\b/g, "lateral"],
  [/\bbench press\b/g, "press de banca"],
  [/\bchest press\b/g, "press de pecho"],
  [/\bshoulder press\b/g, "press de hombro"],
  [/\bmilitary press\b/g, "press militar"],
  [/\btriceps extension\b/g, "extensión de tríceps"],
  [/\btricep extension\b/g, "extensión de tríceps"],
  [/\btriceps pushdown\b/g, "extensión de tríceps"],
  [/\btricep pushdown\b/g, "extensión de tríceps"],
  [/\bbiceps curl\b/g, "curl de bíceps"],
  [/\bconcentration curl\b/g, "curl de concentración"],
  [/\bhammer curl\b/g, "curl martillo"],
  [/\bpreacher curl\b/g, "curl predicador"],
  [/\breverse curl\b/g, "curl inverso"],
  [/\bstanding curl\b/g, "curl de pie"],
  [/\bseated row\b/g, "remo sentado"],
  [/\bhigh row\b/g, "remo alto"],
  [/\blow row\b/g, "remo bajo"],
  [/\brear delt row\b/g, "remo posterior"],
  [/\brow\b/g, "remo"],
  [/\bpulldown\b/g, "jalón"],
  [/\bpull[- ]up\b/g, "dominadas"],
  [/\bchin[- ]up\b/g, "dominadas supinas"],
  [/\bpush[- ]up\b/g, "flexiones"],
  [/\bchest fly\b/g, "aperturas de pecho"],
  [/\bfly\b/g, "aperturas"],
  [/\bfront squat\b/g, "sentadilla frontal"],
  [/\bback squat\b/g, "sentadilla trasera"],
  [/\bsplit squat\b/g, "sentadilla dividida"],
  [/\bsquat\b/g, "sentadilla"],
  [/\bdeadlift\b/g, "peso muerto"],
  [/\bgood morning\b/g, "buenos días"],
  [/\blunge\b/g, "zancada"],
  [/\bcalf raise\b/g, "elevación de gemelos"],
  [/\bleg raise\b/g, "elevación de piernas"],
  [/\bleg curl\b/g, "curl femoral"],
  [/\bleg extension\b/g, "extensión de piernas"],
  [/\bhip thrust\b/g, "empuje de cadera"],
  [/\bglute bridge\b/g, "puente de glúteo"],
  [/\bglute kickback\b/g, "patada de glúteo"],
  [/\bpullover\b/g, "pullover"],
  [/\bshoulder raise\b/g, "elevación de hombros"],
  [/\bside bend\b/g, "inclinación lateral"],
  [/\bair bike\b/g, "bicicleta de aire"],
  [/\bankle circles\b/g, "círculos de tobillo"],
  [/\bheel touchers\b/g, "toques de talón"],
  [/\blateral raise\b/g, "elevación lateral"],
  [/\bfront raise\b/g, "elevación frontal"],
  [/\bcrunch\b/g, "abdominal"],
  [/\bsit[- ]up\b/g, "abdominal completo"],
  [/\bplank\b/g, "plancha"],
  [/\bstretch\b/g, "estiramiento"],
  [/\bjump\b/g, "salto"],
  [/\bstep[- ]up\b/g, "subida al banco"],
  [/\bshrug\b/g, "encogimiento"],
  [/\bwrist curl\b/g, "curl de muñeca"],
  [/\bbarbell\b/g, "con barra"],
  [/\bdumbbell\b/g, "con mancuerna"],
  [/\bcable\b/g, "en polea"],
  [/\bband\b/g, "con banda"],
  [/\bbodyweight\b/g, "con peso corporal"],
  [/\blever\b/g, "en máquina"],
  [/\bassisted\b/g, "asistido"],
  [/\bexercise ball\b/g, "fitball"],
  [/\bstability ball\b/g, "fitball"],
  [/\bmale\b|\bfemale\b/g, ""],
];

function translatedCatalogName(entry) {
  if (entry.nameLocale === "es") return entry.nameEs;
  let value = normalizeCatalogSearch(entry.nameOriginal);
  let equipmentSuffix = "";
  const equipment = value.match(/^(barbell|dumbbell|cable|band|bodyweight|lever)\s+/);
  if (equipment) {
    equipmentSuffix = {
      barbell: "con barra",
      dumbbell: "con mancuerna",
      cable: "en polea",
      band: "con banda",
      bodyweight: "con peso corporal",
      lever: "en máquina",
    }[equipment[1]];
    value = value.slice(equipment[0].length);
  }
  catalogNameTranslations.forEach(([pattern, replacement]) => {
    value = value.replace(pattern, replacement);
  });
  value = value
    .replace(/^(inclinado|declinado) (press de (banca|pecho)|remo)/, "$2 $1")
    .replace(/^(por encima de la cabeza) (press de hombro|press militar)/, "$2 $1")
    .replace(/^(de pie|sentado|arrodillado|tumbado) (unilateral )?(remo|jalón|curl|press|extensión|elevación)/, "$3 $2$1")
    .replace(/^(unilateral )?(elevación|press|extensión|curl) /, "$2 $1")
    .replace(/^unilateral (remo|jalón|curl|press|extensión|elevación)/, "$1 unilateral")
    .replace(/^unilateral de una pierna (elevación|sentadilla|peso muerto)/, "$1 unilateral de una pierna")
    .replace(/^asistido (.+)$/, "$1 asistido")
    .replace(/\s+/g, " ")
    .replace(/\s+([,)])/g, "$1")
    .trim();
  return `${value}${equipmentSuffix ? ` ${equipmentSuffix}` : ""}`
    .replace(/^./, (character) => character.toLocaleUpperCase("es"));
}

function catalogDerivedAliases(entry) {
  const source = normalizeCatalogSearch(`${entry.nameEs} ${entry.nameOriginal}`);
  const aliases = [];
  if (/\b(row|remo)\b/.test(source)) aliases.push("remo");
  if (/\b(pulldown|jalon)\b/.test(source)) aliases.push("jalon", "jalón");
  if (/\b(one arm|one-arm|unilateral)\b/.test(source)) {
    aliases.push("unilateral", "una mano", "un brazo");
  }
  return aliases;
}

function catalogSearchText(entry) {
  return normalizeCatalogSearch([
    entry.nameEs,
    entry.nameOriginal,
    entry.categoryEs,
    entry.equipmentEs,
    entry.target,
    entry.targetEs,
    entry.muscleGroup,
    entry.muscleGroupEs,
    ...(entry.searchAliasesEs ?? []),
    ...(entry.secondaryMuscles ?? []),
    ...catalogDerivedAliases(entry),
  ].join(" "));
}

function catalogSearchScore(entry, query, usedExerciseIds = new Set()) {
  const normalizedName = normalizeCatalogSearch(translatedCatalogName(entry));
  const normalizedOriginal = normalizeCatalogSearch(entry.nameOriginal);
  const normalizedTarget = normalizeCatalogSearch(entry.targetEs ?? entry.target);
  const normalizedMuscleGroup = normalizeCatalogSearch(entry.muscleGroupEs ?? entry.muscleGroup);
  let value = usedExerciseIds.has(entry.id) ? 100 : 0;
  if (query && (normalizedName === query || normalizedOriginal === query)) value += 80;
  else if (query && (normalizedName.startsWith(query) || normalizedOriginal.startsWith(query))) value += 50;
  else if (query && (normalizedName.includes(query) || normalizedOriginal.includes(query))) value += 25;
  if (query && normalizedTarget === query) value += 40;
  else if (query && normalizedTarget.includes(query)) value += 20;
  if (query && normalizedMuscleGroup.includes(query)) value += 15;
  if (entry.nameLocale === "es") value += 30;
  return value;
}

function sum(items, key) {
  return items.reduce((total, item) => total + (Number(item?.[key]) || 0), 0);
}

function sortedLegacyDates() {
  return Object.keys(state.legacy.days).sort((a, b) => b.localeCompare(a));
}

function lastNLegacyDates(count) {
  return sortedLegacyDates().slice(0, count);
}

function formatValue(value, suffix = "") {
  return value === null || value === undefined || Number.isNaN(value) ? "—" : `${value}${suffix}`;
}

function formatDateTime(value) {
  if (!value) return "Fecha desconocida";
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function dateKeyFromIso(value) {
  return localDateKey(new Date(value));
}

function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

function formatShortDate(dateKey) {
  if (dateKey === today) return "Hoy";
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date(`${dateKey}T12:00:00`));
}

function periodStart(period = diaryPeriod) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === "day") return date;
  if (period === "week") {
    const mondayOffset = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - mondayOffset);
    return date;
  }
  if (period === "month") {
    date.setDate(1);
    return date;
  }
  const candidates = [
    ...Object.keys(state.legacy.days).map((key) => new Date(`${key}T00:00:00`)),
    ...state.training.sessions
      .filter((session) => session.status === "completed" && session.endedAt)
      .map((session) => new Date(session.endedAt)),
  ].filter((dateValue) => !Number.isNaN(dateValue.getTime()));
  if (!candidates.length) return date;
  const first = new Date(Math.min(...candidates.map((item) => item.getTime())));
  first.setHours(0, 0, 0, 0);
  return first;
}

function dateKeysForPeriod(period = diaryPeriod) {
  const start = periodStart(period);
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const dates = [];
  for (const cursor = new Date(end); cursor >= start; cursor.setDate(cursor.getDate() - 1)) {
    dates.push(localDateKey(cursor));
  }
  return dates;
}

function sessionsInDiaryPeriod(period = diaryPeriod) {
  const start = periodStart(period);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return state.training.sessions.filter((session) => (
    session.status === "completed"
    && session.endedAt
    && new Date(session.endedAt) >= start
    && new Date(session.endedAt) <= end
  ));
}

function scheduledDayForDate(dateKey) {
  const weekday = new Date(`${dateKey}T12:00:00`).getDay();
  for (const routine of activeRoutines()) {
    const routineDay = routine.days.find((day) => routineDayWeekdays(day).includes(weekday));
    if (routineDay) return { routine, routineDay };
  }
  return null;
}

function plannedWorkoutStatus(dateKey, scheduled) {
  if (!scheduled) return "rest";
  const completed = state.training.sessions.some((session) => sessionMatchesScheduledDay(
    session,
    scheduled,
    dateKey,
    { completedOnly: true },
  ));
  if (completed) return "completed";
  return dateKey < today ? "missed" : "planned";
}

function upcomingScheduledWorkouts(limit = 6, horizonDays = 45) {
  const workouts = [];
  for (let offset = 0; offset <= horizonDays && workouts.length < limit; offset += 1) {
    const date = addDays(today, offset);
    const scheduled = scheduledDayForDate(date);
    if (!scheduled) continue;
    workouts.push({
      date,
      ...scheduled,
      status: plannedWorkoutStatus(date, scheduled),
    });
  }
  return workouts;
}

function formatTimer(seconds) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(safeSeconds / 60)).padStart(2, "0")}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function formatWorkoutDuration(seconds) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function parseDurationInput(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw) * 60;
  const parts = raw.split(":").map((part) => Number(part));
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !Number.isInteger(part) || part < 0)) {
    return NaN;
  }
  const [hours, minutes, seconds] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
  if (minutes > 59 || seconds > 59) return NaN;
  return (hours * 3600) + (minutes * 60) + seconds;
}

function formatPace(secondsPerKm) {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return "--:-- / km";
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = Math.round(secondsPerKm % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")} / km`;
}

function formatPaceForUnit(seconds, unit) {
  if (!Number.isFinite(seconds) || seconds <= 0) return `--:-- / ${unit}`;
  const rounded = Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainingSeconds = rounded % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")} / ${unit}`;
}

function cardioActivityDefinition(activityType) {
  return cardioActivityByType.get(activityType) ?? cardioActivityByType.get("run");
}

function cardioPrimaryResult(cardio) {
  const definition = cardioActivityDefinition(cardio?.activityType);
  if (!cardio?.durationSeconds) return { label: "Tiempo", value: "Sin registrar" };
  if (definition.metric === "speed") {
    return {
      label: "Velocidad media",
      value: cardio.averageSpeedKmh ? `${cardio.averageSpeedKmh.toLocaleString("es-ES")} km/h` : "Sin distancia",
    };
  }
  if (definition.metric === "swim") {
    return { label: "Ritmo medio", value: formatPaceForUnit(cardio.paceSecondsPer100m, "100 m") };
  }
  if (definition.metric === "rowing") {
    return { label: "Ritmo medio", value: formatPaceForUnit(cardio.paceSecondsPer500m, "500 m") };
  }
  if (definition.metric === "time") {
    return { label: "Tiempo activo", value: formatWorkoutDuration(cardio.durationSeconds) };
  }
  return { label: "Ritmo medio", value: formatPace(cardio.paceSecondsPerKm) };
}

function cardioSummary(cardio) {
  const definition = cardioActivityDefinition(cardio?.activityType);
  if (!cardio?.completedAt) return `${definition.label} · sin datos registrados`;
  const distance = cardio.distanceKm
    ? definition.distanceUnit === "m"
      ? `${Math.round(cardio.distanceKm * 1000).toLocaleString("es-ES")} m`
      : `${cardio.distanceKm.toLocaleString("es-ES")} km`
    : null;
  return [definition.label, distance, formatWorkoutDuration(cardio.durationSeconds), cardioPrimaryResult(cardio).value]
    .filter(Boolean)
    .join(" · ");
}

function sessionElapsedSeconds(session, now = Date.now()) {
  return Math.max(0, Math.round((now - new Date(session.startedAt).getTime()) / 1000));
}

function timerFor(exerciseId) {
  if (!restTimerStates.has(exerciseId)) {
    // El descanso por defecto de Ajustes es el punto de partida. Cada ejercicio
    // puede desviarse con sus botones, y esa desviación se conserva mientras
    // dure la sesión.
    const duration = state.owner.preferences?.defaultRestSeconds
      ?? defaultPreferences.defaultRestSeconds;
    restTimerStates.set(exerciseId, { duration, remaining: duration, running: false, intervalId: null });
  }
  return restTimerStates.get(exerciseId);
}

function stopExerciseTimer(exerciseId) {
  const timer = restTimerStates.get(exerciseId);
  if (!timer) return;
  if (timer.intervalId !== null) window.clearInterval(timer.intervalId);
  timer.intervalId = null;
  timer.running = false;
}

function stopAllRestTimers({ clear = false } = {}) {
  [...restTimerStates.keys()].forEach(stopExerciseTimer);
  if (clear) {
    restTimerStates.clear();
    activeRestExerciseId = null;
  }
  renderCompactRestBar();
}

function renderExerciseTimer(exerciseId) {
  if (activeRestExerciseId === exerciseId) renderCompactRestBar();
}

function renderCompactRestBar() {
  let root = document.getElementById("compactRestBar");
  const activeSession = getActiveSession(state);
  const timer = activeRestExerciseId ? restTimerStates.get(activeRestExerciseId) : null;
  if (!activeSession || !timer || (timer.remaining <= 0 && !timer.running)) {
    root?.remove();
    return;
  }
  if (!root) {
    root = createElement("aside", "compact-rest-bar");
    root.id = "compactRestBar";
    root.setAttribute("aria-label", "Temporizador de descanso");
    document.body.appendChild(root);
  }
  const exercise = activeSession.exercises.find((item) => item.id === activeRestExerciseId);
  const copyBlock = createElement("div", "compact-rest-copy");
  copyBlock.append(
    createElement("small", "", exercise ? `Descanso · ${exercise.exerciseName}` : "Descanso"),
    createElement("strong", "compact-rest-time", formatTimer(timer.remaining)),
  );
  copyBlock.querySelector("strong").setAttribute("aria-live", "off");
  const add = createButton("+30 s", "compact-rest-action", () => {
    timer.remaining = Math.min(3599, timer.remaining + 30);
    renderCompactRestBar();
  });
  const toggle = createButton(timer.running ? "Pausa" : "Seguir", "compact-rest-action", () => {
    toggleExerciseTimer(activeRestExerciseId);
  });
  toggle.setAttribute("aria-label", timer.running ? "Pausar descanso" : "Reanudar descanso");
  const skip = createButton("Saltar", "compact-rest-skip", () => {
    stopExerciseTimer(activeRestExerciseId);
    timer.remaining = 0;
    activeRestExerciseId = null;
    renderCompactRestBar();
  });
  root.replaceChildren(copyBlock, add, toggle, skip);
}

function toggleExerciseTimer(exerciseId) {
  const timer = timerFor(exerciseId);
  if (timer.running) {
    stopExerciseTimer(exerciseId);
    renderExerciseTimer(exerciseId);
    return;
  }
  [...restTimerStates.keys()].filter((id) => id !== exerciseId).forEach(stopExerciseTimer);
  if (timer.remaining <= 0) timer.remaining = timer.duration;
  timer.running = true;
  timer.intervalId = window.setInterval(() => {
    timer.remaining -= 1;
    if (timer.remaining <= 0) {
      timer.remaining = 0;
      stopExerciseTimer(exerciseId);
      showNotice("Descanso terminado.", { area: "trainingNotice" });
    }
    renderExerciseTimer(exerciseId);
  }, 1000);
  renderExerciseTimer(exerciseId);
}

// Guardar una serie arranca el descanso solo. Es el gesto que más fricción
// quita durante el entrenamiento y no registra nada por su cuenta, así que no
// choca con la regla de que nada se dé por hecho sin confirmarlo.
//
// Corregir una serie ya guardada NO lo arranca: ahí no acabas de entrenar,
// estás arreglando un número.
function autoRestTimerEnabled() {
  return (state.owner.preferences?.autoRestTimer ?? defaultPreferences.autoRestTimer) !== false;
}

function startRestAfterSet(exerciseId) {
  stopExerciseTimer(exerciseId);
  const timer = timerFor(exerciseId);
  timer.remaining = timer.duration;
  activeRestExerciseId = exerciseId;
  toggleExerciseTimer(exerciseId);
}

function dayTotals(day) {
  return {
    calories: sum(day.foods || [], "calories"),
    protein: sum(day.foods || [], "protein"),
    carbs: sum(day.foods || [], "carbs"),
    fat: sum(day.foods || [], "fat"),
  };
}

function createElement(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function createIcon(name, className = "ui-icon") {
  const namespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(namespace, "svg");
  icon.setAttribute("class", className);
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(namespace, "use");
  use.setAttribute("href", `assets/icons.svg#${name}`);
  icon.appendChild(use);
  return icon;
}

function createMuscleIcon(group) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", `muscle-icon muscle-icon-${group}`);
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("aria-hidden", "true");
  const addPath = (d) => {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  };
  const paths = {
    lower: [
      "M20 7c3 5 4 10 2 17l-5 17c-.4 1.5-2.2 2.1-3.5 1.2-1-.7-1.4-1.9-1.1-3.1l4.4-16.4c1.2-4.6.5-8.9-2.2-12.9z",
      "M28 7c-3 5-4 10-2 17l5 17c.4 1.5 2.2 2.1 3.5 1.2 1-.7 1.4-1.9 1.1-3.1l-4.4-16.4c-1.2-4.6-.5-8.9 2.2-12.9z",
    ],
    push: [
      "M9 20c2-8 7-12 15-12s13 4 15 12c-4-3-8-4-15-4S13 17 9 20z",
      "M10 22c4-3 8-4 14-4s10 1 14 4c-1 8-5 13-14 13S11 30 10 22z",
    ],
    pull: [
      "M24 7c9 0 15 5 17 14-5-4-10-6-17-6S12 17 7 21C9 12 15 7 24 7z",
      "M12 24c4 2 8 3 12 3s8-1 12-3c-2 8-6 13-12 16-6-3-10-8-12-16z",
    ],
    arms: [
      "M15 15c6-7 15-7 21-1-3 1-6 3-8 6-3 4-6 8-12 9-4 .7-7-3-5-7 1-2 2-4 4-7z",
      "M21 30c5 0 9-3 12-7 3 5 1 12-6 15-5 2-10-.4-11-5z",
    ],
    full: [
      "M24 6a7 7 0 0 1 7 7 7 7 0 0 1-14 0 7 7 0 0 1 7-7z",
      "M12 40c1-13 5-21 12-21s11 8 12 21c-7-3-17-3-24 0z",
    ],
    cardio: [
      "M25 8c4 0 7 3 7 7s-3 7-7 7-7-3-7-7 3-7 7-7z",
      "M18 24l8 3 5 6 6 1c2 .3 3 2 2.6 3.8-.3 1.5-1.7 2.5-3.2 2.2l-7.6-1.4-5.1-6.1-4.6 6.8c-.9 1.3-2.7 1.7-4 .8-1.3-.9-1.7-2.6-.8-4l6.8-10.1z",
      "M17 24l-5 3-3.2 5.5c-.8 1.4-2.6 1.9-4 .9-1.4-.8-1.8-2.6-1-4l3.9-6.5 7.2-4z",
    ],
  };
  (paths[group] ?? paths.full).forEach(addPath);
  return svg;
}

function createButton(text, className, onClick) {
  const button = createElement("button", `button ${className}`, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function createExerciseQuickAction(label, iconName, action, onClick) {
  const button = createButton("", "exercise-quick-action", onClick);
  button.dataset.quickAction = action;
  button.setAttribute("aria-label", label);
  // Inline paths avoid the file:// SVG <use> limitation on the mobile preview.
  button.append(createQuickActionIcon(iconName), createElement("span", "quick-action-label", label));
  return button;
}

function createQuickActionIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "quick-action-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    svg.appendChild(node);
  };
  const icons = {
    guide: () => { add("circle", { cx: "12", cy: "12", r: "9" }); add("path", { d: "M9.7 9a2.5 2.5 0 1 1 4.3 1.7c-.9.9-2 1.4-2 3" }); add("path", { d: "M12 17h.01" }); },
    note: () => { add("path", { d: "M5 4h14v16H5z" }); add("path", { d: "M8 9h8M8 13h5" }); },
    swap: () => { add("path", { d: "M7 7h11l-3-3M17 17H6l3 3" }); add("path", { d: "M18 7l-3 3M6 17l3-3" }); },
    skip: () => { add("path", { d: "M6 6l12 12M18 6L6 18" }); },
    trash: () => { add("path", { d: "M4 7h16M10 11v6M14 11v6M9 7l1-2h4l1 2M6 7l1 13h10l1-13" }); },
    check: () => add("path", { d: "m6 12 4 4 8-8" }),
  };
  (icons[name] ?? icons.guide)();
  return svg;
}

function trapModalFocus(overlay, { initialFocus, onEscape }) {
  const previouslyFocused = document.activeElement;
  const focusableSelector = [
    "button:not([disabled])",
    "input:not([disabled])",
    "textarea:not([disabled])",
    "select:not([disabled])",
    '[href]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(",");
  const focusables = () => [...overlay.querySelectorAll(focusableSelector)]
    .filter((element) => (
      !element.hidden
      && element.tabIndex >= 0
      && element.getAttribute("aria-hidden") !== "true"
    ));
  const handleKeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement);
    event.preventDefault();
    const step = event.shiftKey ? -1 : 1;
    const nextIndex = currentIndex === -1
      ? (event.shiftKey ? items.length - 1 : 0)
      : (currentIndex + step + items.length) % items.length;
    items[nextIndex].focus();
  };
  document.addEventListener("keydown", handleKeydown);
  window.requestAnimationFrame(() => initialFocus?.focus());
  return () => {
    document.removeEventListener("keydown", handleKeydown);
    if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
  };
}

function confirmDialog(message, {
  title = "Confirmar acción",
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    const previouslyFocused = document.activeElement;
    let settled = false;

    const overlay = createElement("div", "dialog-overlay");
    const box = createElement("div", "dialog-box");
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    const titleId = `dialogTitle-${Date.now()}`;
    const messageId = `dialogMessage-${Date.now()}`;
    box.setAttribute("aria-labelledby", titleId);
    box.setAttribute("aria-describedby", messageId);

    const titleEl = createElement("h3", "dialog-title", title);
    titleEl.id = titleId;
    const messageEl = createElement("p", "dialog-message", message);
    messageEl.id = messageId;

    function settle(result) {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", handleKeydown, true);
      overlay.remove();
      document.body.classList.remove("overlay-open");
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
      resolve(result);
    }

    const cancelBtn = createButton(cancelLabel, "button-secondary", () => settle(false));
    const confirmBtn = createButton(confirmLabel, danger ? "button-danger" : "button-primary", () => settle(true));
    const actions = createElement("div", "dialog-actions");
    actions.append(cancelBtn, confirmBtn);

    box.append(titleEl, messageEl, actions);
    overlay.appendChild(box);

    function handleKeydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        settle(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [cancelBtn, confirmBtn];
      const currentIndex = focusable.indexOf(document.activeElement);
      event.preventDefault();
      const step = event.shiftKey ? -1 : 1;
      const nextIndex = (currentIndex + step + focusable.length) % focusable.length;
      focusable[nextIndex].focus();
    }

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) settle(false);
    });

    document.addEventListener("keydown", handleKeydown, true);
    document.body.appendChild(overlay);
    document.body.classList.add("overlay-open");
    confirmBtn.focus();
  });
}

function openSetTypePicker(trigger, current = "effective") {
  return new Promise((resolve) => {
    const layer = createElement("div", "set-type-picker-layer");
    const popover = createElement("div", "set-type-popover");
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", "Tipo de serie");
    const choices = [
      ["warmup", "Calentamiento"],
      ["approach", "Aproximación"],
      ["effective", "Efectiva"],
    ];
    let settled = false;
    const close = (value = null) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeydown, true);
      layer.remove();
      trigger?.focus();
      resolve(value);
    };
    const buttons = choices.map(([value, label]) => {
      const button = createButton(label, `set-type-choice ${setTypeClass(value)}`, () => close(value));
      button.setAttribute("aria-pressed", String(value === current));
      popover.appendChild(button);
      return button;
    });
    function onKeydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
      if (event.key === "Tab") {
        const index = buttons.indexOf(document.activeElement);
        if (index === -1) return;
        event.preventDefault();
        buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
    }
    layer.addEventListener("pointerdown", (event) => {
      if (event.target === layer) close();
    });
    layer.appendChild(popover);
    document.body.appendChild(layer);
    document.addEventListener("keydown", onKeydown, true);
    (buttons.find((button) => button.getAttribute("aria-pressed") === "true") ?? buttons.at(-1)).focus();
  });
}

function openNumericWheel({ label, value, min, max, step, nullable = false }) {
  return new Promise((resolve) => {
    const itemHeight = 44;
    const numericCount = Math.round((max - min) / step) + 1;
    const totalCount = numericCount + (nullable ? 1 : 0);
    const valueAt = (index) => {
      if (nullable && index === 0) return null;
      const numericIndex = index - (nullable ? 1 : 0);
      return Number((min + numericIndex * step).toFixed(2));
    };
    const indexFor = (raw) => {
      if (nullable && (raw === null || raw === "" || raw === undefined)) return 0;
      const numeric = Math.min(max, Math.max(min, Number(raw)));
      return Math.min(totalCount - 1, Math.max(nullable ? 1 : 0,
        Math.round((numeric - min) / step) + (nullable ? 1 : 0)));
    };
    let selectedIndex = indexFor(value);
    let windowStart = 0;
    let scrollTimer = null;
    let settling = false;
    let releaseFocus = () => {};
    const overlay = createElement("div", "numeric-wheel-overlay");
    const sheet = createElement("section", "numeric-wheel-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", `Editar ${label}`);
    const header = createElement("header", "numeric-wheel-header");
    const cancel = createButton("Cancelar", "button-link", () => close(undefined));
    const title = createElement("strong", "", label);
    const done = createButton("Listo", "button-link numeric-wheel-done", () => close(valueAt(selectedIndex)));
    header.append(cancel, title, done);
    const wheel = createElement("div", "numeric-wheel-viewport");
    const list = createElement("div", "numeric-wheel-list");
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    wheel.appendChild(list);
    const hint = createElement("p", "numeric-wheel-hint", "Desliza para ajustar · toca el valor central para escribir");

    const displayValue = (itemValue) => itemValue === null
      ? "—"
      : Number.isInteger(itemValue) ? String(itemValue) : itemValue.toLocaleString("es-ES", { maximumFractionDigits: 2 });

    const openDirectInput = () => {
      const direct = document.createElement("input");
      direct.className = "numeric-wheel-direct-input";
      direct.type = "number";
      direct.inputMode = step < 1 ? "decimal" : "numeric";
      direct.min = String(min);
      direct.max = String(max);
      direct.step = String(step);
      direct.value = valueAt(selectedIndex) ?? "";
      direct.placeholder = nullable ? "Vacío" : String(min);
      direct.setAttribute("aria-label", `Escribir ${label}`);
      let inputClosed = false;
      const finish = (commitValue = true) => {
        if (inputClosed) return;
        inputClosed = true;
        if (commitValue) {
          const raw = direct.value;
          if (nullable && raw === "") selectedIndex = 0;
          else if (raw !== "" && Number.isFinite(Number(raw))) selectedIndex = indexFor(raw);
        }
        renderWindow(selectedIndex);
        direct.remove();
        if (overlay.isConnected) done.focus();
      };
      direct.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        }
      });
      direct.addEventListener("blur", finish, { once: true });
      wheel.appendChild(direct);
      direct.focus();
      direct.select();
    };

    const renderWindow = (centerIndex) => {
      const radius = 55;
      windowStart = Math.max(0, Math.min(totalCount - 1, centerIndex) - radius);
      const end = Math.min(totalCount, windowStart + radius * 2 + 1);
      if (end - windowStart < radius * 2 + 1) windowStart = Math.max(0, end - radius * 2 - 1);
      const fragment = document.createDocumentFragment();
      for (let index = windowStart; index < end; index += 1) {
        const option = createElement("button", "numeric-wheel-option", displayValue(valueAt(index)));
        option.type = "button";
        option.dataset.wheelIndex = String(index);
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(index === selectedIndex));
        option.tabIndex = index === selectedIndex ? 0 : -1;
        option.addEventListener("click", () => {
          if (index === selectedIndex) {
            openDirectInput();
            return;
          }
          selectedIndex = index;
          list.scrollTo({ top: (index - windowStart) * itemHeight, behavior: scrollBehavior() });
        });
        fragment.appendChild(option);
      }
      settling = true;
      list.replaceChildren(fragment);
      list.scrollTop = (selectedIndex - windowStart) * itemHeight;
      window.requestAnimationFrame(() => { settling = false; });
    };

    const updateSelection = () => {
      if (settling) return;
      const next = Math.min(totalCount - 1, Math.max(0,
        windowStart + Math.round(list.scrollTop / itemHeight)));
      if (next === selectedIndex) return;
      selectedIndex = next;
      list.querySelectorAll("[data-wheel-index]").forEach((option) => {
        const selected = Number(option.dataset.wheelIndex) === selectedIndex;
        option.setAttribute("aria-selected", String(selected));
        option.tabIndex = selected ? 0 : -1;
      });
      const localIndex = selectedIndex - windowStart;
      if (localIndex < 8 || localIndex > list.children.length - 9) renderWindow(selectedIndex);
    };
    list.addEventListener("scroll", () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(updateSelection, 70);
    }, { passive: true });
    list.addEventListener("scrollend", updateSelection);
    list.addEventListener("keydown", (event) => {
      const movement = {
        ArrowUp: -1,
        ArrowDown: 1,
        PageUp: -5,
        PageDown: 5,
        Home: -totalCount,
        End: totalCount,
      }[event.key];
      if (movement === undefined) return;
      event.preventDefault();
      selectedIndex = Math.min(totalCount - 1, Math.max(0, selectedIndex + movement));
      renderWindow(selectedIndex);
      window.requestAnimationFrame(() => list.querySelector('[aria-selected="true"]')?.focus());
    });

    function close(result) {
      window.clearTimeout(scrollTimer);
      overlay.remove();
      document.body.classList.remove("overlay-open");
      releaseFocus();
      resolve(result);
    }
    overlay.addEventListener("pointerdown", (event) => {
      if (event.target === overlay) close(undefined);
    });
    sheet.append(header, wheel, hint);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    document.body.classList.add("overlay-open");
    renderWindow(selectedIndex);
    releaseFocus = trapModalFocus(overlay, { initialFocus: done, onEscape: () => close(undefined) });
  });
}

function runOnce(control, action, key = null) {
  if (control.disabled || control.dataset.pending === "true" || (key && pendingSetSubmissions.has(key))) {
    return false;
  }
  if (key) pendingSetSubmissions.add(key);
  control.dataset.pending = "true";
  control.disabled = true;
  const result = action();
  window.setTimeout(() => {
    delete control.dataset.pending;
    control.disabled = false;
    if (key) pendingSetSubmissions.delete(key);
  }, 500);
  return result;
}

function renderEmpty(container, title, detail) {
  const item = createElement("div", "empty-state");
  const strong = createElement("strong", "", title);
  const paragraph = createElement("p", "", detail);
  item.append(strong, paragraph);
  container.replaceChildren(item);
}

function createLogItem(title, detail, actions = []) {
  const item = document.createElement("li");
  const copyBlock = document.createElement("div");
  copyBlock.append(
    createElement("strong", "", title),
    createElement("small", "", detail),
  );
  item.appendChild(copyBlock);
  if (actions.length) {
    const actionBlock = createElement("div", "item-actions");
    actionBlock.append(...actions);
    item.appendChild(actionBlock);
  }
  return item;
}

function setDailyForm(date) {
  const day = getLegacyDay(date);
  $("weight").value = day.weight ?? "";
  $("waist").value = day.waist ?? "";
  $("steps").value = day.steps ?? "";
  $("cardioMinutes").value = day.cardioMinutes ?? "";
  $("sleep").value = day.sleep ?? "";
  $("energy").value = day.energy ?? "";
  $("hunger").value = day.hunger ?? "";
  $("shoulderPain").value = day.shoulderPain ?? "";
  $("notes").value = day.notes ?? "";
}

function sessionMatchesScheduledDay(session, scheduled, date, { completedOnly = false } = {}) {
  if (!session || !scheduled || session.source?.type !== "routine_day") return false;
  if (completedOnly && session.status !== "completed") return false;
  const sessionDate = session.status === "completed"
    ? dateKeyFromIso(session.endedAt)
    : dateKeyFromIso(session.startedAt);
  return sessionDate === date
    && session.source.routineId === scheduled.routine.id
    && session.source.routineDayId === scheduled.routineDay.id;
}

// Un día del diario reciente. Devuelve también si tiene algo que contar: sin
// esto la lista imprime todos los días del calendario desde el primer registro,
// vacíos incluidos, y la página no termina nunca.
function createTimelineDayItem(date, targets) {
  const day = state.legacy.days[date] ?? { foods: [], workouts: [] };
  const totals = dayTotals(day);
  const sessions = state.training.sessions.filter(
    (session) => session.status === "completed" && dateKeyFromIso(session.endedAt) === date,
  );
  const scheduled = scheduledDayForDate(date);
  const completedScheduled = scheduled && sessions.some((session) => (
    sessionMatchesScheduledDay(session, scheduled, date, { completedOnly: true })
  ));
  const isPast = date < today;
  const trainingStatus = sessions.length
    ? scheduled
      ? completedScheduled ? "Completado" : "Extra · plan pendiente"
      : "Extra"
    : scheduled
      ? isPast ? "No realizado" : "Planificado"
      : "Descanso";
  const steps = Number(day.steps) || 0;
  const hasContent = Boolean(
    sessions.length || steps || totals.calories || (day.foods ?? []).length || day.notes || scheduled,
  );

  // Dentro de un mes, repetir el objetivo en cada fila alargaba la línea hasta
  // ocupar tres renglones. El objetivo ya está arriba y en el detalle del día.
  const details = [
    `${steps.toLocaleString("es-ES")} pasos`,
    `${totals.calories.toLocaleString("es-ES")} kcal`,
    scheduled ? `${scheduled.routineDay.name}: ${trainingStatus}` : trainingStatus,
  ].join(" · ");
  const item = createElement("li", "timeline-item");
  item.classList.add(`timeline-${trainingStatus.toLocaleLowerCase("es").replace(/\s+/g, "-")}`);
  const openDay = createElement("button", "timeline-open");
  openDay.type = "button";
  openDay.setAttribute("aria-label", `Abrir el resumen completo del ${date}`);
  // El año y el mes ya los dice el desplegable que contiene la fila.
  const fecha = createElement("time", "timeline-date", shortDayLabel(date));
  fecha.dateTime = date;
  openDay.append(fecha, createElement("div", "timeline-content", details));
  sessions.forEach((session) => {
    const isCardioSession = (session.sessionType ?? "strength") === "cardio";
    openDay.appendChild(createElement(
      "small",
      "muted",
      isCardioSession
        ? `${session.source.label} · ${cardioSummary(session.cardio)}`
        : `${session.source.label} · ${countLabel(sessionSetCount(session), "serie")} guardadas`,
    ));
  });
  if (day.notes) openDay.appendChild(createElement("small", "muted", day.notes));
  openDay.appendChild(createElement("span", "timeline-chevron", "›"));
  openDay.addEventListener("click", () => openDailyDetail(date));
  item.appendChild(openDay);
  return { item, hasContent, sessions: sessions.length };
}

// El diario se agrupa en año > mes > días, plegado. Con dos meses de uso la
// lista plana ya medía catorce pantallas y no se podía recorrer.
function renderDiaryTimeline(targets) {
  const timeline = $("dailyTimeline");
  timeline.replaceChildren();
  $("diaryPeriodSummary").textContent = {
    total: "Desde el inicio",
    month: "Este mes",
    week: "Esta semana",
    day: "Hoy",
  }[diaryPeriod] ?? "Periodo seleccionado";

  const porAño = new Map();
  dateKeysForPeriod().forEach((date) => {
    const { item, hasContent, sessions } = createTimelineDayItem(date, targets);
    if (!hasContent) return;
    const [año, mes] = date.split("-");
    if (!porAño.has(año)) porAño.set(año, new Map());
    const meses = porAño.get(año);
    if (!meses.has(mes)) meses.set(mes, { items: [], dias: 0, sesiones: 0 });
    const grupo = meses.get(mes);
    grupo.items.push(item);
    grupo.dias += 1;
    grupo.sesiones += sessions;
  });

  if (!porAño.size) {
    timeline.appendChild(createElement("li", "timeline-empty", "Todavía no hay registros. Guarda hoy tus primeras métricas."));
    return;
  }

  const añoActual = today.slice(0, 4);
  const mesActual = today.slice(5, 7);
  porAño.forEach((meses, año) => {
    const totalSesiones = [...meses.values()].reduce((suma, grupo) => suma + grupo.sesiones, 0);
    const totalDias = [...meses.values()].reduce((suma, grupo) => suma + grupo.dias, 0);
    const añoItem = document.createElement("li");
    const añoDetalle = createElement("details", "timeline-year");
    añoDetalle.open = diaryOpenGroups.has(año) || (!diaryOpenGroups.size && año === añoActual);
    añoDetalle.addEventListener("toggle", () => {
      if (añoDetalle.open) diaryOpenGroups.add(año);
      else diaryOpenGroups.delete(año);
    });
    const añoResumen = document.createElement("summary");
    añoResumen.append(
      createElement("strong", "", año),
      createElement("small", "muted", `${countLabel(totalDias, "día")} · ${countLabel(totalSesiones, "entrenamiento")}`),
    );
    añoDetalle.appendChild(añoResumen);

    const listaMeses = createElement("ul", "timeline-month-list");
    meses.forEach((grupo, mes) => {
      const clave = `${año}-${mes}`;
      const mesItem = document.createElement("li");
      const mesDetalle = createElement("details", "timeline-month");
      mesDetalle.open = diaryOpenGroups.has(clave) || (!diaryOpenGroups.size && clave === `${añoActual}-${mesActual}`);
      mesDetalle.addEventListener("toggle", () => {
        if (mesDetalle.open) diaryOpenGroups.add(clave);
        else diaryOpenGroups.delete(clave);
      });
      const mesResumen = document.createElement("summary");
      mesResumen.append(
        createElement("strong", "", monthName(clave)),
        createElement("small", "muted", `${countLabel(grupo.dias, "día")} · ${countLabel(grupo.sesiones, "entrenamiento")}`),
      );
      mesDetalle.appendChild(mesResumen);
      const listaDias = createElement("ul", "timeline-list");
      grupo.items.forEach((item) => listaDias.appendChild(item));
      mesDetalle.appendChild(listaDias);
      mesItem.appendChild(mesDetalle);
      listaMeses.appendChild(mesItem);
    });
    añoDetalle.appendChild(listaMeses);
    añoItem.appendChild(añoDetalle);
    timeline.appendChild(añoItem);
  });
}

function shortDayLabel(date) {
  const etiqueta = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric" })
    .format(new Date(`${date}T12:00:00`));
  return etiqueta.charAt(0).toLocaleUpperCase("es") + etiqueta.slice(1);
}

function monthName(clave) {
  const nombre = new Intl.DateTimeFormat("es-ES", { month: "long" })
    .format(new Date(`${clave}-01T12:00:00`));
  return nombre.charAt(0).toLocaleUpperCase("es") + nombre.slice(1);
}

function renderDailyDashboard() {
  const selectedDate = $("entryDate").value || today;
  const selectedDay = getLegacyDay(selectedDate);
  const selectedTotals = dayTotals(selectedDay);
  const targets = getTargets();
  const selectedDateValue = new Date(`${selectedDate}T12:00:00`);
  $("diaryDateTitle").textContent = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(selectedDateValue);

  const suggested = scheduledDayForDate(selectedDate);
  const completedScheduledSession = suggested
    ? state.training.sessions.find((session) => sessionMatchesScheduledDay(
      session,
      suggested,
      selectedDate,
      { completedOnly: true },
    ))
    : null;
  const dailyGoalRatios = [
    targets.steps > 0 ? Math.min(1, (Number(selectedDay.steps) || 0) / targets.steps) : null,
    targets.calories > 0 ? Math.min(1, selectedTotals.calories / targets.calories) : null,
    suggested ? (completedScheduledSession ? 1 : 0) : null,
  ].filter((ratio) => ratio !== null);
  const dailyProgress = dailyGoalRatios.length
    ? Math.round((dailyGoalRatios.reduce((total, ratio) => total + ratio, 0) / dailyGoalRatios.length) * 100)
    : 0;
  $("weeklyRing").style.setProperty("--ring-progress", String(dailyProgress));
  $("weeklyRingValue").textContent = `${dailyProgress}%`;
  const completedGoals = dailyGoalRatios.filter((ratio) => ratio >= 1).length;
  $("dailyGoalCount").textContent = `${completedGoals} de ${dailyGoalRatios.length} objetivos`;
  const title = $("dashboardWorkoutTitle");
  const detail = $("dashboardWorkoutDetail");
  const start = $("dashboardStartWorkoutBtn");
  const exerciseList = $("dashboardWorkoutExercises");
  const todayPlanCard = $("todayPlanCard");
  applyRoutineVisualClasses(todayPlanCard, suggested?.routine ?? null);
  todayPlanCard.classList.toggle("color-panel-blue", !suggested);
  exerciseList.replaceChildren();
  if (suggested) {
    title.textContent = `${suggested.routine.name} · ${suggested.routineDay.name}`;
    const isCardioPlan = routineDayType(suggested.routineDay) === "cardio";
    detail.textContent = isCardioPlan
      ? `${cardioActivityDefinition(suggested.routineDay.cardioType).label} · ${weekdayName(new Date(`${selectedDate}T12:00:00`).getDay())}`
      : `${countLabel(suggested.routineDay.exercises.length, "ejercicio")} · ${weekdayName(new Date(`${selectedDate}T12:00:00`).getDay())}`;
    if (isCardioPlan) {
      const cardioDefinition = cardioActivityDefinition(suggested.routineDay.cardioType);
      exerciseList.appendChild(createElement("li", "today-rest-message", cardioDefinition.help));
    } else {
      suggested.routineDay.exercises.slice().sort((a, b) => a.order - b.order).forEach((exercise) => {
        const item = createElement("li");
        item.append(createElement("span", "", `${exercise.order}. ${exercise.exerciseName}`));
        exerciseList.appendChild(item);
      });
    }
    start.dataset.routineDay = routineDayValue(suggested.routine.id, suggested.routineDay.id);
    start.dataset.date = selectedDate;
    const activeSession = getActiveSession(state);
    const activeScheduledSession = sessionMatchesScheduledDay(activeSession, suggested, selectedDate);
    if (selectedDate !== today) {
      start.dataset.action = "review";
      start.disabled = false;
      start.textContent = "Ver resumen del día";
    } else if (activeScheduledSession) {
      start.dataset.action = "continue";
      start.disabled = false;
      start.textContent = "Continuar entrenamiento";
    } else if (completedScheduledSession) {
      start.dataset.action = "review";
      start.disabled = false;
      start.textContent = "Ver entrenamiento completado";
    } else if (activeSession) {
      start.dataset.action = "";
      start.disabled = true;
      start.textContent = "Termina el entrenamiento en curso";
    } else {
      start.dataset.action = "start";
      start.disabled = !isCardioPlan && !suggested.routineDay.exercises.length;
      start.textContent = "Empezar entrenamiento";
    }
  } else {
    title.textContent = "Día de descanso";
    detail.textContent = "No tienes ningún entrenamiento asignado a este día.";
    exerciseList.appendChild(createElement("li", "today-rest-message", "Recupera, camina o registra una sesión extra desde Entrenamiento."));
    start.dataset.routineDay = "";
    start.dataset.action = "";
    start.dataset.date = selectedDate;
    start.disabled = true;
    start.textContent = "Sin entrenamiento planificado";
  }

  const steps = Number(selectedDay.steps) || 0;
  const cardio = Number(selectedDay.cardioMinutes) || 0;
  $("dashboardActivityValue").textContent = `${steps.toLocaleString("es-ES")} / ${targets.steps.toLocaleString("es-ES")} pasos`;
  $("dashboardStepsProgress").max = targets.steps || 1;
  $("dashboardStepsProgress").value = steps;
  $("dashboardActivityDetail").textContent = cardio
    ? `${cardio} min de cardio · registro manual.`
    : "Sin cardio registrado · datos manuales por ahora.";
  $("dashboardNutritionValue").textContent = `${selectedTotals.calories.toLocaleString("es-ES")} / ${targets.calories.toLocaleString("es-ES")} kcal`;
  $("dashboardCaloriesProgress").max = targets.calories || 1;
  $("dashboardCaloriesProgress").value = selectedTotals.calories;
  const remainingCalories = targets.calories - selectedTotals.calories;
  $("dashboardNutritionDetail").textContent = remainingCalories > 0
    ? `Quedan ${remainingCalories.toLocaleString("es-ES")} kcal para el objetivo del día.`
    : remainingCalories === 0
      ? "Objetivo diario de calorías alcanzado."
      : `${Math.abs(remainingCalories).toLocaleString("es-ES")} kcal por encima del objetivo.`;

  renderDiaryTimeline(targets);
}

function createDayDetailSection(title, tone = null) {
  const section = createElement(
    "section",
    `day-detail-section${tone ? ` day-detail-section-${tone}` : ""}`,
  );
  section.appendChild(createElement("h3", "", title));
  return section;
}

function createDayMetric(label, value) {
  const item = createElement("article", "day-detail-metric");
  item.append(createElement("small", "", label), createElement("strong", "", value));
  return item;
}

function openDailyDetail(date) {
  const day = state.legacy.days[date] ?? { foods: [], workouts: [] };
  const totals = dayTotals(day);
  const targets = getTargets();
  const sessions = state.training.sessions
    .filter((session) => session.status === "completed" && dateKeyFromIso(session.endedAt) === date)
    .sort((left, right) => right.endedAt.localeCompare(left.endedAt));
  const scheduled = scheduledDayForDate(date);
  const dateValue = new Date(`${date}T12:00:00`);
  $("dailyDetailTitle").textContent = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateValue);

  const content = $("dailyDetailContent");
  content.replaceChildren();
  const metrics = createDayDetailSection("Resumen del día");
  const metricGrid = createElement("div", "day-detail-metrics");
  metricGrid.append(
    createDayMetric("Pasos", `${(Number(day.steps) || 0).toLocaleString("es-ES")} / ${targets.steps.toLocaleString("es-ES")}`),
    createDayMetric("Calorías", `${totals.calories.toLocaleString("es-ES")} / ${targets.calories.toLocaleString("es-ES")} kcal`),
    createDayMetric("Proteína", `${totals.protein.toLocaleString("es-ES")} / ${targets.protein.toLocaleString("es-ES")} g`),
    createDayMetric("Cardio", `${Number(day.cardioMinutes) || 0} min`),
    createDayMetric("Peso", day.weight !== null && day.weight !== undefined ? `${day.weight} kg` : "Sin registrar"),
    createDayMetric("Cintura", day.waist !== null && day.waist !== undefined ? `${day.waist} cm` : "Sin registrar"),
    createDayMetric("Sueño", day.sleep ? `${day.sleep} / 10` : "Sin registrar"),
    createDayMetric("Energía", day.energy ? `${day.energy} / 10` : "Sin registrar"),
  );
  metrics.appendChild(metricGrid);
  if (day.notes) metrics.appendChild(createElement("p", "day-detail-note", day.notes));
  content.appendChild(metrics);

  const nutrition = createDayDetailSection("Nutrición registrada", "nutrition");
  const macroSummary = createElement("p", "muted", `${totals.calories} kcal · ${totals.protein} g proteína · ${totals.carbs} g carbohidratos · ${totals.fat} g grasas`);
  nutrition.appendChild(macroSummary);
  const foods = createElement("ul", "day-detail-list");
  (day.foods ?? []).forEach((food) => foods.appendChild(createLogItem(
    food.name,
    `${Number(food.calories) || 0} kcal · ${Number(food.protein) || 0} g proteína · ${Number(food.carbs) || 0} g HC · ${Number(food.fat) || 0} g grasa`,
  )));
  if (!foods.children.length) foods.appendChild(createElement("li", "muted", "No se registraron comidas este día."));
  nutrition.appendChild(foods);
  content.appendChild(nutrition);

  const training = createDayDetailSection("Entrenamiento", "training");
  training.appendChild(createElement(
    "p",
    "muted",
    scheduled
      ? `Planificado: ${scheduled.routine.name} · ${scheduled.routineDay.name}`
      : "No había una rutina asignada a este día.",
  ));
  if (!sessions.length) {
    training.appendChild(createElement("p", "day-detail-empty", "No se finalizó ningún entrenamiento este día."));
  }
  sessions.forEach((session) => {
    const sessionCard = createElement("article", "day-session-card");
    const durationText = session.durationSeconds
      ? ` · ${formatWorkoutDuration(session.durationSeconds)} de entreno`
      : "";
    const isCardioSession = (session.sessionType ?? "strength") === "cardio";
    sessionCard.append(
      createElement("h4", "", session.source.label),
      createElement(
        "small",
        "muted",
        isCardioSession
          ? `${formatDateTime(session.endedAt)} · ${cardioSummary(session.cardio)}${session.cardio?.steps ? ` · ${session.cardio.steps.toLocaleString("es-ES")} pasos` : ""}${durationText}`
          : `${formatDateTime(session.endedAt)} · ${sessionSetCount(session)} series${durationText}`,
      ),
    );
    if (isCardioSession) {
      if (session.cardio?.note) sessionCard.appendChild(createElement("p", "day-detail-note", session.cardio.note));
      training.appendChild(sessionCard);
      return;
    }
    session.exercises.slice().sort((a, b) => a.order - b.order).forEach((exercise) => {
      const exerciseBlock = createElement("section", "day-session-exercise");
      exerciseBlock.appendChild(createElement(
        "strong",
        "",
        exercise.status === "skipped" ? `${exercise.exerciseName} · no realizado` : exercise.exerciseName,
      ));
      const sets = createElement("ol", "day-set-list");
      exercise.sets.slice().sort((a, b) => a.order - b.order).forEach((workoutSet) => {
        const set = createElement("li", "day-set-row");
        set.classList.toggle("set-skipped", workoutSet.status === "skipped");
        set.append(
          createElement("span", "set-number", String(workoutSet.order)),
          createElement("span", "", formatSet(workoutSet)),
        );
        if (workoutSet.note) set.appendChild(createElement("small", "muted", workoutSet.note));
        sets.appendChild(set);
      });
      if (!sets.children.length && exercise.status !== "skipped") {
        sets.appendChild(createElement("li", "muted", "Sin series registradas."));
      }
      exerciseBlock.appendChild(sets);
      sessionCard.appendChild(exerciseBlock);
    });
    training.appendChild(sessionCard);
  });
  content.appendChild(training);
  $("dailyDetailPanel").hidden = false;
  document.body.classList.add("overlay-open");
  $("dailyDetailCloseBtn").focus();
}

function closeDailyDetail() {
  $("dailyDetailPanel").hidden = true;
  document.body.classList.remove("overlay-open");
}

function renderFoods() {
  const day = getLegacyDay();
  const totals = dayTotals(day);
  const targets = getTargets();
  $("nutritionCaloriesValue").textContent = totals.calories.toLocaleString("es-ES");
  $("nutritionCaloriesValue").nextElementSibling.textContent = `/ ${targets.calories.toLocaleString("es-ES")} kcal`;
  $("nutritionProteinValue").textContent = `${totals.protein} / ${targets.protein} g`;
  $("nutritionCarbsValue").textContent = `${totals.carbs} g`;
  $("nutritionFatValue").textContent = `${totals.fat} g`;
  $("nutritionProteinProgress").value = totals.protein;
  $("nutritionProteinProgress").max = targets.protein || 1;
  $("nutritionCarbsProgress").value = totals.carbs;
  $("nutritionFatProgress").value = totals.fat;
  const list = $("foodList");
  list.replaceChildren();

  (day.foods || []).forEach((food, index) => {
    const removeButton = createButton("Borrar", "button-danger", async () => {
      if (!(await confirmDialog(`¿Borrar “${food.name}”?`, { title: "Borrar comida", confirmLabel: "Borrar", danger: true }))) return;
      commit((next) => {
        getLegacyDay(undefined, true, next).foods.splice(index, 1);
      }, "Comida borrada.");
    });
    list.appendChild(createLogItem(
      String(food.name ?? "Sin nombre"),
      `${Number(food.calories) || 0} kcal · ${Number(food.protein) || 0} g proteína · ${Number(food.carbs) || 0} g HC · ${Number(food.fat) || 0} g grasa`,
      [removeButton],
    ));
  });

  if (!list.children.length) {
    list.appendChild(createLogItem("Sin comidas registradas", "Añade la primera comida del día."));
  }
}

function renderNutritionLibrary() {
  ensureUiState(state);
  const recipes = state.nutrition.recipes;
  const labels = state.nutrition.labels;
  $("recipeCount").textContent = countLabel(recipes.length, "receta");
  $("labelCount").textContent = countLabel(labels.length, "etiqueta");
  const recipeList = $("recipeList");
  recipeList.replaceChildren();
  recipes.forEach((recipe) => {
    const card = createElement("article", "nutrition-library-card");
    const heading = createElement("div", "nutrition-library-heading");
    heading.append(
      createElement("strong", "", recipe.name),
      createElement("span", "count-badge", `${recipe.caloriesPerServing ?? recipe.calories ?? 0} kcal`),
    );
    const ingredients = createElement("ul", "ingredient-list");
    (recipe.ingredients ?? []).forEach((ingredient) => {
      ingredients.appendChild(createElement(
        "li",
        "",
        typeof ingredient === "string" ? ingredient : `${ingredient.name} · ${ingredient.grams} g`,
      ));
    });
    const add = createButton("+ Añadir al día", "button-accent recipe-add-button", () => {
      commit((next) => {
        getLegacyDay(undefined, true, next).foods.push({
          name: recipe.name,
          calories: Number(recipe.caloriesPerServing ?? recipe.calories) || 0,
          protein: Number(recipe.proteinPerServing ?? recipe.protein) || 0,
          carbs: Number(recipe.carbs) || 0,
          fat: Number(recipe.fat) || 0,
          recipeId: recipe.id,
        });
      }, `${recipe.name} añadido al diario.`);
    });
    card.append(heading, ingredients, add);
    recipeList.appendChild(card);
  });
  if (!recipeList.children.length) renderEmpty(recipeList, "Todavía no hay recetas", "Las recetas calculadas por ingredientes aparecerán aquí.");

  const labelList = $("labelList");
  labelList.replaceChildren();
  labels.forEach((label) => {
    const card = createElement("article", "nutrition-library-card label-card");
    const heading = createElement("div", "nutrition-library-heading");
    heading.append(
      createElement("strong", "", label.product ?? label.name),
      createElement("span", "count-badge", label.brand || "Sin marca"),
    );
    card.append(heading);
    if (label.photoDataUrl) {
      const image = document.createElement("img");
      image.className = "saved-label-photo";
      image.src = label.photoDataUrl;
      image.alt = `Etiqueta de ${label.product ?? label.name}`;
      card.appendChild(image);
    }
    card.append(
      createElement("p", "label-values", `${label.caloriesPer100g ?? label.calories100 ?? 0} kcal · ${label.proteinPer100g ?? label.protein100 ?? 0} g proteína · ${label.carbsPer100g ?? label.carbs100 ?? 0} g HC · ${label.fatPer100g ?? label.fat100 ?? 0} g grasa / 100 g`),
      createElement("small", "muted", label.photoName ? `Foto de referencia: ${label.photoName}` : "Sin foto de referencia"),
    );
    labelList.appendChild(card);
  });
  if (!labelList.children.length) renderEmpty(labelList, "Todavía no hay etiquetas", "Guarda cada producto con su marca y los valores del envase.");
}

function renderSettings() {
  ensureUiState(state);
  const profile = state.owner.profile;
  const targets = getTargets();
  const preferences = getPreferences();
  $("profileName").value = state.owner.displayName ?? "";
  $("profileBirthDate").value = profile.birthDate ?? "";
  $("profileHeight").value = profile.heightCm ?? "";
  $("profileWeight").value = profile.weightKg ?? "";
  $("targetCalories").value = targets.calories;
  $("targetProtein").value = targets.protein;
  $("targetSteps").value = targets.steps;
  $("defaultRestSeconds").value = preferences.defaultRestSeconds;
  $("autoRestTimer").checked = preferences.autoRestTimer !== false;
  $("mapFigure").value = preferences.mapFigure ?? defaultPreferences.mapFigure;
  $("effortScale").value = preferences.effortScale;
  document.querySelectorAll('input[name="accentColor"]').forEach((input) => {
    input.checked = input.value === preferences.accentColor;
  });
  document.querySelectorAll('input[name="appearanceMode"]').forEach((input) => {
    input.checked = input.value === preferences.appearanceMode;
  });
  $("settingsProfileSummary").textContent = state.owner.displayName?.trim() || "Usuario local";
  $("settingsGoalsSummary").textContent =
    `${targets.calories.toLocaleString("es-ES")} kcal · ${targets.protein.toLocaleString("es-ES")} g proteína · ${targets.steps.toLocaleString("es-ES")} pasos`;
  $("settingsAppearanceSummary").textContent =
    `${appearanceLabels[preferences.appearanceMode] ?? "Automático"} · ${accentLabels[preferences.accentColor] ?? "Lima"}`;
  $("settingsWorkoutSummary").textContent =
    `${preferences.effortScale === "none" ? "Sin escala" : preferences.effortScale.toUpperCase()} · ${preferences.defaultRestSeconds} s`
    + `${preferences.autoRestTimer === false ? "" : " · timer automático"}`;
  const demoSessions = state.training.sessions.filter((session) => session.isDemo).length;
  const demoDays = Object.values(state.legacy.days).filter((day) => day?.isDemo).length;
  // La demo es una herramienta de revisión de la cuenta maestra. Quien ya la
  // tenga cargada sigue viendo la tarjeta, pero solo para poder quitarla.
  const demoActive = Boolean(demoSessions || demoDays);
  $("demoDataCard").hidden = !account?.isAdmin && !demoActive;
  $("loadDemoDataBtn").hidden = !account?.isAdmin;
  $("adminUsersRow").hidden = !account?.isAdmin;
  if (settingsView === "users" && !account?.isAdmin) settingsView = "menu";
  $("demoDataSummary").textContent = demoSessions || demoDays
    ? `Demo activa: ${demoDays.toLocaleString("es-ES")} días y ${demoSessions.toLocaleString("es-ES")} entrenamientos ficticios.`
    : "Carga una historia ficticia para revisar Diario, progreso, rutinas y nutrición sin esperar semanas.";
  renderAccount();
  setSettingsView(settingsView);
}

function renderProgress() {
  const select = $("progressExerciseSelect");
  const previous = select.value;
  const completedExerciseIds = new Map();
  const periodSessions = sessionsInDiaryPeriod();
  periodSessions
    .forEach((session) => session.exercises.forEach((exercise) => {
      // status === "completed" no es redundante: una serie anulada no lleva
      // setType ni isWarmup, así que el ?? la daba por efectiva y el ejercicio
      // entraba en la lista con la gráfica vacía. Una anulada no es trabajo.
      if (exercise.sets.some((workoutSet) => workoutSet.status === "completed"
        && (workoutSet.setType ?? (workoutSet.isWarmup ? "warmup" : "effective")) === "effective")) {
        completedExerciseIds.set(exercise.exerciseId, exercise.exerciseName);
      }
    }));
  select.replaceChildren();
  [...completedExerciseIds.entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "es"))
    .forEach(([id, name]) => select.appendChild(new Option(name, id)));
  if (!select.children.length) select.appendChild(new Option("Sin ejercicios finalizados", ""));
  select.value = completedExerciseIds.has(previous) ? previous : select.options[0]?.value ?? "";

  const points = [];
  periodSessions
    .sort((a, b) => a.endedAt.localeCompare(b.endedAt))
    .forEach((session) => {
      const exercise = session.exercises.find((item) => item.exerciseId === select.value);
      if (!exercise) return;
      const effectiveSets = exercise.sets.filter(
        (workoutSet) => workoutSet.status === "completed" && (workoutSet.setType ?? (workoutSet.isWarmup ? "warmup" : "effective")) === "effective",
      );
      if (!effectiveSets.length) return;
      const best = effectiveSets.slice().sort((a, b) => (
        (Number(b.loadKg) || 0) - (Number(a.loadKg) || 0)
        || (Number(b.reps) || 0) - (Number(a.reps) || 0)
      ))[0];
      points.push({
        date: session.endedAt,
        load: Number(best.loadKg) || 0,
        reps: Number(best.reps) || 0,
        rir: best.rir,
      });
    });

  const rows = $("exerciseProgressRows");
  rows.replaceChildren();
  // Igual que el catálogo: unas pocas filas y ampliar a petición. Con meses de
  // historial en un solo ejercicio, la tabla completa hacía interminable la
  // pantalla del Diario.
  const ordenados = points.slice().reverse();
  const visibles = exerciseProgressExpanded ? ordenados : ordenados.slice(0, PROGRESS_ROWS_STEP);
  const masBoton = $("exerciseProgressMore");
  masBoton.hidden = ordenados.length <= PROGRESS_ROWS_STEP;
  masBoton.textContent = exerciseProgressExpanded
    ? `Ver solo las ${PROGRESS_ROWS_STEP} últimas`
    : `Ver las ${ordenados.length} sesiones`;
  visibles.forEach((point) => {
    const row = document.createElement("tr");
    [
      formatDateTime(point.date),
      `${point.load} kg`,
      String(point.reps),
      formatValue(point.rir),
    ].forEach((value) => row.appendChild(createElement("td", "", value)));
    rows.appendChild(row);
  });
  if (!rows.children.length) {
    const row = document.createElement("tr");
    const cell = createElement("td", "", "No hay series efectivas en este periodo.");
    cell.colSpan = 4;
    row.appendChild(cell);
    rows.appendChild(row);
  }
  renderExerciseChart(points);
}

function renderExerciseChart(points, container = $("exerciseProgressChart")) {
  container.replaceChildren();
  if (!points.length) {
    renderEmpty(container, "Sin datos comparables", "Finaliza una sesión con al menos una serie efectiva.");
    return;
  }
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 720 260");
  svg.setAttribute("aria-hidden", "true");
  const width = 620;
  const height = 180;
  const left = 50;
  const top = 28;
  const maxLoad = Math.max(...points.map((point) => point.load), 1);
  const maxReps = Math.max(...points.map((point) => point.reps), 1);
  const x = (index) => left + (points.length === 1 ? width / 2 : (index / (points.length - 1)) * width);
  const y = (value, max) => top + height - (value / max) * height;
  for (let step = 0; step <= 4; step += 1) {
    const line = document.createElementNS(namespace, "line");
    const lineY = top + (height / 4) * step;
    line.setAttribute("x1", String(left));
    line.setAttribute("x2", String(left + width));
    line.setAttribute("y1", String(lineY));
    line.setAttribute("y2", String(lineY));
    line.setAttribute("class", "chart-grid-line");
    svg.appendChild(line);
  }
  const addSeries = (key, max, className) => {
    const polyline = document.createElementNS(namespace, "polyline");
    polyline.setAttribute(
      "points",
      points.map((point, index) => `${x(index)},${y(point[key], max)}`).join(" "),
    );
    polyline.setAttribute("class", className);
    svg.appendChild(polyline);
    points.forEach((point, index) => {
      const circle = document.createElementNS(namespace, "circle");
      circle.setAttribute("cx", String(x(index)));
      circle.setAttribute("cy", String(y(point[key], max)));
      circle.setAttribute("r", "5");
      circle.setAttribute("class", `${className}-point`);
      svg.appendChild(circle);
    });
  };
  addSeries("load", maxLoad, "chart-load-line");
  addSeries("reps", maxReps, "chart-reps-line");
  container.appendChild(svg);
  container.setAttribute(
    "aria-label",
    `${points.length} entrenamientos. Último registro: ${points.at(-1).load} kg y ${points.at(-1).reps} repeticiones.`,
  );
}

function catalogEntryForName(name) {
  const normalized = normalizeExerciseName(name);
  return catalog.find((entry) => (
    normalizeExerciseName(entry.nameEs) === normalized
    || normalizeExerciseName(translatedCatalogName(entry)) === normalized
    || normalizeExerciseName(entry.nameOriginal) === normalized
  )) ?? null;
}

function attachCatalogMetadata(targetState, exerciseId, entry) {
  if (!entry) return;
  const exercise = targetState.training.exercises.find((item) => item.id === exerciseId);
  if (!exercise) return;
  exercise.source = {
    type: "dataset",
    sourceId: entry.sourceId,
    repository: entry.source.repository,
    commit: entry.source.commit,
    license: entry.source.license,
    reviewStatus: entry.reviewStatus,
  };
  exercise.category = entry.category;
  exercise.equipment = entry.equipment;
  // El mapa muscular lee el historial, y el historial tiene que poder leerse
  // sin conexión y sin catálogo. Por eso los músculos se copian al ejercicio
  // en el momento de añadirlo, en lugar de volver a cruzarlos al pintar.
  const muscles = normalizeCatalogMuscles(entry);
  if (muscles.direct.length || muscles.secondary.length) exercise.muscles = muscles;
}

function routineDayValue(routineId, routineDayId) {
  return `${routineId}::${routineDayId}`;
}

function parseRoutineDayValue(value) {
  const [routineId, routineDayId] = String(value).split("::");
  return routineId && routineDayId ? { routineId, routineDayId } : null;
}

function countLabel(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function activeRoutines() {
  return state.training.routines.filter((routine) => routine.status === "active");
}

function suggestedRoutineDay() {
  const todayWeekday = new Date().getDay();
  for (const routine of activeRoutines()) {
    const scheduled = routine.days.find((day) => routineDayWeekdays(day).includes(todayWeekday));
    if (scheduled) return { routine, routineDay: scheduled };
  }
  for (const routine of activeRoutines()) {
    const routineDay = routine.days.find((day) => day.id === routine.suggestedDayId);
    if (routineDay) return { routine, routineDay };
  }
  return null;
}

const weekdayOptions = [
  { value: "1", label: "Lunes" },
  { value: "2", label: "Martes" },
  { value: "3", label: "Miércoles" },
  { value: "4", label: "Jueves" },
  { value: "5", label: "Viernes" },
  { value: "6", label: "Sábado" },
  { value: "0", label: "Domingo" },
];

const weekdayShort = new Map([
  [1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"],
]);

function createWeekdaySelector({ name, selected = [], disabled = [], single = false, occupiedBy = new Map() }) {
  const fragment = document.createDocumentFragment();
  weekdayOptions.forEach(({ value, label }) => {
    const weekday = Number(value);
    const wrapper = createElement("label", "weekday-choice");
    const input = document.createElement("input");
    input.type = single ? "radio" : "checkbox";
    input.name = name;
    input.value = value;
    input.checked = selected.includes(weekday);
    input.disabled = disabled.includes(weekday);
    const visual = createElement("span", "", weekdayShort.get(weekday));
    // El nombre accesible dice por qué está bloqueado. `title` no basta: en un
    // móvil no hay puntero que se pose encima, así que un día deshabilitado se
    // vive como un botón roto.
    const ocupante = occupiedBy.get(weekday)?.routine?.name ?? null;
    visual.title = input.disabled
      ? `${label}: ocupado${ocupante ? ` por ${ocupante}` : ""}`
      : label;
    input.setAttribute(
      "aria-label",
      input.disabled ? `${label}, ocupado${ocupante ? ` por ${ocupante}` : ""}` : label,
    );
    wrapper.classList.toggle("is-occupied", input.disabled);
    wrapper.append(input, visual);
    fragment.appendChild(wrapper);
  });
  return fragment;
}

// Texto visible bajo el selector: qué días están bloqueados y por qué rutina.
function describeOccupiedWeekdays(occupiedBy) {
  const entradas = [...occupiedBy.entries()].sort((a, b) => a[0] - b[0]);
  if (!entradas.length) return "";
  const porRutina = new Map();
  entradas.forEach(([weekday, ocupante]) => {
    const nombre = ocupante?.routine?.name ?? "otra rutina";
    if (!porRutina.has(nombre)) porRutina.set(nombre, []);
    porRutina.get(nombre).push(weekdayName(weekday));
  });
  return [...porRutina.entries()]
    .map(([nombre, dias]) => `${dias.join(", ")} ${dias.length > 1 ? "los ocupa" : "lo ocupa"} ${nombre}`)
    .join(" · ");
}

function selectedWeekdays(containerId) {
  return [...$(containerId).querySelectorAll("input:checked")].map((input) => Number(input.value));
}

function renderCardioActivityPicker() {
  const options = $("cardioActivityOptions");
  options.replaceChildren();
  cardioActivityCatalog.forEach((activity, index) => {
    const label = createElement("label", "cardio-activity-choice");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "cardioActivityType";
    input.value = activity.type;
    input.checked = index === 0;
    const card = createElement("span", "cardio-activity-choice-card");
    const icon = createElement("i", "cardio-activity-glyph");
    icon.appendChild(createIcon(activity.icon));
    card.append(icon, createElement("span", "cardio-activity-choice-copy"));
    card.querySelector(".cardio-activity-choice-copy").append(
      createElement("strong", "", activity.label),
      createElement("small", "", activity.family),
    );
    input.addEventListener("change", () => {
      if (!input.checked) return;
      $("cardioActivityHelp").textContent = activity.help;
      if (!$("routineName").value.trim() || $("routineName").dataset.cardioSuggestion === "true") {
        $("routineName").value = activity.label;
        $("routineName").dataset.cardioSuggestion = "true";
      }
    });
    label.append(input, card);
    options.appendChild(label);
  });

  const select = $("addRoutineCardioType");
  select.replaceChildren(...cardioActivityCatalog.map((activity) => {
    const option = document.createElement("option");
    option.value = activity.type;
    option.textContent = activity.label;
    return option;
  }));
}

function syncNewRoutineCardioVisibility() {
  const isCardio = document.querySelector('input[name="routineDayType"]:checked')?.value === "cardio";
  $("cardioActivityPicker").hidden = !isCardio;
  $("routineModePicker").hidden = isCardio;
  if (isCardio) {
    const selected = document.querySelector('input[name="cardioActivityType"]:checked');
    selected?.dispatchEvent(new Event("change"));
  }
}

function syncAddRoutineCardioVisibility() {
  $("addRoutineCardioTypeLabel").hidden = $("addRoutineDayType").value !== "cardio";
}

function renderNewRoutineWeekdays() {
  const occupiedBy = weekdayAssignments({ includeDemo: false });
  $("newRoutineWeekdays").replaceChildren(createWeekdaySelector({
    name: "new-routine-weekdays",
    disabled: [...occupiedBy.keys()],
    occupiedBy,
  }));
  const ayuda = $("newRoutineWeekdaysHelp");
  const detalle = describeOccupiedWeekdays(occupiedBy);
  ayuda.textContent = detalle
    ? `${detalle}. Elige otro día o libera ese primero.`
    : "Elige uno o varios días para repetir la rutina.";
}

function weekdayName(value) {
  return weekdayOptions.find((option) => option.value === String(value))?.label ?? "Sin asignar";
}

function weekdayAssignments({ includeDemo = true } = {}) {
  return new Map(
    activeRoutines()
      .filter((routine) => includeDemo || !routine.isDemo)
      .flatMap((routine) => routine.days.flatMap(
        (day) => routineDayWeekdays(day).map((weekday) => [weekday, { routine, day }]),
      )),
  );
}

function routineScheduledWeekdayCount(routine) {
  return new Set(routine.days.flatMap((day) => routineDayWeekdays(day))).size;
}

function routineExerciseCount(routine) {
  return routine.days.reduce((total, day) => total + day.exercises.length, 0);
}

function routineActivityCount(routine) {
  return routine.days.reduce((total, day) => total + (routineDayType(day) === "cardio" ? 1 : day.exercises.length), 0);
}

function routineTheme(routine) {
  if (routine.days.some((day) => routineDayType(day) === "cardio")) {
    return { group: "cardio", label: "Cardio", title: "Resistencia" };
  }
  const text = normalizeCatalogSearch([
    routine.name,
    ...routine.days.map((day) => day.name),
    ...routine.days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseName)),
  ].join(" "));
  const matchers = [
    {
      group: "cardio",
      label: "Cardio",
      title: "Resistencia",
      words: ["cardio", "correr", "carrera", "run", "running", "caminar", "andar", "walk"],
    },
    {
      group: "lower",
      label: "Lower",
      title: "Pierna",
      words: ["pierna", "lower", "leg", "sentadilla", "prensa", "femoral", "gemelo", "peso muerto", "hip thrust"],
    },
    {
      group: "push",
      label: "Push",
      title: "Pecho",
      words: ["pecho", "chest", "push", "press banca", "press de banca", "hombro", "triceps", "apertura"],
    },
    {
      group: "pull",
      label: "Pull",
      title: "Espalda",
      words: ["espalda", "back", "pull", "remo", "jalon", "dominada", "biceps"],
    },
    {
      group: "arms",
      label: "Arms",
      title: "Brazos",
      words: ["brazo", "arms", "biceps", "triceps", "curl"],
    },
  ];
  return matchers.find((matcher) => matcher.words.some((word) => text.includes(normalizeCatalogSearch(word)))) ?? {
    group: "full",
    label: "Full",
    title: "Full Body",
  };
}

function routineAccentName(routine) {
  if (Object.hasOwn(accentPalettes, routine.accentColor)) return routine.accentColor;
  if (routine.days.some((day) => routineDayType(day) === "cardio")) return "orange";
  const name = normalizeCatalogSearch(routine.name);
  if (["empuje", "push", "pecho", "chest"].some((word) => name.includes(word))) return "red";
  if (["tiron", "pull", "espalda", "back"].some((word) => name.includes(word))) return "blue";
  if (["pierna", "legs", "lower"].some((word) => name.includes(word))) return "lime";
  if (["cardio", "correr", "carrera", "run", "running", "caminar"].some((word) => name.includes(word))) return "orange";
  if (["brazo", "arms", "biceps", "triceps"].some((word) => name.includes(word))) return "violet";
  if (["full", "cuerpo completo"].some((word) => name.includes(word))) return "orange";
  const fallbackColors = ["orange", "violet", "blue", "lime", "red"];
  const stableText = String(routine.id || routine.name || "rutina");
  const hash = [...stableText].reduce((total, character) => total + character.charCodeAt(0), 0);
  return fallbackColors[hash % fallbackColors.length];
}

function routineVisualClasses(routine) {
  const theme = routineTheme(routine);
  return `routine-theme-${theme.group} routine-accent-${routineAccentName(routine)}`;
}

function applyRoutineVisualClasses(element, routine) {
  [...element.classList]
    .filter((className) => className.startsWith("routine-theme-") || className.startsWith("routine-accent-"))
    .forEach((className) => element.classList.remove(className));
  if (routine) element.classList.add(...routineVisualClasses(routine).split(" "));
}

function routineForSession(session) {
  if (!session || session.source?.type !== "routine_day") return null;
  const current = state.training.routines.find((routine) => routine.id === session.source.routineId);
  if (current) return current;
  return {
    id: session.source.routineId ?? session.id,
    name: session.source.snapshot?.routineName ?? session.source.label,
    accentColor: session.source.snapshot?.routineAccentColor ?? null,
    days: [{
      name: session.source.snapshot?.routineDayName ?? session.source.label,
      exercises: session.exercises ?? [],
    }],
  };
}

function routineEstimatedSets(routine) {
  return routine.days.reduce((total, day) => total + day.exercises.length * 3, 0);
}

function routineEstimatedMinutes(routine) {
  return Math.max(30, routineExerciseCount(routine) * 9);
}

function createRoutineSpotlight(routine) {
  const theme = routineTheme(routine);
  const cardioDay = routine.days.find((day) => routineDayType(day) === "cardio");
  const card = createElement("article", `routine-spotlight ${routineVisualClasses(routine)}`);
  const tag = createElement("span", "routine-focus-tag", theme.label);
  const title = createElement("h3", "", routine.name);
  const stats = createElement("div", "routine-focus-stats");
  const spotlightStats = cardioDay
    ? [
      [cardioActivityDefinition(cardioDay.cardioType).label, "Actividad"],
      ["Manual", "Origen"],
      ["En sesión", "Duración"],
    ]
    : [
      [routineExerciseCount(routine), "Ejercicios"],
      [routineEstimatedSets(routine), "Sets"],
      [`${routineEstimatedMinutes(routine)}m`, "Duración"],
    ];
  spotlightStats.forEach(([value, label]) => {
    const item = createElement("span", "");
    item.append(createElement("strong", "", String(value)), createElement("small", "", label));
    stats.appendChild(item);
  });
  card.append(tag, createMuscleIcon(theme.group), title, stats);
  return card;
}

function renderRoutinePlannerTabs() {
  document.querySelectorAll("[data-routine-planner-view]").forEach((button) => {
    const active = button.dataset.routinePlannerView === routinePlannerView;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-routine-planner-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.routinePlannerPanel !== routinePlannerView;
  });
}

function renderRoutineCalendar() {
  renderRoutinePlannerTabs();
  const monthDate = new Date(plannerMonthDate);
  monthDate.setDate(1);
  $("routineCalendarYear").textContent = String(monthDate.getFullYear());
  $("routineCalendarMonth").textContent = new Intl.DateTimeFormat("es-ES", { month: "long" }).format(monthDate);
  const grid = $("routineCalendarGrid");
  grid.replaceChildren();
  const firstOffset = (monthDate.getDay() + 6) % 7;
  const cursor = new Date(monthDate);
  cursor.setDate(cursor.getDate() - firstOffset);
  for (let index = 0; index < 42; index += 1) {
    const key = localDateKey(cursor);
    const scheduled = scheduledDayForDate(key);
    const status = plannedWorkoutStatus(key, scheduled);
    const routineClasses = scheduled ? routineVisualClasses(scheduled.routine) : "";
    const button = createElement(
      "button",
      `calendar-day calendar-day-${status}${routineClasses ? ` ${routineClasses}` : ""}`,
    );
    button.type = "button";
    button.classList.toggle("muted-month", cursor.getMonth() !== monthDate.getMonth());
    button.classList.toggle("today", key === today);
    button.disabled = !scheduled;
    button.setAttribute("aria-label", scheduled
      ? `${formatShortDate(key)}: ${scheduled.routine.name}`
      : `${formatShortDate(key)}: sin entrenamiento`);
    button.appendChild(createElement("strong", "", String(cursor.getDate())));
    if (scheduled) button.appendChild(createElement("span", `status-dot status-dot-${status}`));
    button.addEventListener("click", () => openPlannedWorkout(key));
    grid.appendChild(button);
    cursor.setDate(cursor.getDate() + 1);
  }

  const monthEndDate = new Date(monthDate);
  monthEndDate.setMonth(monthEndDate.getMonth() + 1, 0);
  const monthEnd = localDateKey(monthEndDate);
  const scheduledDates = [];
  for (const scan = new Date(monthDate); localDateKey(scan) <= monthEnd; scan.setDate(scan.getDate() + 1)) {
    const date = localDateKey(scan);
    const scheduled = scheduledDayForDate(date);
    if (scheduled) scheduledDates.push({ date, scheduled, status: plannedWorkoutStatus(date, scheduled) });
  }
  $("plannedCompletedCount").textContent = String(scheduledDates.filter((item) => item.status === "completed").length);
  $("plannedMissedCount").textContent = String(scheduledDates.filter((item) => item.status === "missed").length);
  $("plannedPendingCount").textContent = String(scheduledDates.filter((item) => item.status === "planned").length);

  const upcomingList = $("upcomingWorkoutList");
  upcomingList.replaceChildren();
  upcomingScheduledWorkouts().forEach(({ date, routine, routineDay, status }) => {
    const card = createElement("button", `upcoming-workout-card ${routineVisualClasses(routine)} upcoming-${status}`);
    card.type = "button";
    card.append(
      createElement("span", `upcoming-accent status-dot-${status}`),
      createElement("span", "upcoming-copy", ""),
      createElement("span", "routine-card-chevron", "›"),
    );
    const copy = card.querySelector(".upcoming-copy");
    copy.append(
      createElement("small", "", formatShortDate(date)),
      createElement("strong", "", routine.name),
    );
    card.addEventListener("click", () => openPlannedWorkout(date));
    upcomingList.appendChild(card);
  });
  if (!upcomingList.children.length) {
    renderEmpty(upcomingList, "Sin próximos entrenos", "Asigna días a una rutina desde Biblioteca.");
  }
}

function openPlannedWorkout(dateKey) {
  const scheduled = scheduledDayForDate(dateKey);
  if (!scheduled) return;
  selectedPlannedWorkout = { date: dateKey, ...scheduled };
  selectedRoutineId = null;
  renderRoutineManager();
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
}

function renderPlannedWorkoutPanel() {
  const panel = $("plannedWorkoutPanel");
  panel.hidden = !selectedPlannedWorkout;
  if (!selectedPlannedWorkout) return;
  const { date, routine, routineDay } = selectedPlannedWorkout;
  const status = plannedWorkoutStatus(date, { routine, routineDay });
  $("plannedWorkoutDate").textContent = formatShortDate(date);
  $("plannedWorkoutTitle").textContent = routine.name;
  $("plannedWorkoutMeta").textContent = routineDayType(routineDay) === "cardio"
    ? `${cardioActivityDefinition(routineDay.cardioType).label} planificado · registro manual`
    : `${countLabel(routineDay.exercises.length, "ejercicio")} planificado · ${routineTheme(routine).label}`;
  const spotlight = createRoutineSpotlight({
    ...routine,
    name: routine.name,
    days: [{ ...routineDay }],
  });
  spotlight.classList.add(`planned-status-${status}`);
  $("plannedWorkoutSpotlight").replaceChildren(spotlight);
  $("plannedWorkoutOpenBtn").onclick = () => {
    selectedRoutineId = routine.id;
    selectedPlannedWorkout = null;
    routinePlannerView = "library";
    renderRoutineManager();
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };
}

function createRoutineExerciseRow(routine, routineDay, routineExercise, index) {
  const row = createElement("li", "routine-exercise-row");
  row.appendChild(createElement("span", "routine-order", String(routineExercise.order)));
  const summary = createElement("div", "routine-exercise-summary");
  summary.appendChild(createElement("strong", "", routineExercise.exerciseName));
  if (routine.mode === "guided") {
    summary.appendChild(createElement("small", "muted", `${routineExercise.plannedSets} series · ${routineExercise.repMin}–${routineExercise.repMax} reps · ${routineExercise.targetLoadKg === null ? "Peso por definir" : `${routineExercise.targetLoadKg} kg`}`));
    const editor = createElement("details", "guided-plan-editor");
    editor.appendChild(createElement("summary", "", "Editar plan"));
    const editForm = createElement("form");
    const planFields = createGuidedPlanFields(routineExercise);
    const save = createElement("button", "button button-secondary", "Guardar plan");
    save.type = "submit";
    editForm.append(planFields.element, save);
    editForm.addEventListener("submit", event => {
      event.preventDefault();
      commit(next => updateRoutineExercisePlan(next, routine.id, routineDay.id, routineExercise.id, planFields.value()), "Plan actualizado. Tu historial no cambia.");
    });
    editor.append(editForm);
    summary.append(editor);
  }
  row.appendChild(summary);
  const actions = createElement("div", "order-actions");
  const moveUp = createButton("↑", "button-secondary", () => {
    commit(
      (next) => moveRoutineExercise(
        next,
        routine.id,
        routineDay.id,
        routineExercise.id,
        "up",
      ),
      "Orden del ejercicio actualizado.",
    );
  });
  moveUp.title = "Subir ejercicio";
  moveUp.setAttribute("aria-label", `Subir ${routineExercise.exerciseName}`);
  moveUp.disabled = index === 0;

  const moveDown = createButton("↓", "button-secondary", () => {
    commit(
      (next) => moveRoutineExercise(
        next,
        routine.id,
        routineDay.id,
        routineExercise.id,
        "down",
      ),
      "Orden del ejercicio actualizado.",
    );
  });
  moveDown.title = "Bajar ejercicio";
  moveDown.setAttribute("aria-label", `Bajar ${routineExercise.exerciseName}`);
  moveDown.disabled = index === routineDay.exercises.length - 1;

  const remove = createButton("Quitar", "button-danger", async () => {
    if (!(await confirmDialog(
      `¿Quitar “${routineExercise.exerciseName}” de ${routineDay.name}? El historial no cambiará.`,
      { title: "Quitar ejercicio", confirmLabel: "Quitar", danger: true },
    ))) return;
    commit(
      (next) => removeExerciseFromRoutineDay(
        next,
        routine.id,
        routineDay.id,
        routineExercise.id,
      ),
      "Ejercicio quitado de la rutina. El historial permanece intacto.",
    );
  });
  actions.append(moveUp, moveDown, remove);
  row.appendChild(actions);
  return row;
}

function createRoutineDayWeekdayEditor(routine, routineDay) {
  const wrapper = createElement("div", "routine-day-weekdays");
  wrapper.appendChild(createElement("small", "", "Días de repetición · pulsa para activar o quitar"));
  const choices = createElement("div", "routine-day-weekday-buttons");
  const assignments = weekdayAssignments();
  const selectedWeekdays = routineDayWeekdays(routineDay);
  weekdayOptions.forEach(({ value, label }) => {
    const weekday = Number(value);
    const assignment = assignments.get(weekday);
    const selected = selectedWeekdays.includes(weekday);
    const occupiedByOther = Boolean(assignment)
      && !(assignment.routine.id === routine.id && assignment.day.id === routineDay.id);
    const button = createElement("button", "routine-weekday-toggle", weekdayShort.get(weekday));
    button.type = "button";
    button.title = occupiedByOther ? `${label}: ocupado por ${assignment.routine.name}` : label;
    button.disabled = occupiedByOther;
    button.setAttribute("aria-pressed", String(selected));
    button.addEventListener("click", () => commit(
      (next) => {
        const current = routineDayWeekdays(
          next.training.routines
            .find((item) => item.id === routine.id)
            ?.days.find((day) => day.id === routineDay.id),
        );
        const updated = selected
          ? current.filter((item) => item !== weekday)
          : [...current, weekday];
        setRoutineDayWeekdays(next, routine.id, routineDay.id, updated);
      },
      selected ? `${label} eliminado de esta rutina.` : `${label} asignado a esta rutina.`,
    ));
    choices.appendChild(button);
  });
  wrapper.appendChild(choices);
  return wrapper;
}

function createRoutineDayCard(routine, routineDay, index) {
  const card = createElement("article", "routine-day");
  const isCardioDay = routineDayType(routineDay) === "cardio";
  const cardioDefinition = isCardioDay ? cardioActivityDefinition(routineDay.cardioType) : null;
  const header = createElement("div", "routine-day-header");
  const title = createElement("div", "routine-day-title");
  const dayIcon = createElement("span", "routine-day-icon", isCardioDay ? "" : "◆");
  if (isCardioDay) dayIcon.appendChild(createIcon(cardioDefinition.icon));
  title.append(
    dayIcon,
    createElement("h4", "", routineDay.name),
    createElement("span", "weekday-badge", isCardioDay ? cardioDefinition.label : "Fuerza"),
    createElement(
      "span",
      "weekday-badge",
      !routineDayWeekdays(routineDay).length
        ? "Sin asignar"
        : routineDayWeekdays(routineDay).map((weekday) => weekdayShort.get(weekday)).join(" · "),
    ),
  );
  const actions = createElement("div", "order-actions");
  const start = createButton("Empezar", "button-accent", () => {
    trainingView = "session";
    const started = commit(
      (next) => startSessionFromRoutineDay(next, routine.id, routineDay.id),
      `${routineDay.name} iniciado. El plan se ha copiado a la sesión de hoy.`,
    );
    if (!started) trainingView = "routines";
  });
  start.disabled = (!isCardioDay && !routineDay.exercises.length) || Boolean(getActiveSession(state));
  if (getActiveSession(state)) start.title = "Finaliza el entrenamiento en curso antes de empezar otro.";
  actions.append(start);
  header.append(title, actions);

  const list = createElement("ol", "routine-exercises");
  if (isCardioDay) {
    const item = createElement("li", "routine-cardio-summary");
    item.append(
      createElement("strong", "", cardioDefinition.label),
      createElement("small", "muted", cardioDefinition.help),
    );
    list.appendChild(item);
  } else {
    routineDay.exercises
    .slice()
    .sort((a, b) => a.order - b.order)
    .forEach((exercise, exerciseIndex) => {
      list.appendChild(createRoutineExerciseRow(
        routine,
        routineDay,
        exercise,
        exerciseIndex,
      ));
    });
  }
  if (!list.children.length) {
    const empty = createElement("li", "empty-state");
    empty.textContent = "Sin ejercicios. Añade uno para poder iniciar este día.";
    list.appendChild(empty);
  }

  const exerciseForm = createElement("form", "routine-exercise-form");
  const exerciseInput = document.createElement("input");
  exerciseInput.type = "text";
  exerciseInput.minLength = 2;
  exerciseInput.maxLength = 80;
  exerciseInput.required = true;
  exerciseInput.setAttribute("list", "routineExerciseOptions");
  exerciseInput.placeholder = "Buscar o crear ejercicio";
  exerciseInput.setAttribute("aria-label", `Ejercicio para ${routineDay.name}`);
  exerciseInput.addEventListener("input", () => renderRoutineExerciseOptions(exerciseInput.value));
  const addExerciseButton = createElement(
    "button",
    "button button-secondary",
    "Añadir ejercicio",
  );
  addExerciseButton.type = "submit";
  exerciseForm.append(exerciseInput, addExerciseButton);
  const planFields = routine.mode === "guided" ? createGuidedPlanFields() : null;
  if (planFields) exerciseForm.insertBefore(planFields.element, addExerciseButton);
  exerciseForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const entry = catalogEntryForName(exerciseInput.value);
    const saved = commit((next) => {
      const routineExercise = addExerciseToRoutineDay(
        next,
        routine.id,
        routineDay.id,
        entry ? translatedCatalogName(entry) : exerciseInput.value,
        {
          exerciseId: entry?.id,
          ...(planFields ? planFields.value() : {}),
        },
      );
      attachCatalogMetadata(next, routineExercise.exerciseId, entry);
    }, `${entry ? translatedCatalogName(entry) : exerciseInput.value.trim()} añadido a ${routineDay.name}.`);
    if (saved) exerciseForm.reset();
  });

  card.append(header, createRoutineDayWeekdayEditor(routine, routineDay), list);
  if (!isCardioDay) card.appendChild(exerciseForm);
  return card;
}

function attachRoutineSwipe(row, foreground) {
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let dragging = false;
  let pointerId = null;
  let suppressClickUntil = 0;
  const deleteWidth = 118;

  const close = () => {
    row.classList.remove("routine-swipe-open", "routine-swiping");
    foreground.style.transform = "";
  };
  const open = () => {
    row.classList.add("routine-swipe-open");
    row.classList.remove("routine-swiping");
    foreground.style.transform = `translateX(-${deleteWidth}px)`;
  };
  const finish = () => {
    if (!dragging) return;
    dragging = false;
    if (pointerId !== null) foreground.releasePointerCapture?.(pointerId);
    pointerId = null;
    if (Math.abs(currentX) > 8) suppressClickUntil = Date.now() + 280;
    if (currentX < -62) open();
    else close();
  };

  foreground.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (row.classList.contains("routine-swipe-open")) {
      close();
      suppressClickUntil = Date.now() + 180;
      return;
    }
    startX = event.clientX;
    startY = event.clientY;
    currentX = 0;
    dragging = true;
    pointerId = event.pointerId;
    foreground.setPointerCapture?.(event.pointerId);
  });
  foreground.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 12) {
      dragging = false;
      pointerId = null;
      close();
      return;
    }
    currentX = Math.max(-deleteWidth, Math.min(0, deltaX));
    row.classList.toggle("routine-swiping", currentX < -8);
    foreground.style.transform = `translateX(${currentX}px)`;
  });
  foreground.addEventListener("pointerup", finish);
  foreground.addEventListener("pointercancel", () => {
    dragging = false;
    pointerId = null;
    close();
  });
  foreground.addEventListener("click", (event) => {
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

function renderRoutineManager() {
  const list = $("routineList");
  list.replaceChildren();
  const routines = activeRoutines();
  $("routineCount").textContent = countLabel(routines.length, "rutina");
  renderRoutineCalendar();
  routines.forEach((routine, routineIndex) => {
    const theme = routineTheme(routine);
    const swipeRow = createElement("article", "routine-swipe-row");
    const remove = createElement("button", "routine-swipe-delete", "Eliminar");
    remove.type = "button";
    remove.setAttribute("aria-label", `Eliminar rutina ${routine.name}`);
    remove.addEventListener("click", async () => {
      if (!(await confirmDialog(
        `¿Eliminar “${routine.name}”? Se borrará la rutina. Los entrenamientos que ya hiciste con ella se conservan en tu historial y diario.`,
        { title: "Eliminar rutina", confirmLabel: "Eliminar", danger: true },
      ))) return;
      commit(
        (next) => deleteRoutine(next, routine.id),
        `Rutina ${routine.name} eliminada. Tu historial se conserva.`,
      );
    });
    const card = createElement("button", `routine-overview-card surface ${routineVisualClasses(routine)}`);
    card.type = "button";
    card.classList.toggle("routine-card-demo", Boolean(routine.isDemo));
    const icon = createElement("span", `routine-icon routine-icon-tone-${(routineIndex % 3) + 1}`);
    icon.appendChild(createMuscleIcon(theme.group));
    const text = createElement("span", "routine-overview-copy");
    const tags = createElement("span", "routine-tag-row");
    tags.append(
      createElement("span", "routine-focus-tag", theme.label),
      createElement(
        "span",
        `routine-mode-tag routine-mode-${routine.mode ?? "log"}`,
        routine.mode === "guided" ? "Planificada" : "Registro",
      ),
    );
    text.appendChild(tags);
    text.append(
      createElement("strong", "", routine.name),
      createElement(
        "small",
        "",
        `${countLabel(routineScheduledWeekdayCount(routine), "día")} · ${countLabel(routineActivityCount(routine), "actividad", "actividades")}`,
      ),
    );
    const weekdays = createElement("span", "routine-weekday-pills");
    [...new Set(routine.days.flatMap((day) => routineDayWeekdays(day)))]
      .sort((left, right) => ((left + 6) % 7) - ((right + 6) % 7))
      .forEach((weekday) => weekdays.appendChild(createElement("span", "", weekdayShort.get(weekday))));
    text.appendChild(weekdays);
    card.append(icon, text, createElement("span", "routine-card-chevron", "›"));
    card.addEventListener("click", () => {
      selectedRoutineId = routine.id;
      renderRoutineManager();
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
    });
    swipeRow.append(remove, card);
    attachRoutineSwipe(swipeRow, card);
    list.appendChild(swipeRow);
  });

  if (!routines.length) {
    renderEmpty(
      list,
      "Aún no hay rutinas",
      "Crea una rutina pequeña y añade sus días en orden.",
    );
  }
  renderNewRoutineWeekdays();

  const selectedRoutine = routines.find((routine) => routine.id === selectedRoutineId);
  $("routineOverview").hidden = Boolean(selectedRoutine || selectedPlannedWorkout);
  $("routineDetailPanel").hidden = !selectedRoutine;
  renderPlannedWorkoutPanel();
  if (!selectedRoutine) return;
  $("plannedWorkoutPanel").hidden = true;
  $("routineDetailTitle").textContent = selectedRoutine.name;
  $("routineDetailMeta").textContent = `${countLabel(routineScheduledWeekdayCount(selectedRoutine), "día")} · ${countLabel(routineActivityCount(selectedRoutine), "actividad", "actividades")}`;
  $("routineSpotlight").replaceChildren(createRoutineSpotlight(selectedRoutine));
  renderRoutineModeEditor(selectedRoutine);
  document.querySelectorAll('input[name="selectedRoutineAccentColor"]').forEach((input) => {
    input.checked = input.value === (selectedRoutine.accentColor ?? "auto");
  });
  const detailDays = $("routineDetailDays");
  detailDays.replaceChildren();
  selectedRoutine.days
    .slice()
    .sort((left, right) => left.order - right.order)
    .forEach((routineDay, index) => detailDays.appendChild(createRoutineDayCard(selectedRoutine, routineDay, index)));
  if (!detailDays.children.length) renderEmpty(detailDays, "Añade el primer día", "Selecciona abajo uno de los días disponibles.");
  const occupiedBy = weekdayAssignments({ includeDemo: Boolean(selectedRoutine.isDemo) });
  $("addRoutineDayWeekdays").replaceChildren(createWeekdaySelector({
    name: "add-routine-day-weekday",
    disabled: [...occupiedBy.keys()],
    single: true,
    occupiedBy,
  }));
  const ayudaDias = describeOccupiedWeekdays(occupiedBy);
  $("addRoutineDayWeekdaysHelp").textContent = ayudaDias
    ? `${ayudaDias}. Elige otro día o libera ese primero.`
    : "";
}

function renderRoutineExerciseOptions(query = "") {
  const options = $("routineExerciseOptions");
  const normalizedQuery = normalizeCatalogSearch(query);
  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const usedExerciseIds = new Set(state.training.exercises.map((exercise) => exercise.id));
  const names = new Set(state.training.exercises.map((exercise) => exercise.name));
  if (normalizedQuery.length >= 2) {
    catalog
      .filter((entry) => queryTokens.every((token) => catalogSearchText(entry).includes(token)))
      .sort((left, right) => (
        catalogSearchScore(right, normalizedQuery, usedExerciseIds)
        - catalogSearchScore(left, normalizedQuery, usedExerciseIds)
        || translatedCatalogName(left).localeCompare(translatedCatalogName(right), "es")
      ))
      .slice(0, 20)
      .forEach((entry) => names.add(translatedCatalogName(entry)));
  }
  options.replaceChildren();
  [...names].forEach((name) => {
    options.appendChild(new Option(name, name));
  });
}

function sessionSetCount(session) {
  if ((session?.sessionType ?? "strength") === "cardio") return session.cardio?.completedAt ? 1 : 0;
  return session.exercises.reduce((total, exercise) => total + exercise.sets.filter((item) => item.status === "completed").length, 0);
}

function formatSet(workoutSet) {
  if (workoutSet.status === "skipped") return "Serie anulada · no realizada";
  const parts = [`${workoutSet.reps} rep${workoutSet.reps === 1 ? "" : "s"}`];
  if (workoutSet.loadKg !== null) parts.push(`${workoutSet.loadKg} kg`);
  if (workoutSet.rir !== null && workoutSet.rir !== undefined) {
    parts.push(`RIR ${workoutSet.rir}`);
  } else if (workoutSet.rpe !== null && workoutSet.rpe !== undefined) {
    parts.push(`RPE ${workoutSet.rpe}`);
  }
  const type = workoutSet.setType ?? (workoutSet.isWarmup ? "warmup" : "effective");
  if (type === "warmup") parts.push("calentamiento");
  if (type === "approach") parts.push("aproximación");
  if (type === "effective") parts.push("efectiva");
  return parts.join(" · ");
}

function setTypeText(workoutSetOrType) {
  const type = typeof workoutSetOrType === "string"
    ? workoutSetOrType
    : workoutSetOrType?.setType ?? (workoutSetOrType?.isWarmup ? "warmup" : "effective");
  if (type === "warmup") return "Calent.";
  if (type === "approach") return "Aprox.";
  return "Efectiva";
}

function setTypeClass(workoutSetOrType) {
  const type = typeof workoutSetOrType === "string"
    ? workoutSetOrType
    : workoutSetOrType?.setType ?? (workoutSetOrType?.isWarmup ? "warmup" : "effective");
  return `set-type-${type}`;
}

function exerciseSource(exerciseId) {
  return state.training.exercises.find((exercise) => exercise.id === exerciseId)?.source ?? null;
}

function makeSetField(labelText, name, options = {}) {
  const label = createElement("label", options.full ? "full" : "");
  label.appendChild(document.createTextNode(labelText));
  const input = document.createElement(options.multiline ? "textarea" : "input");
  input.name = name;
  if (!options.multiline) input.type = options.type ?? "number";
  if (options.inputMode) input.inputMode = options.inputMode;
  if (options.min !== undefined) input.min = String(options.min);
  if (options.max !== undefined) input.max = String(options.max);
  if (options.step !== undefined) input.step = String(options.step);
  if (options.maxLength !== undefined) input.maxLength = options.maxLength;
  if (options.placeholder) input.placeholder = options.placeholder;
  label.appendChild(input);
  return { label, input };
}

function createGuidedPlanFields(plan = {}) {
  const element = createElement("div", "guided-plan-fields");
  const fields = {};
  [["plannedSets", "Series", 1, 20, 1], ["repMin", "Reps mínimas", 1, 1000, 1],
    ["repMax", "Reps máximas", 1, 1000, 1], ["targetLoadKg", "Peso previsto · kg (opcional)", 0, 2000, 0.5]]
    .forEach(([name, label, min, max, step]) => {
      const field = makeSetField(label, name, { min, max, step, inputMode: step === 1 ? "numeric" : "decimal" });
      field.input.required = name !== "targetLoadKg";
      field.input.value = plan[name] ?? "";
      fields[name] = field.input;
      element.append(field.label);
    });
  return { element, value: () => ({ ...Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value])), note: plan.note ?? "" }) };
}

const routineModeCopy = {
  log: {
    name: "Registro",
    help: "Los pones tú: durante el entrenamiento anotarás peso, repeticiones y RIR.",
  },
  guided: {
    name: "Planificada",
    help: "Los prepara la rutina: define ahora las series, el rango de repeticiones y el peso de referencia.",
  },
};

function selectedNewRoutineMode() {
  return document.querySelector('input[name="routineMode"]:checked')?.value === "guided" ? "guided" : "log";
}

function renderNewRoutineDraftExercises() {
  const list = $("newRoutineExerciseList");
  list.replaceChildren();
  newRoutineDraftExercises.forEach((draft, index) => {
    const item = createElement("li", "new-routine-exercise-item");
    const copy = createElement("span", "new-routine-exercise-copy");
    const detail = draft.plan
      ? `${draft.plan.plannedSets} series · ${draft.plan.repMin}–${draft.plan.repMax} reps${draft.plan.targetLoadKg ? ` · ${draft.plan.targetLoadKg} kg` : ""}`
      : "Valores durante el entrenamiento";
    copy.append(createElement("strong", "", `${index + 1}. ${draft.exerciseName}`), createElement("small", "", detail));
    const remove = createButton("Quitar", "button button-quiet", () => {
      newRoutineDraftExercises.splice(index, 1);
      renderNewRoutineDraftExercises();
    });
    item.append(copy, remove);
    list.append(item);
  });
  if (!newRoutineDraftExercises.length) {
    renderEmpty(list, "La rutina todavía está vacía", "Añade al menos un ejercicio para poder guardarla.");
  }
}

function resetNewRoutinePlanFields() {
  const container = $("newRoutineExercisePlanFields");
  container.replaceChildren();
  newRoutinePlanFields = routineCreationMode === "guided" ? createGuidedPlanFields() : null;
  if (newRoutinePlanFields) container.append(newRoutinePlanFields.element);
}

function renderRoutineCreationStep() {
  const isBasics = routineCreationStep === "basics";
  document.querySelectorAll(".routine-setup-basics").forEach((element) => {
    element.hidden = !isBasics;
    element.querySelectorAll("input, select, textarea").forEach((input) => { input.disabled = !isBasics; });
  });
  $("routineExercisesStep").hidden = isBasics;
  $("routineExercisesStep").querySelectorAll("input, select, textarea, button").forEach((control) => {
    control.disabled = isBasics;
  });
  $("saveNewRoutineBtn").textContent = isBasics ? "Continuar: añadir ejercicios" : "Guardar rutina";
  $("saveNewRoutineBtn").formNoValidate = !isBasics;
  if (isBasics) {
    syncNewRoutineCardioVisibility();
    return;
  }
  const copy = routineModeCopy[routineCreationMode];
  $("newRoutineModeEyebrow").textContent = `Rutina ${copy.name}`;
  $("newRoutineExerciseHelp").textContent = copy.help;
  resetNewRoutinePlanFields();
  renderNewRoutineDraftExercises();
  $("newRoutineExerciseName").focus({ preventScroll: true });
}

function resetRoutineCreationWizard() {
  routineCreationStep = "basics";
  routineCreationMode = "log";
  newRoutineDraftExercises = [];
  newRoutinePlanFields = null;
  $("newRoutineExercisePlanFields").replaceChildren();
  renderRoutineCreationStep();
}

function renderRoutineModeEditor(routine) {
  const container = $("routineModeEditor");
  container.replaceChildren();
  if (routine.mode === "guided") {
    container.append(createElement("p", "muted", "Rutina Planificada · el plan no cuenta hasta marcar cada serie."));
    return;
  }
  if (routine.days.some(day => routineDayType(day) === "cardio")) return;
  const details = createElement("details", "guided-plan-editor");
  details.append(createElement("summary", "", "Convertir en rutina Planificada"));
  const form = createElement("form");
  form.append(createElement("p", "muted", "Prepara los números de cada ejercicio. Se conserva el historial y no se podrá volver a Registro."));
  const plans = routine.days.flatMap(day => day.exercises.map(exercise => {
    const fields = createGuidedPlanFields(exercise);
    form.append(createElement("strong", "", `${day.name} · ${exercise.exerciseName}`), fields.element);
    return { day, exercise, fields };
  }));
  const save = createElement("button", "button button-secondary", "Guardar como Planificada");
  save.type = "submit";
  form.append(save);
  form.addEventListener("submit", event => {
    event.preventDefault();
    commit(next => {
      plans.forEach(({ day, exercise, fields }) => updateRoutineExercisePlan(next, routine.id, day.id, exercise.id, fields.value()));
      next.training.routines.find(item => item.id === routine.id).mode = "guided";
    }, "Rutina convertida a Planificada. El historial no cambia.");
  });
  details.append(form);
  container.append(details);
}

function formatHintValue(value) {
  return value === null || value === undefined || value === "" ? "" : String(value);
}

function setInputHints(reference, order) {
  const referenceSets = reference?.sets?.slice().sort((a, b) => a.order - b.order) ?? [];
  const fallback = referenceSets.at(-1);
  const matched = referenceSets[Math.max(0, order - 1)] ?? fallback;
  return {
    load: formatHintValue(matched?.loadKg),
    reps: formatHintValue(matched?.reps),
    rir: formatHintValue(matched?.rir),
  };
}

function renderSetForm(session, sessionExercise, reference, planOrder = null) {
  const form = createElement("form", "set-form compact-set-form");
  if (planOrder !== null) {
    form.classList.add("planned-set-form");
    form.dataset.planOrder = String(planOrder);
  }
  const order = planOrder ?? sessionExercise.sets.length + 1;
  form.setAttribute("aria-label", `Registrar serie ${order}`);
  form.noValidate = true;
  const hints = setInputHints(reference, order);
  const values = {
    loadKg: planOrder !== null ? sessionExercise.targetLoadKg ?? "" : "",
    reps: planOrder !== null ? sessionExercise.repMin : "",
    rir: "",
  };
  const hidden = Object.fromEntries(["loadKg", "reps", "rir"].map((name) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = values[name];
    return [name, input];
  }));
  const setNumber = createElement("span", "set-number set-form-number", String(order));
  const error = createElement("p", "set-form-error");
  error.hidden = true;

  const createNumericCell = (name, label, options) => {
    const button = createElement("button", `compact-set-cell compact-set-${name}`);
    button.type = "button";
    const paint = () => {
      const current = hidden[name].value;
      const fallback = planOrder === null ? hints[options.hintKey] : "";
      button.textContent = current === "" ? (fallback || "—") : current;
      button.classList.toggle("is-hint", current === "" && Boolean(fallback));
      button.setAttribute("aria-label", `${label}: ${current || fallback || "sin valor"}. Toca para editar.`);
    };
    button.addEventListener("click", async () => {
      const result = await openNumericWheel({
        label,
        value: hidden[name].value === "" ? (hints[options.hintKey] || null) : hidden[name].value,
        min: options.min,
        max: options.max,
        step: options.step,
        nullable: options.nullable,
      });
      if (result === undefined) return;
      hidden[name].value = result ?? "";
      paint();
    });
    paint();
    return button;
  };
  const load = createNumericCell("loadKg", "Peso en kilos", {
    min: 0, max: 2000, step: 0.25, nullable: true, hintKey: "load",
  });
  const reps = createNumericCell("reps", "Repeticiones", {
    min: 1, max: 1000, step: 1, nullable: false, hintKey: "reps",
  });
  const rir = createNumericCell("rir", "RIR", {
    min: 0, max: 5, step: 1, nullable: true, hintKey: "rir",
  });
  const submit = createElement("button", "set-check-button", "✓");
  submit.type = "button";
  submit.setAttribute("aria-label", `Completar serie ${order}`);
  submit.addEventListener("click", async () => {
    if (!hidden.reps.value) {
      error.textContent = "Indica las repeticiones antes de completar la serie.";
      error.hidden = false;
      showNotice(error.textContent, { error: true });
      return;
    }
    const type = await openSetTypePicker(submit, form.dataset.setType ?? "effective");
    if (!type) return;
    form.dataset.setType = type;
    form.requestSubmit();
  });
  form.append(setNumber, load, reps, rir, submit, hidden.loadKg, hidden.reps, hidden.rir, error);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    error.hidden = true;
    const submissionKey = `${session.id}:${sessionExercise.id}:${order}`;
    const input = {
      reps: hidden.reps.value,
      loadKg: hidden.loadKg.value,
      rir: hidden.rir.value,
      setType: form.dataset.setType ?? "effective",
      note: "",
      ...(planOrder !== null ? { planOrder } : {}),
    };
    const restSeconds = timerFor(sessionExercise.id).duration;
    let logro = null;
    const saved = runOnce(submit, () => commit((next) => {
      const workoutSet = addSetToExercise(next, session.id, sessionExercise.id, input);
      logro = recordSummary(next, sessionExercise.exerciseId, workoutSet.id);
      freshSet = { id: workoutSet.id, record: Boolean(logro) };
    }, null), submissionKey);
    if (!saved) return;
    showNotice([
      "Serie guardada.",
      logro,
      autoRestTimerEnabled() ? `Descanso de ${formatTimer(restSeconds)} en marcha.` : null,
    ].filter(Boolean).join(" "));
    if (autoRestTimerEnabled()) startRestAfterSet(sessionExercise.id);
  });
  return form;
}

// El plan de hoy frente a lo que de verdad ha pasado, campo a campo. Solo
// entra lo que se ha movido: preguntar por las repeticiones cuando solo cambió
// el peso convierte una decisión en un formulario.
function planUpdateRows(plan, proposal) {
  const kg = (valor) => (valor === null || valor === undefined
    ? "sin peso de referencia"
    : `${Number(valor).toLocaleString("es-ES", { maximumFractionDigits: 2 })} kg`);
  const rango = (min, max) => (min === max ? `${min} reps` : `${min}-${max} reps`);
  const filas = [];
  if ("targetLoadKg" in proposal) {
    filas.push({ etiqueta: "Peso", antes: kg(plan.targetLoadKg), hoy: kg(proposal.targetLoadKg) });
  }
  if ("repMin" in proposal || "repMax" in proposal) {
    filas.push({
      etiqueta: "Repeticiones",
      antes: rango(plan.repMin, plan.repMax),
      hoy: rango(proposal.repMin ?? plan.repMin, proposal.repMax ?? plan.repMax),
    });
  }
  return filas;
}

function openPlanUpdateSheet(exercise, plan, proposal) {
  return new Promise((resolve) => {
    const overlay = createElement("div", "workout-sheet-overlay");
    const sheet = createElement("section", "workout-sheet plan-update-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", `planUpdateTitle-${exercise.id}`);

    const title = createElement("h3", "", `${exercise.exerciseName}: hoy no ha salido como el plan`);
    title.id = `planUpdateTitle-${exercise.id}`;

    // La comparación concreta es el mensaje. Sin ella la hoja solo decía que
    // algo "se aleja del plan", sin decir de qué a qué, y no se entendía para
    // qué aparecía.
    const filas = planUpdateRows(plan, proposal);
    const tabla = createElement("dl", "plan-update-diff");
    filas.forEach(({ etiqueta, antes, hoy }) => {
      const fila = createElement("div", "plan-update-diff-row");
      fila.append(
        createElement("dt", "", etiqueta),
        createElement("dd", "plan-update-before", `Plan: ${antes}`),
        createElement("dd", "plan-update-after", `Hoy: ${hoy}`),
      );
      tabla.appendChild(fila);
    });

    const explanation = createElement("p", "muted", [
      `Lo de hoy ya está guardado: ${countLabel(proposal.observedSetCount, "serie efectiva")}.`,
      "Esto solo decide con qué números empezarás la próxima vez. Decides tú;",
      "la app no cambia el plan sola.",
    ].join(" "));

    const form = createElement("form", "plan-update-form");
    const campos = [];
    if ("targetLoadKg" in proposal) {
      const load = makeSetField("Peso del plan · kg", "targetLoadKg", {
        min: 0, max: 2000, step: 0.25, inputMode: "decimal",
      });
      load.input.value = proposal.targetLoadKg ?? "";
      campos.push(["targetLoadKg", load]);
    }
    if ("repMin" in proposal || "repMax" in proposal) {
      const repMin = makeSetField("Reps mínimas del plan", "repMin", { min: 1, max: 1000, step: 1, inputMode: "numeric" });
      const repMax = makeSetField("Reps máximas del plan", "repMax", { min: 1, max: 1000, step: 1, inputMode: "numeric" });
      repMin.input.value = proposal.repMin ?? plan.repMin;
      repMax.input.value = proposal.repMax ?? plan.repMax;
      campos.push(["repMin", repMin], ["repMax", repMax]);
    }
    const campo = Object.fromEntries(campos);

    // Los campos van plegados: el camino normal son dos botones que dicen en
    // qué número se queda el plan. Ajustar a mano es para el caso raro.
    const ajuste = createElement("details", "plan-update-adjust");
    ajuste.append(createElement("summary", "", "Prefiero otro número"));
    campos.forEach(([, field]) => ajuste.append(field.label));

    const actions = createElement("div", "workout-sheet-actions");
    const resumenPlan = filas.map((fila) => fila.antes).join(" · ");
    const resumenHoy = filas.map((fila) => fila.hoy).join(" · ");
    const today = createButton(`Dejar el plan en ${resumenPlan}`, "button-secondary", () => close(null));
    const save = createElement("button", "button button-primary", `Cambiar el plan a ${resumenHoy}`);
    save.type = "submit";
    actions.append(today, save);
    form.append(ajuste, actions);
    sheet.append(title, tabla, explanation, form);
    overlay.appendChild(sheet);

    let settled = false;
    let releaseFocus = () => {};
    const close = (result) => {
      if (settled) return;
      settled = true;
      overlay.remove();
      document.body.classList.remove("overlay-open");
      releaseFocus();
      resolve(result);
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const resultado = {};
      if (campo.targetLoadKg) {
        resultado.targetLoadKg = campo.targetLoadKg.input.value === "" ? null : Number(campo.targetLoadKg.input.value);
      }
      if (campo.repMin) {
        const min = Number(campo.repMin.input.value);
        const max = Number(campo.repMax.input.value);
        if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 1000 || min > max) {
          showNotice("Revisa el rango: el mínimo no puede superar al máximo.", { error: true });
          return;
        }
        Object.assign(resultado, { repMin: min, repMax: max });
      }
      close(resultado);
    });
    // A propósito no se cierra tocando fuera. Antes sí, y valía como "no":
    // un toque despistado contestaba por ti y la pregunta no volvía a salir
    // para esa misma desviación. Es una decisión, no un desplegable.
    document.body.appendChild(overlay);
    document.body.classList.add("overlay-open");
    // El foco va al botón, no a un campo: enfocar un número abre el teclado del
    // móvil encima de la propia pregunta.
    releaseFocus = trapModalFocus(overlay, { initialFocus: today, onEscape: () => close(null) });
  });
}

async function offerGuidedPlanUpdate(session, exercise) {
  if (exercise.isSubstitution || exercise.substitutedFrom) return;
  const deviation = guidedExerciseDeviation(exercise);
  if (!deviation) return;
  const { observedSetCount, ...changes } = deviation;
  const current = state.training.routines.find(item => item.id === session.source.routineId);
  const day = current?.days.find(item => item.id === session.source.routineDayId);
  const plan = day?.exercises.find(item => item.id === exercise.routineExerciseId);
  if (!plan) return; // Una rutina eliminada no impide guardar lo realizado.
  // Tras aceptar una referencia no volver a preguntar por el mismo valor.
  Object.keys(changes).forEach(key => { if (plan[key] === changes[key]) delete changes[key]; });
  if (!Object.keys(changes).length) return;
  const signature = JSON.stringify(changes);
  if (promptedDeviationSignatures.get(exercise.id) === signature) return;
  promptedDeviationSignatures.set(exercise.id, signature);
  const accepted = await openPlanUpdateSheet(exercise, plan, { ...changes, observedSetCount });
  if (!accepted) return;
  commit(next => {
    const livePlan = next.training.routines.find(item => item.id === current.id)?.days
      .find(item => item.id === day.id)?.exercises.find(item => item.id === plan.id);
    if (!livePlan) throw new Error("El plan ya no existe. La serie realizada sigue guardada.");
    updateRoutineExercisePlan(next, current.id, day.id, plan.id, { ...livePlan, ...accepted });
  }, "Plan actualizado para próximas sesiones. La sesión actual conserva su plan original.");
}

function attachSetSwipe(row, foreground, { onRight = null, onLeft = null }) {
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let dragging = false;
  let pointerId = null;
  const reset = () => {
    // Quitar is-dragging ANTES de devolver el transform: así la transición ya
    // está activa cuando cambia el valor y la vuelta se anima. Al revés la fila
    // volvería de golpe. Mismo orden que close() en el swipe de rutinas.
    row.classList.remove("swiping-left", "swiping-right", "is-dragging");
    foreground.style.transform = "";
  };
  const finish = () => {
    if (!dragging) return;
    dragging = false;
    if (pointerId !== null) foreground.releasePointerCapture?.(pointerId);
    pointerId = null;
    if (currentX > 86 && onRight) onRight();
    if (currentX < -86 && onLeft) onLeft();
    reset();
  };
  foreground.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;
    startX = event.clientX;
    startY = event.clientY;
    currentX = 0;
    dragging = true;
    pointerId = event.pointerId;
    // Desde el primer píxel, no desde los 12 de swiping-left/right: si la clase
    // llegara con el umbral de color, el arranque del gesto seguiría con retardo.
    row.classList.add("is-dragging");
    foreground.setPointerCapture?.(event.pointerId);
  });
  foreground.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;
    if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 12) {
      reset();
      dragging = false;
      pointerId = null;
      return;
    }
    currentX = Math.max(onLeft ? -112 : 0, Math.min(onRight ? 112 : 0, deltaX));
    row.classList.toggle("swiping-right", Boolean(onRight) && currentX > 12);
    row.classList.toggle("swiping-left", Boolean(onLeft) && currentX < -12);
    foreground.style.transform = `translateX(${currentX}px)`;
  });
  foreground.addEventListener("pointerup", finish);
  foreground.addEventListener("pointercancel", () => {
    dragging = false;
    pointerId = null;
    reset();
  });
}

function createLastReferenceCard(reference) {
  const card = createElement("aside", "reference-card");
  card.setAttribute("aria-label", "Última referencia del ejercicio");
  card.appendChild(createElement("span", "reference-card-label", "Última referencia"));
  if (!reference) {
    card.appendChild(createElement("p", "muted", "Sin una sesión finalizada comparable todavía."));
    return card;
  }
  card.appendChild(createElement("strong", "", formatDateTime(reference.date)));
  const list = createElement("ol", "reference-list");
  reference.sets.slice().sort((a, b) => a.order - b.order).forEach((workoutSet) => {
    const item = createElement("li", "reference-list-item");
    item.append(
      createElement("span", "set-number", String(workoutSet.order)),
      createElement("span", "", formatSet(workoutSet)),
    );
    list.appendChild(item);
  });
  if (!list.children.length) {
    list.appendChild(createElement("li", "muted", "La sesión anterior no tenía series completadas."));
  }
  card.appendChild(list);
  return card;
}

// El récord se recalcula al pintar, no se lee de ningún campo guardado: por eso
// refleja al instante una serie corregida o borrada. Incluye la sesión en curso
// a propósito, porque una serie que acabas de registrar ya ocurrió.
//
// Peso y repeticiones se muestran por separado. Juntarlos en un único "mejor"
// exigiría estimar un 1RM, que es una métrica inventada: aquí solo se dice lo
// que pasó.
// Solo se canta récord si HABÍA un récord anterior que superar. La primera
// serie de un ejercicio nuevo es técnicamente tu mejor marca, pero llamarlo
// récord vacía la palabra: no has superado nada todavía.
//
// Devuelve null cuando no hay nada que decir, y entonces no se dice nada: es la
// regla de no afirmar lo que el dato no sostiene.
function recordSummary(targetState, exerciseId, setId) {
  const records = recordsSetBy(targetState, exerciseId, setId);
  const partes = [];
  if (records.load && records.previous.heaviestSet) {
    partes.push(`peso ${records.set.loadKg} kg (antes ${records.previous.heaviestSet.loadKg})`);
  }
  if (records.reps && records.previous.mostReps) {
    partes.push(`${records.set.reps} reps (antes ${records.previous.mostReps.reps})`);
  }
  return partes.length ? `Récord de ${partes.join(" y ")}.` : null;
}

function createPersonalRecordCard(exerciseId) {
  const card = createElement("aside", "reference-card record-card");
  card.setAttribute("aria-label", "Récord personal del ejercicio");
  card.appendChild(createElement("span", "reference-card-label", "Récord"));

  const records = exercisePersonalRecords(state, exerciseId);
  if (!records.heaviestSet && !records.mostReps) {
    card.appendChild(createElement("p", "muted", "Sin récord aún. Se calcula con tus series efectivas; el calentamiento no cuenta."));
    return card;
  }

  const list = createElement("ul", "record-list");
  const fila = (etiqueta, valor, cuando) => {
    const item = createElement("li", "record-list-item");
    item.append(
      createElement("span", "record-kind", etiqueta),
      createElement("strong", "record-value", valor),
    );
    if (cuando) item.appendChild(createElement("span", "record-when", formatDateTime(cuando)));
    list.appendChild(item);
  };

  if (records.heaviestSet) {
    fila("Más peso", `${records.heaviestSet.loadKg} kg × ${records.heaviestSet.reps} reps`, records.heaviestSet.date);
  }
  // Solo se repite la fila de repeticiones si aporta algo distinto: en un
  // ejercicio con peso, la serie más pesada suele ser también la referencia.
  if (records.mostReps && records.mostReps.setId !== records.heaviestSet?.setId) {
    const peso = records.mostReps.loadKg === null || records.mostReps.loadKg === 0
      ? "peso corporal"
      : `${records.mostReps.loadKg} kg`;
    fila("Más reps", `${records.mostReps.reps} reps · ${peso}`, records.mostReps.date);
  }
  card.appendChild(list);
  return card;
}

function completedExerciseHistory(exerciseId) {
  return state.training.sessions
    .filter((session) => session.status === "completed" && session.endedAt)
    .map((session) => ({
      session,
      exercise: session.exercises.find((item) => item.exerciseId === exerciseId),
    }))
    .filter(({ exercise }) => Boolean(exercise))
    .sort((left, right) => right.session.endedAt.localeCompare(left.session.endedAt));
}

function exerciseProgressPoints(exerciseId) {
  return completedExerciseHistory(exerciseId)
    .slice()
    .reverse()
    .flatMap(({ session, exercise }) => {
      const effectiveSets = exercise.sets.filter(
        (workoutSet) => workoutSet.status === "completed" && (workoutSet.setType ?? (workoutSet.isWarmup ? "warmup" : "effective")) === "effective",
      );
      if (!effectiveSets.length) return [];
      const best = effectiveSets.slice().sort((left, right) => (
        (Number(right.loadKg) || 0) - (Number(left.loadKg) || 0)
        || (Number(right.reps) || 0) - (Number(left.reps) || 0)
      ))[0];
      return [{
        date: session.endedAt,
        load: Number(best.loadKg) || 0,
        reps: Number(best.reps) || 0,
        rir: best.rir,
      }];
    });
}

function createExerciseHistoryPanel(sessionExercise) {
  const panel = createElement("section", "exercise-view-panel exercise-history-panel");
  panel.dataset.exerciseView = "history";
  const history = completedExerciseHistory(sessionExercise.exerciseId);
  panel.appendChild(createElement("p", "exercise-panel-intro", "Todas tus sesiones anteriores, sin modificar el histórico."));
  history.forEach(({ session, exercise }) => {
    const card = createElement("article", "exercise-history-session");
    card.append(
      createElement("strong", "", formatDateTime(session.endedAt)),
      // Solo las realizadas: con 3 hechas y 1 anulada decía "4 series", y la
      // anulada aparece tachada justo debajo. Contar lo que no se hizo como
      // hecho es la misma regla que en volumen y récords, aquí en pequeño.
      createElement("small", "muted", `${session.source.label} · ${countLabel(exercise.sets.filter((item) => item.status === "completed").length, "serie")}`),
    );
    const sets = createElement("ol", "exercise-history-sets");
    exercise.sets.slice().sort((a, b) => a.order - b.order).forEach((workoutSet) => {
      const row = createElement("li", "exercise-history-set");
      row.classList.toggle("set-skipped", workoutSet.status === "skipped");
      row.append(
        createElement("span", "set-number", String(workoutSet.order)),
        createElement("span", "", formatSet(workoutSet)),
      );
      if (workoutSet.note) row.appendChild(createElement("small", "muted", workoutSet.note));
      sets.appendChild(row);
    });
    if (!sets.children.length) sets.appendChild(createElement("li", "muted", "Sin series registradas."));
    card.appendChild(sets);
    panel.appendChild(card);
  });
  if (!history.length) {
    panel.appendChild(createElement("p", "day-detail-empty", "Todavía no hay entrenamientos anteriores para este ejercicio."));
  }
  return panel;
}

function createExerciseProgressPanel(sessionExercise) {
  const panel = createElement("section", "exercise-view-panel exercise-progress-panel");
  panel.dataset.exerciseView = "progress";
  panel.appendChild(createElement("p", "exercise-panel-intro", "Mejor serie efectiva de cada entrenamiento: peso y repeticiones."));
  const legend = createElement("div", "chart-legend exercise-chart-legend");
  legend.setAttribute("aria-hidden", "true");
  legend.append(
    createElement("span", "legend-load", "Peso levantado (kg)"),
    createElement("span", "legend-reps", "Repeticiones"),
  );
  panel.appendChild(legend);
  const chart = createElement("div", "exercise-chart exercise-inline-chart");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", `Progreso de ${sessionExercise.exerciseName}: línea verde peso en kilos, línea naranja repeticiones.`);
  panel.appendChild(chart);
  renderExerciseChart(exerciseProgressPoints(sessionExercise.exerciseId), chart);
  return panel;
}

function activateExerciseView(article, sessionExerciseId, view) {
  exerciseViewStates.set(sessionExerciseId, view);
  article.querySelectorAll("[data-exercise-view-button]").forEach((button) => {
    const active = button.dataset.exerciseViewButton === view;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  article.querySelectorAll("[data-exercise-view]").forEach((panel) => {
    panel.hidden = panel.dataset.exerciseView !== view;
  });
}

function openExerciseGuide(sessionExercise) {
  const entry = catalog.find((item) => item.id === sessionExercise.exerciseId)
    ?? catalogEntryForName(sessionExercise.exerciseName);
  if (!entry?.instructionsEs) {
    showNotice("Este ejercicio no tiene instrucciones en el catálogo.", { error: true });
    return;
  }
  const overlay = createElement("div", "workout-sheet-overlay");
  const sheet = createElement("section", "workout-sheet exercise-guide-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  const title = createElement("h3", "", sessionExercise.exerciseName);
  title.id = `exerciseGuideTitle-${sessionExercise.id}`;
  sheet.setAttribute("aria-labelledby", title.id);
  let releaseFocus = () => {};
  const dismiss = () => {
    overlay.remove();
    document.body.classList.remove("overlay-open");
    releaseFocus();
  };
  const close = createButton("Cerrar", "button-link", dismiss);
  sheet.append(
    createElement("p", "eyebrow", "Guía del catálogo"),
    title,
    createElement("p", "exercise-guide-copy", entry.instructionsEs),
    // El mismo descargo que acompaña a este texto en el catálogo (más abajo,
    // en renderCatalogResults). Bajo un botón llamado "Guía" el texto gana una
    // autoridad que no tiene, así que el matiz no puede ser más flojo aquí.
    createElement("small", "muted", "Texto del dataset pendiente de revisión profesional. No es consejo médico."),
    close,
  );
  overlay.appendChild(sheet);
  overlay.addEventListener("pointerdown", (event) => {
    if (event.target === overlay) close.click();
  });
  document.body.appendChild(overlay);
  document.body.classList.add("overlay-open");
  releaseFocus = trapModalFocus(overlay, { initialFocus: close, onEscape: dismiss });
}

function openSessionNoteSheet(session, sessionExercise) {
  const overlay = createElement("div", "workout-sheet-overlay");
  const sheet = createElement("section", "workout-sheet exercise-note-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  const form = createElement("form", "exercise-note-form");
  const title = createElement("h3", "", `Nota · ${sessionExercise.exerciseName}`);
  title.id = `exerciseNoteTitle-${sessionExercise.id}`;
  sheet.setAttribute("aria-labelledby", title.id);
  const copy = createElement("p", "muted", "Solo para este ejercicio en la sesión de hoy.");
  const textarea = document.createElement("textarea");
  textarea.name = "sessionNote";
  textarea.maxLength = 300;
  textarea.rows = 4;
  textarea.value = sessionExercise.sessionNote ?? "";
  textarea.placeholder = "Sensaciones, técnica, molestias, ajuste del banco…";
  textarea.setAttribute("aria-label", "Nota del ejercicio en esta sesión");
  const counter = createElement("small", "muted", `${textarea.value.length}/300`);
  textarea.addEventListener("input", () => { counter.textContent = `${textarea.value.length}/300`; });
  const actions = createElement("div", "workout-sheet-actions");
  const cancel = createButton("Cancelar", "button-secondary", () => close());
  const save = createElement("button", "button button-primary", "Guardar nota");
  save.type = "submit";
  actions.append(cancel, save);
  form.append(title, copy, textarea, counter, actions);
  sheet.appendChild(form);
  overlay.appendChild(sheet);
  let closed = false;
  let releaseFocus = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    document.body.classList.remove("overlay-open");
    releaseFocus();
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const saved = commit(
      next => setSessionExerciseNote(next, session.id, sessionExercise.id, textarea.value),
      textarea.value.trim() ? "Nota guardada para esta sesión." : "Nota eliminada de esta sesión.",
    );
    if (saved) close();
  });
  overlay.addEventListener("pointerdown", (event) => {
    if (event.target === overlay) close();
  });
  document.body.appendChild(overlay);
  document.body.classList.add("overlay-open");
  releaseFocus = trapModalFocus(overlay, { initialFocus: textarea, onEscape: close });
}

function openExerciseReplacement(sessionExercise) {
  replacementTargetExerciseId = sessionExercise.id;
  $("catalogSearch").value = "";
  const picker = document.querySelector(".exercise-picker");
  picker.open = true;
  renderCatalogResults();
  picker.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  window.requestAnimationFrame(() => $("catalogSearch").focus());
  showNotice(`Busca una alternativa para ${sessionExercise.exerciseName}. La rutina original no cambiará.`);
}

function renderSessionExercise(session, sessionExercise) {
  const completedCount = sessionExercise.sets.filter((item) => item.status === "completed").length;
  const article = createElement("details", "session-exercise session-exercise-compact");
  article.dataset.sessionExerciseId = sessionExercise.id;
  article.open = expandedSessionExerciseId
    ? expandedSessionExerciseId === sessionExercise.id
    : session.exercises.find((exercise) => exercise.status !== "skipped")?.id === sessionExercise.id;
  if (article.open) expandedSessionExerciseId = sessionExercise.id;
  article.classList.toggle("session-exercise-skipped", sessionExercise.status === "skipped");
  article.classList.toggle("session-exercise-extra", Boolean(sessionExercise.isExtra));

  const summary = createElement("summary", "session-exercise-summary");
  const summaryText = createElement("div");
  summaryText.append(
    createElement("strong", "", sessionExercise.exerciseName),
    createElement(
      "small",
      "",
      sessionExercise.pendingPlanRemoved
        ? "Retirado del plan · lo realizado se conserva"
        : sessionExercise.isExtra
          ? "Extra solo hoy"
          : completedCount
            ? `${completedCount}/${sessionExercise.plannedSets ?? completedCount} series realizadas`
            : "Pulsa para registrar",
    ),
  );
  summary.append(
    summaryText,
    createElement("span", "exercise-summary-status", sessionExercise.status === "skipped" ? "Hoy no" : completedCount ? `✓ ${completedCount}` : "Abrir"),
  );
  article.addEventListener("toggle", () => {
    if (!article.open) {
      if (sessionExercise.routineExerciseId) void offerGuidedPlanUpdate(session, sessionExercise);
      return;
    }
    expandedSessionExerciseId = sessionExercise.id;
    document.querySelectorAll(".session-exercise[open]").forEach((other) => {
      if (other !== article) other.open = false;
    });
  });

  const header = createElement("header", "exercise-header compact-exercise-header");
  const heading = createElement("div", "compact-exercise-heading");
  const source = exerciseSource(sessionExercise.exerciseId);
  heading.append(
    createElement("span", "exercise-source", sessionExercise.isSubstitution
      ? `Alternativa solo hoy · antes: ${sessionExercise.substitutedFrom?.exerciseName ?? "otro ejercicio"}`
      : source?.type === "dataset" ? "Catálogo auditado · revisión pendiente" : "Ejercicio personal"),
    createElement("h3", "", sessionExercise.exerciseName),
  );
  if (sessionExercise.planNote) heading.appendChild(createElement("p", "muted compact-plan-note", sessionExercise.planNote));
  if (sessionExercise.sessionNote) heading.appendChild(createElement("p", "session-note-preview", sessionExercise.sessionNote));

  const actions = createElement("div", "exercise-quick-actions");
  const guideEntry = catalog.find((item) => item.id === sessionExercise.exerciseId)
    ?? catalogEntryForName(sessionExercise.exerciseName);
  const guide = createExerciseQuickAction("Guía", "guide", "guide", () => openExerciseGuide(sessionExercise));
  guide.disabled = !guideEntry?.instructionsEs;
  if (guide.disabled) guide.title = "Este ejercicio no tiene instrucciones en el catálogo";
  const note = createExerciseQuickAction(
    sessionExercise.sessionNote ? "Nota guardada" : "Nota",
    "note",
    "note",
    () => openSessionNoteSheet(session, sessionExercise),
  );
  const change = createExerciseQuickAction("Cambiar", "swap", "change", () => openExerciseReplacement(sessionExercise));
  change.disabled = sessionExercise.sets.length > 0 || sessionExercise.status === "skipped";
  const today = createExerciseQuickAction(
    sessionExercise.status === "skipped" ? "Incluir" : "Hoy no",
    sessionExercise.status === "skipped" ? "check" : "skip",
    "skip",
    () => commit(
      next => setSessionExerciseSkipped(next, session.id, sessionExercise.id, sessionExercise.status !== "skipped"),
      sessionExercise.status === "skipped" ? "Ejercicio incluido de nuevo." : "Marcado como no realizado solo hoy.",
    ),
  );
  today.disabled = sessionExercise.sets.length > 0;
  actions.append(guide, note, change, today);
  if (session.source?.routineId && sessionExercise.routineExerciseId && !sessionExercise.pendingPlanRemoved) {
    const plannedExerciseId = sessionExercise.substitutedFrom?.exerciseId ?? sessionExercise.exerciseId;
    const plannedExerciseName = sessionExercise.substitutedFrom?.exerciseName ?? sessionExercise.exerciseName;
    const remove = createExerciseQuickAction("Eliminar", "trash", "delete", async () => {
      const hasWork = completedCount > 0;
      const message = hasWork
        ? "Se retirará de todos los días de esta rutina. Las series ya realizadas seguirán en el Diario y se quitarán solo las pendientes."
        : "Se retirará de todos los días y variantes de esta rutina. Podrás deshacer la acción.";
      if (!(await confirmDialog(message, {
        title: `Eliminar ${plannedExerciseName}`,
        confirmLabel: "Eliminar de la rutina",
        cancelLabel: "Cancelar",
        danger: true,
      }))) return;
      commit(
        next => removeExerciseFromRoutine(next, session.source.routineId, plannedExerciseId, { sessionId: session.id }),
        "Ejercicio retirado de toda la rutina. Puedes deshacerlo.",
      );
    });
    remove.classList.add("exercise-delete-action");
    actions.appendChild(remove);
  }
  header.append(heading, actions);

  const reference = findLastComparableExercise(state, sessionExercise.exerciseId, session.id);
  const references = createElement("div", "exercise-reference-pair");
  references.append(createPersonalRecordCard(sessionExercise.exerciseId), createLastReferenceCard(reference));

  const headings = createElement("div", "set-list-headings");
  ["Set", "Peso", "Reps", "RIR", "Estado"].forEach((label) => headings.appendChild(createElement("span", "", label)));
  const list = createElement("ol", "set-list compact-set-list");

  const editCompletedValue = async (workoutSet, field) => {
    const options = field === "loadKg"
      ? { label: "Peso en kilos", value: workoutSet.loadKg, min: 0, max: 2000, step: 0.25, nullable: true }
      : field === "reps"
        ? { label: "Repeticiones", value: workoutSet.reps, min: 1, max: 1000, step: 1 }
        : { label: "RIR", value: workoutSet.rir, min: 0, max: 5, step: 1, nullable: true };
    const value = await openNumericWheel(options);
    if (value === undefined) return;
    commit(next => updateSet(next, session.id, sessionExercise.id, workoutSet.id, {
      reps: field === "reps" ? value : workoutSet.reps,
      loadKg: field === "loadKg" ? value : workoutSet.loadKg,
      rir: field === "rir" ? value : workoutSet.rir,
      setType: workoutSet.setType ?? (workoutSet.isWarmup ? "warmup" : "effective"),
      note: workoutSet.note ?? "",
      ...(workoutSet.planOrder === undefined ? {} : { planOrder: workoutSet.planOrder }),
    }), "Serie actualizada.");
  };

  sessionExercise.sets.slice().sort((a, b) => a.order - b.order).forEach((workoutSet) => {
    if (workoutSet.status === "skipped") {
      const row = createElement("li", "set-row compact-set-row set-skipped");
      const foreground = createElement("div", "set-row-content compact-set-row-content");
      foreground.append(
        createElement("span", "set-number", String(workoutSet.planOrder ?? workoutSet.order)),
        createElement("span", "set-cell", "—"),
        createElement("span", "set-cell", "Anulada"),
        createElement("span", "set-cell", "—"),
        createButton("↺", "set-restore-button", () => commit(
          next => deleteSet(next, session.id, sessionExercise.id, workoutSet.id),
          "La serie vuelve a estar pendiente.",
        )),
      );
      foreground.lastElementChild.setAttribute("aria-label", `Volver a dejar pendiente la serie ${workoutSet.planOrder}`);
      row.appendChild(foreground);
      list.appendChild(row);
      return;
    }

    const deleteCurrentSet = async () => {
      if (!(await confirmDialog(`¿Borrar la serie ${workoutSet.order}? Podrás deshacerla.`, {
        title: "Borrar serie", confirmLabel: "Borrar", danger: true,
      }))) return;
      commit(next => deleteSet(next, session.id, sessionExercise.id, workoutSet.id), "Serie borrada. Puedes deshacerla.");
    };
    const row = createElement("li", "set-row compact-set-row swipe-set-row");
    if (freshSet && freshSet.id === workoutSet.id) {
      row.classList.add("is-fresh");
      if (freshSet.record) row.classList.add("is-record");
      freshSet = null;
      row.addEventListener("animationend", () => {
        row.classList.remove("is-fresh", "is-record");
      }, { once: true });
    }
    const allowDuplicate = !sessionExercise.routineExerciseId;
    if (allowDuplicate) row.appendChild(createElement("span", "set-swipe-action set-swipe-duplicate", "Duplicar"));
    row.appendChild(createElement("span", "set-swipe-action set-swipe-delete", "Borrar"));
    const foreground = createElement("div", "set-row-content compact-set-row-content completed-set-row");
    foreground.appendChild(createElement("span", "set-number set-complete", String(workoutSet.order)));
    const load = createButton(workoutSet.loadKg === null ? "—" : String(workoutSet.loadKg), "set-cell compact-set-value", () => editCompletedValue(workoutSet, "loadKg"));
    const reps = createButton(String(workoutSet.reps), "set-cell compact-set-value", () => editCompletedValue(workoutSet, "reps"));
    const rir = createButton(workoutSet.rir ?? "—", "set-cell compact-set-value", () => editCompletedValue(workoutSet, "rir"));
    load.setAttribute("aria-label", `Peso: ${workoutSet.loadKg ?? "sin valor"} kilos. Toca para editar.`);
    reps.setAttribute("aria-label", `Repeticiones: ${workoutSet.reps}. Toca para editar.`);
    rir.setAttribute("aria-label", `RIR: ${workoutSet.rir ?? "vacío"}. Toca para editar.`);
    const type = createButton("✓", `set-check-button is-complete ${setTypeClass(workoutSet)}`, async () => {
      const selected = await openSetTypePicker(type, workoutSet.setType ?? "effective");
      if (!selected) return;
      commit(next => updateSet(next, session.id, sessionExercise.id, workoutSet.id, {
        reps: workoutSet.reps,
        loadKg: workoutSet.loadKg,
        rir: workoutSet.rir,
        setType: selected,
        note: workoutSet.note ?? "",
        ...(workoutSet.planOrder === undefined ? {} : { planOrder: workoutSet.planOrder }),
      }), `Serie marcada como ${setTypeText(selected).toLowerCase()}.`);
    });
    type.setAttribute("aria-label", `Serie ${workoutSet.order} completada como ${setTypeText(workoutSet)}. Toca para cambiar el tipo.`);
    type.title = setTypeText(workoutSet);
    foreground.append(load, reps, rir, type);
    row.appendChild(foreground);
    const keyboardDelete = createButton("Borrar serie", "set-row-keyboard-action", deleteCurrentSet);
    row.appendChild(keyboardDelete);
    let duplicateCurrentSet = null;
    if (allowDuplicate) {
      duplicateCurrentSet = () => commit(
        next => duplicateSet(next, session.id, sessionExercise.id, workoutSet.id),
        `Serie ${workoutSet.order} duplicada.`,
      );
    }
    attachSetSwipe(row, foreground, { onRight: duplicateCurrentSet, onLeft: deleteCurrentSet });
    list.appendChild(row);
  });

  pendingPlannedSets(sessionExercise).forEach((order) => {
    const annul = () => commit(
      next => skipPlannedSet(next, session.id, sessionExercise.id, order),
      `Serie ${order} anulada. No cuenta como trabajo.`,
    );
    const row = createElement("li", "set-row compact-set-row planned-set-row swipe-set-row");
    row.appendChild(createElement("span", "set-swipe-action set-swipe-delete", "Anular"));
    const foreground = createElement("div", "set-row-content compact-set-row-content");
    foreground.appendChild(renderSetForm(session, sessionExercise, reference, order));
    row.append(foreground, createButton("Anular serie", "set-row-keyboard-action", annul));
    attachSetSwipe(row, foreground, { onLeft: annul });
    list.appendChild(row);
  });

  const currentPanel = createElement("section", "exercise-view-panel exercise-current-panel");
  currentPanel.dataset.exerciseView = "current";
  const setArea = createElement("div", "set-area compact-set-area");
  if (sessionExercise.status === "skipped") {
    setArea.append(header, createElement("p", "empty-state", "Este ejercicio no se realizará hoy. Puedes volver a incluirlo arriba."));
  } else {
    const freeForm = renderSetForm(session, sessionExercise, reference);
    // In log mode there is no plan to explain: keep headings and first row together.
    const registration = createElement("div", "compact-registration");
    registration.appendChild(headings);
    if (list.children.length) registration.appendChild(list);
    if (!sessionExercise.routineExerciseId) registration.appendChild(freeForm);
    setArea.append(header, references, registration);
    if (sessionExercise.routineExerciseId) {
      const extra = createElement("details", "guided-extra-set compact-extra-set");
      extra.append(createElement("summary", "", "+ Registrar serie extra"), freeForm);
      setArea.appendChild(extra);
    } else {
      setArea.appendChild(freeForm);
    }
  }
  currentPanel.appendChild(setArea);

  const viewTabs = createElement("div", "exercise-view-tabs");
  viewTabs.setAttribute("role", "tablist");
  [["history", "Historial"], ["current", "Actual"], ["progress", "Progreso"]].forEach(([view, label]) => {
    const button = createElement("button", "exercise-view-tab", label);
    button.type = "button";
    button.dataset.exerciseViewButton = view;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => activateExerciseView(article, sessionExercise.id, view));
    viewTabs.appendChild(button);
  });
  article.append(summary, viewTabs, createExerciseHistoryPanel(sessionExercise), currentPanel, createExerciseProgressPanel(sessionExercise));
  window.requestAnimationFrame(() => activateExerciseView(
    article,
    sessionExercise.id,
    exerciseViewStates.get(sessionExercise.id) ?? "current",
  ));
  return article;
}

function catalogEditingSession() {
  return getActiveSession(state) ?? getFreeSessionDraft(state);
}

function renderFreeWorkoutDraft(draft) {
  const list = $("freeDraftExerciseList");
  list.replaceChildren();
  $("freeDraftMeta").textContent = draft.exercises.length
    ? `${countLabel(draft.exercises.length, "ejercicio")} preparados. El cronómetro empezará al iniciar.`
    : "Añade los ejercicios que quieras hacer antes de empezar.";
  $("startFreeDraftBtn").disabled = !draft.exercises.length;
  draft.exercises
    .slice()
    .sort((left, right) => left.order - right.order)
    .forEach((exercise, index) => {
      const item = createElement("li", "free-draft-exercise surface");
      const order = createElement("span", "free-draft-exercise-order", String(index + 1));
      const copy = createElement("span", "free-draft-exercise-copy");
      copy.append(createElement("strong", "", exercise.exerciseName), createElement("small", "", "Preparado · aún sin series"));
      const remove = createButton("Quitar", "button button-quiet free-draft-remove", () => {
        commit(
          next => removeExerciseFromFreeSessionDraft(next, draft.id, exercise.id),
          `${exercise.exerciseName} quitado del borrador.`,
        );
      });
      item.append(order, copy, remove);
      list.appendChild(item);
    });
  if (!draft.exercises.length) {
    renderEmpty(list, "Tu borrador está vacío", "Abre el catálogo de abajo para añadir el primer ejercicio.");
  }
}

function renderTraining() {
  const active = getActiveSession(state);
  const freeDraft = getFreeSessionDraft(state);
  const activeRoutine = routineForSession(active);
  if (!active && trainingView === "session") trainingView = "routines";
  if (!freeDraft && trainingView === "free-draft") trainingView = "routines";
  applyRoutineVisualClasses($("activeSessionPanel"), activeRoutine);
  applyRoutineVisualClasses($("activeSessionResume"), activeRoutine);
  $("routineManager").hidden = trainingView !== "routines";
  $("activeSessionPanel").hidden = !active || trainingView !== "session";
  $("freeWorkoutDraftPanel").hidden = !freeDraft || trainingView !== "free-draft";
  $("activeSessionResume").hidden = !active;
  $("startFreeSessionBtn").disabled = Boolean(active);
  $("startFreeSessionBtn").classList.toggle("has-draft", Boolean(freeDraft));

  if (active) {
    const isCardioSession = (active.sessionType ?? "strength") === "cardio";
    $("activeSessionResumeTitle").textContent = active.source.label;
    $("activeSessionResumeMeta").textContent = isCardioSession
      ? `${cardioSummary(active.cardio)} · pulsa para continuar`
      : `${countLabel(sessionSetCount(active), "serie")} guardadas · pulsa para continuar`;
    $("activeSessionTitle").textContent = active.source.label;
    $("activeSessionMeta").textContent = isCardioSession
      ? `Iniciada ${formatDateTime(active.startedAt)} · ${cardioSummary(active.cardio)}`
      : `Iniciada ${formatDateTime(active.startedAt)} · ${countLabel(sessionSetCount(active), "serie")} guardadas`;
    $("sessionExerciseList").replaceChildren();
    $("sessionExerciseList").hidden = isCardioSession;
    $("cardioSessionForm").hidden = !isCardioSession || trainingView !== "session";
    $("exercisePicker").hidden = isCardioSession || trainingView !== "session";
    if (isCardioSession) {
      setCardioForm(active);
      updateCardioPacePreview();
    }
    if (!isCardioSession) active.exercises
      .slice()
      .sort((a, b) => a.order - b.order)
      .forEach((exercise) => $("sessionExerciseList").appendChild(renderSessionExercise(active, exercise)));
    if (!isCardioSession && !active.exercises.length) {
      renderEmpty(
        $("sessionExerciseList"),
        "Añade el primer ejercicio",
        "Usa el catálogo completo o crea uno personal.",
      );
    }
  } else {
    $("sessionExerciseList").hidden = false;
    $("cardioSessionForm").hidden = true;
    $("exercisePicker").hidden = !(freeDraft && trainingView === "free-draft");
  }

  if (freeDraft && trainingView === "free-draft") renderFreeWorkoutDraft(freeDraft);

  $("undoBar").hidden = !state.training.undo;
  if (state.training.undo) {
    $("undoBarMessage").textContent = state.training.undo.type === "remove_routine_exercise"
      ? "Ejercicio retirado de toda la rutina."
      : "Serie borrada.";
  }
  renderCatalogResults();
  updateActiveSessionElapsed();
}

function setCardioForm(session) {
  const cardio = session.cardio ?? {};
  const definition = cardioActivityDefinition(cardio.activityType);
  syncCardioMetricFields(definition);
  $("cardioDistanceKm").value = cardio.distanceKm === null || cardio.distanceKm === undefined
    ? ""
    : definition.distanceUnit === "m"
      ? Math.round(cardio.distanceKm * 1000)
      : cardio.distanceKm;
  $("cardioDuration").value = cardio.durationSeconds ? formatWorkoutDuration(cardio.durationSeconds) : "";
  $("cardioSteps").value = cardio.steps ?? "";
  $("cardioElevationGainM").value = cardio.elevationGainM ?? "";
  $("cardioInclinePercent").value = cardio.inclinePercent ?? "";
  $("cardioPoolLengthM").value = cardio.poolLengthM ?? "";
  $("cardioResistanceLevel").value = cardio.resistanceLevel ?? "";
  $("cardioCadencePerMinute").value = cardio.cadencePerMinute ?? "";
  $("cardioAveragePowerWatts").value = cardio.averagePowerWatts ?? "";
  $("cardioAverageHeartRateBpm").value = cardio.averageHeartRateBpm ?? "";
  $("cardioCaloriesKcal").value = cardio.caloriesKcal ?? "";
  $("cardioNote").value = cardio.note ?? "";
  renderCardioHistory(definition.type);
}

function syncCardioMetricFields(definition) {
  $("cardioSessionFamily").textContent = `${definition.family} · registro manual`;
  $("cardioSessionType").textContent = definition.label;
  $("cardioSessionHint").textContent = definition.help;
  $("cardioDistanceLabel").textContent = definition.distanceOptional ? "Distancia opcional" : "Distancia";
  $("cardioDistanceUnit").textContent = definition.distanceUnit ?? "km";
  $("cardioDistanceKm").placeholder = definition.distanceUnit === "m" ? "1000" : "5.00";
  $("cardioDistanceKm").required = !definition.distanceOptional;
  $("cardioCadenceUnit").textContent = definition.type === "rowing" ? "paladas/min" : "rpm";
  document.querySelectorAll("[data-cardio-field]").forEach((field) => {
    field.hidden = !definition.fields.includes(field.dataset.cardioField);
  });
}

function cardioDistanceFromForm(definition) {
  const enteredDistance = numberValue("cardioDistanceKm");
  if (enteredDistance === null) return null;
  return definition.distanceUnit === "m" ? enteredDistance / 1000 : enteredDistance;
}

function updateCardioPacePreview() {
  const active = getActiveSession(state);
  const definition = cardioActivityDefinition(active?.cardio?.activityType);
  const distance = cardioDistanceFromForm(definition);
  const duration = parseDurationInput($("cardioDuration").value);
  const derived = cardioDerivedMetrics(definition.type, distance, duration, {
    poolLengthM: numberValue("cardioPoolLengthM"),
  });
  const primary = $("cardioPacePreview");
  const primaryLabel = primary.querySelector("small");
  const primaryValue = primary.querySelector("strong");
  const secondary = $("cardioSecondaryPreview");
  const secondaryLabel = secondary.querySelector("small");
  const secondaryValue = secondary.querySelector("strong");
  secondary.hidden = true;

  if (!Number.isFinite(duration) || duration <= 0 || (!definition.distanceOptional && !(distance > 0))) {
    primaryLabel.textContent = definition.distanceOptional ? "Tiempo" : "Resultado automático";
    primaryValue.textContent = definition.distanceOptional ? "Introduce el tiempo" : "Completa distancia y tiempo";
    return;
  }
  if (definition.metric === "speed") {
    primaryLabel.textContent = "Velocidad media";
    primaryValue.textContent = derived.averageSpeedKmh ? `${derived.averageSpeedKmh.toLocaleString("es-ES")} km/h` : "Añade distancia si la conoces";
  } else if (definition.metric === "swim") {
    primaryLabel.textContent = "Ritmo medio";
    primaryValue.textContent = formatPaceForUnit(derived.paceSecondsPer100m, "100 m");
  } else if (definition.metric === "rowing") {
    primaryLabel.textContent = "Ritmo medio";
    primaryValue.textContent = formatPaceForUnit(derived.paceSecondsPer500m, "500 m");
  } else if (definition.metric === "time") {
    primaryLabel.textContent = "Tiempo activo";
    primaryValue.textContent = formatWorkoutDuration(duration);
  } else {
    primaryLabel.textContent = "Ritmo medio";
    primaryValue.textContent = formatPace(derived.paceSecondsPerKm);
  }
  if (derived.poolLengths) {
    secondary.hidden = false;
    secondaryLabel.textContent = "Largos calculados";
    secondaryValue.textContent = `${derived.poolLengths.toLocaleString("es-ES")} largos`;
  }
}

function renderCardioHistory(activityType) {
  const definition = cardioActivityDefinition(activityType);
  const sessions = state.training.sessions
    .filter((session) => (
      session.status === "completed"
      && session.sessionType === "cardio"
      && session.cardio?.activityType === definition.type
    ))
    .sort((left, right) => new Date(right.endedAt) - new Date(left.endedAt));
  const stats = $("cardioProgressStats");
  const history = $("cardioRecentHistory");
  stats.replaceChildren();
  history.replaceChildren();
  const totalDistanceKm = sessions.reduce((total, session) => total + (Number(session.cardio.distanceKm) || 0), 0);
  const totalSeconds = sessions.reduce((total, session) => total + (Number(session.cardio.durationSeconds) || 0), 0);
  const distanceText = definition.distanceUnit === "m"
    ? `${Math.round(totalDistanceKm * 1000).toLocaleString("es-ES")} m`
    : `${Number(totalDistanceKm.toFixed(2)).toLocaleString("es-ES")} km`;
  [
    [sessions.length, "Sesiones"],
    [distanceText, "Distancia"],
    [formatWorkoutDuration(totalSeconds), "Tiempo"],
  ].forEach(([value, label]) => {
    const item = createElement("span", "");
    item.append(createElement("strong", "", String(value)), createElement("small", "", label));
    stats.appendChild(item);
  });
  sessions.slice(0, 5).forEach((session) => {
    const item = createElement("li", "");
    item.append(
      createElement("time", "", formatDateTime(session.endedAt)),
      createElement("strong", "", cardioSummary(session.cardio)),
    );
    history.appendChild(item);
  });
  if (!sessions.length) {
    const empty = createElement("li", "empty-state", "Tu primera actividad aparecerá aquí cuando la finalices.");
    history.appendChild(empty);
  }
}

function updateActiveSessionElapsed() {
  const active = getActiveSession(state);
  const element = $("activeSessionElapsed");
  if (!active || trainingView !== "session") {
    element.textContent = "";
    if (sessionElapsedIntervalId) {
      window.clearInterval(sessionElapsedIntervalId);
      sessionElapsedIntervalId = null;
    }
    return;
  }
  element.textContent = `Tiempo total · ${formatWorkoutDuration(sessionElapsedSeconds(active))}`;
  if (!sessionElapsedIntervalId) {
    sessionElapsedIntervalId = window.setInterval(updateActiveSessionElapsed, 1000);
  }
}

function renderCatalogFilters() {
  const categorySelect = $("catalogCategory");
  const equipmentSelect = $("catalogEquipment");
  const targetSelect = $("catalogTarget");
  const selectedCategory = categorySelect.value;
  const selectedEquipment = equipmentSelect.value;
  const selectedTarget = targetSelect.value;
  categorySelect.replaceChildren(new Option("Todas", ""));
  equipmentSelect.replaceChildren(new Option("Todos", ""));
  targetSelect.replaceChildren(new Option("Todos", ""));
  [...new Set(catalog.map((entry) => entry.categoryEs))].sort().forEach((value) => {
    categorySelect.appendChild(new Option(value, value));
  });
  [...new Set(catalog.map((entry) => entry.equipmentEs))].sort().forEach((value) => {
    equipmentSelect.appendChild(new Option(value, value));
  });
  [...new Set(catalog.map((entry) => entry.targetEs ?? entry.target))].sort().forEach((value) => {
    targetSelect.appendChild(new Option(value, value));
  });
  categorySelect.value = selectedCategory;
  equipmentSelect.value = selectedEquipment;
  targetSelect.value = selectedTarget;
}

function renderCatalogResults() {
  const container = $("catalogResults");
  const resultActions = $("catalogResultActions");
  const editingSession = catalogEditingSession();
  resultActions.replaceChildren();
  $("cancelReplacementBtn").hidden = !replacementTargetExerciseId;
  if (!catalog.length) {
    renderEmpty(container, "Catálogo no disponible", "Puedes seguir creando ejercicios personales.");
    $("catalogCount").textContent = "0 ejercicios";
    return;
  }

  const query = normalizeCatalogSearch($("catalogSearch").value);
  const queryTokens = query.split(/\s+/).filter(Boolean);
  const category = $("catalogCategory").value;
  const equipment = $("catalogEquipment").value;
  const target = $("catalogTarget").value;
  if (!queryTokens.length && !category && !equipment && !target) {
    $("catalogCount").textContent = `${catalog.length.toLocaleString("es-ES")} disponibles`;
    $("catalogStatus").textContent = replacementTargetExerciseId
      ? "Modo alternativa: elige un ejercicio; la rutina original no cambiará."
      : editingSession?.status === "draft"
        ? "Añade ejercicios al borrador. Nada empieza a contar hasta pulsar Empezar."
      : "Busca por nombre, músculo o equipo para ver una selección breve.";
    renderEmpty(
      container,
      replacementTargetExerciseId ? "Busca una alternativa" : "Busca tu ejercicio",
      "No mostramos todo el catálogo de golpe para evitar una lista abrumadora.",
    );
    return;
  }
  const usedExerciseIds = new Set(state.training.exercises.map((exercise) => exercise.id));
  const sessionExerciseIds = new Set(editingSession?.exercises.map((exercise) => exercise.exerciseId) ?? []);
  const matches = catalog.filter((entry) => {
    const normalizedSearchable = catalogSearchText(entry);
    return (!queryTokens.length || queryTokens.every((token) => normalizedSearchable.includes(token)))
      && (!category || entry.categoryEs === category)
      && (!equipment || entry.equipmentEs === equipment)
      && (!target || (entry.targetEs ?? entry.target) === target)
      // Already-added options should make room for other suggestions in this session.
      && (replacementTargetExerciseId || !sessionExerciseIds.has(entry.id));
  }).sort((left, right) => {
    return catalogSearchScore(right, query, usedExerciseIds)
      - catalogSearchScore(left, query, usedExerciseIds)
      || translatedCatalogName(left).localeCompare(translatedCatalogName(right), "es");
  });

  $("catalogCount").textContent = `${catalog.length.toLocaleString("es-ES")} ejercicios`;
  $("catalogStatus").textContent = replacementTargetExerciseId
    ? `Cambiando solo hoy · ${matches.length.toLocaleString("es-ES")} alternativas. La rutina original no cambiará.`
    : editingSession?.status === "draft"
      ? `${matches.length.toLocaleString("es-ES")} resultados · se añadirán a este borrador.`
    : `${matches.length.toLocaleString("es-ES")} resultados · catálogo auditado, sin imágenes ni GIF.`;
  container.replaceChildren();
  matches.slice(0, catalogResultLimit).forEach((entry) => {
    const card = createElement("article", "catalog-card");
    const text = document.createElement("div");
    text.append(
      createElement("strong", "", translatedCatalogName(entry)),
      createElement(
        "small",
        "",
        `${entry.categoryEs} · ${entry.equipmentEs} · ${entry.targetEs ?? entry.target}`,
      ),
    );
    if (entry.nameLocale !== "es") {
      text.appendChild(createElement("small", "catalog-language", `Nombre original: ${entry.nameOriginal}`));
    }
    if (entry.reviewStatus === "pending_professional_review") {
      text.appendChild(createElement("small", "catalog-review-pending", "Sin revisión profesional todavía"));
    }
    const active = catalogEditingSession();
    const add = createButton(replacementTargetExerciseId ? "Elegir alternativa" : "Añadir", "button-secondary", () => {
      if (!active || (replacementTargetExerciseId && active.status !== "in_progress")) return;
      const replacementId = replacementTargetExerciseId;
      const saved = runOnce(add, () => commit((next) => {
        const sessionExercise = replacementId
          ? replaceSessionExerciseForToday(
            next,
            active.id,
            replacementId,
            translatedCatalogName(entry),
            { exerciseId: entry.id },
          )
          : addExerciseToSession(
            next,
            active.id,
            translatedCatalogName(entry),
            { exerciseId: entry.id },
          );
        attachCatalogMetadata(next, sessionExercise.exerciseId, entry);
      }, replacementId
        ? `${translatedCatalogName(entry)} será la alternativa solo en esta sesión.`
        : `${translatedCatalogName(entry)} añadido a la sesión.`));
      if (saved && replacementId) {
        replacementTargetExerciseId = null;
        renderCatalogResults();
      }
    });
    add.disabled = !active || (replacementTargetExerciseId && active.status !== "in_progress");

    const details = document.createElement("details");
    details.className = "catalog-instructions";
    const summary = createElement("summary", "", "Ver indicaciones en español");
    const instructions = createElement(
      "p",
      "",
      entry.instructionsEs || "No hay indicaciones disponibles.",
    );
    const warning = createElement(
      "small",
      "",
      "Texto del dataset pendiente de revisión profesional. No es consejo médico.",
    );
    details.append(summary, instructions, warning);
    card.append(text, add, details);
    container.appendChild(card);
  });

  if (!container.children.length) {
    renderEmpty(container, "Sin coincidencias", "Prueba otro término o crea un ejercicio personal.");
  } else if (matches.length > catalogResultLimit) {
    const remaining = matches.length - catalogResultLimit;
    resultActions.append(
      createButton(`Ver ${Math.min(4, remaining)} más`, "button-secondary", () => {
        catalogResultLimit += 4;
        renderCatalogResults();
      }),
      createButton(`Ver todos (${matches.length.toLocaleString("es-ES")})`, "button-quiet", () => {
        catalogResultLimit = matches.length;
        renderCatalogResults();
      }),
    );
  }
}

// Los ejercicios guardados antes de que existiera el mapa no llevan músculos.
// En cuanto el catálogo está disponible se rellenan una sola vez, para que el
// historial que ya tienes cuente desde el primer día. Los ejercicios propios
// que no estén en el catálogo se quedan sin músculos a propósito: es mejor un
// hueco declarado que una asignación inventada.
function backfillExerciseMuscles() {
  if (!catalog.length) return;
  const porSourceId = new Map(catalog.map((entry) => [entry.sourceId, entry]));
  const asignaciones = new Map();
  state.training.exercises.forEach((exercise) => {
    if (exercise.muscles) return;
    const entry = (exercise.source?.sourceId && porSourceId.get(exercise.source.sourceId))
      || catalogEntryForName(exercise.name);
    if (!entry) return;
    const muscles = normalizeCatalogMuscles(entry);
    if (muscles.direct.length || muscles.secondary.length) asignaciones.set(exercise.id, muscles);
  });
  if (!asignaciones.size) return;
  commit((next) => {
    next.training.exercises.forEach((exercise) => {
      const muscles = asignaciones.get(exercise.id);
      if (muscles && !exercise.muscles) exercise.muscles = muscles;
    });
  }, null);
}

async function loadCatalog() {
  try {
    const response = await fetch("./data/exercises.es.json?v=109", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.exercises)) throw new Error("Estructura no válida");
    catalog = payload.exercises;
    backfillExerciseMuscles();
    renderCatalogFilters();
    renderCatalogResults();
    renderRoutineExerciseOptions();
    renderRoutineManager();
  } catch {
    catalog = [];
    renderCatalogResults();
    showNotice(
      "El catálogo no pudo cargarse. Los ejercicios personales siguen disponibles.",
      { error: true },
    );
  }
}

// ---------------------------------------------------------------------------
// Mapa muscular
//
// La figura anatómica vive en body-paths.js y viene de MuscleMap bajo licencia
// MIT (ver THIRD_PARTY_NOTICES.md). Aquí solo se traduce nuestro volumen por
// región a colores sobre sus trazos. El mapa cuenta series efectivas: no mide
// activación muscular ni sustituye una valoración profesional.
// ---------------------------------------------------------------------------

// `abductors` no tiene forma propia en la figura: el glúteo medio es
// precisamente el abductor de la cadera, así que comparte el trazo del glúteo.
// Cuando dos regiones comparten forma, manda la de más volumen directo.
const REGION_SHARED_SHAPE = { abductors: "glutes" };

function figureFor(view) {
  const figure = state.owner.preferences?.mapFigure === "female" ? "female" : "male";
  return BODY_FIGURES[figure][view];
}

const SVG_NS = "http://www.w3.org/2000/svg";

let muscleMapPeriod = "week";
// Una zona abierta cada vez, como el acordeón de ejercicios de la sesión.
let openMuscleZone = null;

function muscleShapeElement(d) {
  const element = document.createElementNS(SVG_NS, "path");
  element.setAttribute("d", d);
  return element;
}

function renderMuscleFigure(view, volume) {
  const figure = figureFor(view);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", figure.viewBox);
  svg.setAttribute("class", "muscle-figure");
  svg.setAttribute("role", "img");

  // La implicación secundaria se marca con rayado, no con un quinto color: es
  // otra cosa, no más de lo mismo. Sobre trazos anatómicos finos una línea
  // discontinua se lee como ruido, así que el rayado va en el relleno.
  const hatchId = `muscleHatch-${view}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const pattern = document.createElementNS(SVG_NS, "pattern");
  pattern.id = hatchId;
  pattern.setAttribute("patternUnits", "userSpaceOnUse");
  pattern.setAttribute("width", "14");
  pattern.setAttribute("height", "14");
  pattern.setAttribute("patternTransform", "rotate(45)");
  const hatchBg = document.createElementNS(SVG_NS, "rect");
  hatchBg.setAttribute("width", "14");
  hatchBg.setAttribute("height", "14");
  hatchBg.setAttribute("class", "muscle-hatch-bg");
  const hatchLine = document.createElementNS(SVG_NS, "line");
  hatchLine.setAttribute("x1", "0");
  hatchLine.setAttribute("y1", "0");
  hatchLine.setAttribute("x2", "0");
  hatchLine.setAttribute("y2", "14");
  hatchLine.setAttribute("class", "muscle-hatch-line");
  pattern.append(hatchBg, hatchLine);
  defs.appendChild(pattern);
  svg.appendChild(defs);

  figure.inert.forEach((d) => {
    const element = muscleShapeElement(d);
    element.setAttribute("class", "muscle-body");
    svg.appendChild(element);
  });

  // Una forma puede cubrir más de una región nuestra; se pinta con la que más
  // trabajo directo tenga, y el título las nombra a todas.
  const regionsByShape = new Map();
  Object.keys(figure.regions).forEach((regionId) => regionsByShape.set(regionId, [regionId]));
  Object.entries(REGION_SHARED_SHAPE).forEach(([regionId, shapeId]) => {
    if (regionsByShape.has(shapeId)) regionsByShape.get(shapeId).push(regionId);
  });

  const trabajados = [];
  regionsByShape.forEach((regionIds, shapeId) => {
    const datos = regionIds.map((regionId) => ({
      regionId,
      ...(volume.byRegion[regionId] ?? { directSets: 0, secondarySets: 0 }),
    }));
    const principal = datos.reduce((mejor, item) => (item.directSets > mejor.directSets ? item : mejor));
    const intensity = muscleIntensity(principal.directSets);
    const secondarySets = Math.max(...datos.map((item) => item.secondarySets));
    const onlySecondary = intensity === "none" && secondarySets > 0;
    if (intensity !== "none") {
      trabajados.push(`${muscleRegionLabel(principal.regionId)} (${principal.directSets})`);
    }

    const group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("class", `muscle-region intensity-${intensity}${onlySecondary ? " only-secondary" : ""}`);
    if (onlySecondary) group.style.fill = `url(#${hatchId})`;
    group.dataset.region = shapeId;
    figure.regions[shapeId].forEach((d) => group.appendChild(muscleShapeElement(d)));
    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = datos
      .map((item) => `${muscleRegionLabel(item.regionId)}: ${item.directSets} series directas, ${item.secondarySets} con implicación`)
      .join(". ");
    group.appendChild(title);
    svg.appendChild(group);
  });

  const viewLabel = view === "front" ? "Vista frontal" : "Vista posterior";
  svg.setAttribute(
    "aria-label",
    trabajados.length
      ? `${viewLabel}. Trabajo directo en ${trabajados.join(", ")}.`
      : `${viewLabel}. Sin trabajo directo registrado en este periodo.`,
  );
  return svg;
}

function muscleMapRange() {
  if (muscleMapPeriod === "session") {
    const active = getActiveSession(state);
    if (active) return { sessionId: active.id, label: "Sesión en curso" };
    const last = [...state.training.sessions]
      .filter((session) => session.status === "completed" && session.endedAt)
      .sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0];
    return last
      ? { sessionId: last.id, label: "Última sesión" }
      : { sessionId: "sin-sesiones", label: "Última sesión" };
  }
  const start = periodStart(muscleMapPeriod);
  return {
    fromIso: start.toISOString(),
    label: muscleMapPeriod === "week" ? "Esta semana" : "Este mes",
  };
}

function renderMuscleMap() {
  const figures = $("muscleMapFigures");
  if (!figures) return;
  const range = muscleMapRange();
  const volume = computeMuscleVolume(state, range);

  document.querySelectorAll("[data-muscle-period]").forEach((button) => {
    button.classList.toggle("active", button.dataset.musclePeriod === muscleMapPeriod);
    button.setAttribute("aria-pressed", String(button.dataset.musclePeriod === muscleMapPeriod));
  });

  const figuraActual = state.owner.preferences?.mapFigure === "female" ? "female" : "male";
  document.querySelectorAll("[data-map-figure]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.mapFigure === figuraActual));
  });

  figures.replaceChildren(
    renderMuscleFigure("front", volume),
    renderMuscleFigure("back", volume),
  );

  const conTrabajo = MUSCLE_REGIONS.filter((region) => volume.byRegion[region.id].directSets > 0);
  $("muscleMapSummary").textContent = volume.effectiveSets
    ? `${range.label} · ${volume.effectiveSets} series efectivas en ${conTrabajo.length} de ${MUSCLE_REGIONS.length} zonas`
    : `${range.label} · sin series efectivas todavía`;

  const legend = $("muscleMapLegend");
  const titulo = document.createElement("li");
  titulo.className = "muscle-legend-title";
  titulo.append(createElement("small", "", "Series directas:"));

  // Los cuatro tramos van pegados formando una barra, con "menos" y "más" en
  // los extremos. Sueltos, cada uno con su número, obligaban a leer la leyenda
  // para saber hacia dónde crece la escala: la intuición de "más oscuro = más
  // trabajo" vale en tema claro y se invierte en oscuro, porque ahí el "sin
  // trabajo" ya está en el suelo de luminosidad y solo se puede subir. La
  // dirección tiene que verse, no deducirse.
  const escala = document.createElement("li");
  escala.className = "muscle-legend-scale";
  escala.append(createElement("small", "muscle-legend-end", "menos"));
  const barra = createElement("span", "muscle-legend-bar");
  MUSCLE_INTENSITY_STEPS.forEach((step) => {
    const siguiente = MUSCLE_INTENSITY_STEPS[MUSCLE_INTENSITY_STEPS.indexOf(step) + 1];
    const detail = step.id === "none" ? "0" : `${step.min}${siguiente ? `-${siguiente.min - 1}` : "+"}`;
    const tramo = createElement("span", `muscle-legend-step intensity-${step.id}`, detail);
    tramo.title = step.labelEs;
    barra.appendChild(tramo);
  });
  escala.appendChild(barra);
  escala.append(createElement("small", "muscle-legend-end", "más"));
  legend.replaceChildren(titulo, escala);
  const implicacion = document.createElement("li");
  implicacion.className = "muscle-legend-item";
  const trama = createElement("span", "muscle-legend-swatch swatch-secondary");
  trama.setAttribute("aria-hidden", "true");
  implicacion.append(trama, createElement("small", "", "Solo implicación"));
  legend.appendChild(implicacion);

  const rows = $("muscleMapRows");
  const filas = MUSCLE_REGIONS
    .map((region) => ({ region, data: volume.byRegion[region.id] }))
    .filter((item) => item.data.directSets > 0 || item.data.secondarySets > 0)
    .sort((a, b) => (
      b.data.directSets - a.data.directSets
      || b.data.secondarySets - a.data.secondarySets
      || a.region.labelEs.localeCompare(b.region.labelEs, "es")
    ));
  if (!filas.length) {
    const empty = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.className = "muted";
    cell.textContent = "Registra series efectivas para ver la cobertura.";
    empty.appendChild(cell);
    rows.replaceChildren(empty);
  } else {
    // Los ejercicios de cada zona van PLEGADOS. Abiertos todos a la vez eran
    // cuarenta líneas seguidas, con los mismos nombres repetidos en cada zona
    // que tocan, y la tabla dejaba de poderse recorrer de un vistazo. Ahora la
    // tabla se lee como catorce números y el detalle está a un toque.
    rows.replaceChildren(...filas.flatMap(({ region, data }) => {
      const row = document.createElement("tr");
      row.className = "muscle-row";
      const nombre = document.createElement("th");
      nombre.scope = "row";
      const directas = document.createElement("td");
      directas.textContent = String(data.directSets);
      const secundarias = document.createElement("td");
      secundarias.textContent = String(data.secondarySets);

      const ejercicios = data.exercises ?? [];
      if (!ejercicios.length) {
        nombre.textContent = region.labelEs;
        row.append(nombre, directas, secundarias);
        return [row];
      }

      const detalleId = `muscleZone-${region.id}`;
      const toggle = createElement("button", "muscle-zone-toggle", region.labelEs);
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", String(openMuscleZone === region.id));
      toggle.setAttribute("aria-controls", detalleId);
      toggle.addEventListener("click", () => {
        openMuscleZone = openMuscleZone === region.id ? null : region.id;
        renderMuscleMap();
      });
      nombre.appendChild(toggle);
      row.append(nombre, directas, secundarias);

      const detalle = document.createElement("tr");
      detalle.className = "muscle-row-exercises";
      detalle.id = detalleId;
      detalle.hidden = openMuscleZone !== region.id;
      const celda = document.createElement("td");
      celda.colSpan = 3;

      // Separadas por tipo: un ejercicio directo y uno de implicación con el
      // mismo número no aportan lo mismo a la zona, y mezclados lo parecían.
      [["direct", "Trabajo directo"], ["secondary", "Con implicación"]].forEach(([kind, titulo]) => {
        const grupo = ejercicios.filter((ejercicio) => ejercicio.kind === kind);
        if (!grupo.length) return;
        celda.appendChild(createElement("p", "muscle-exercise-kind", titulo));
        const lista = document.createElement("ul");
        lista.className = "muscle-exercise-list";
        grupo.forEach((ejercicio) => {
          const item = document.createElement("li");
          item.className = "muscle-exercise";
          const nombreEjercicio = document.createElement("span");
          nombreEjercicio.textContent = ejercicio.name;
          const cuenta = document.createElement("span");
          cuenta.className = "muscle-exercise-sets";
          cuenta.textContent = countLabel(ejercicio.sets, "serie");
          item.append(nombreEjercicio, cuenta);
          lista.appendChild(item);
        });
        celda.appendChild(lista);
      });
      detalle.appendChild(celda);
      return [row, detalle];
    }));
  }

  const aviso = $("muscleMapDisclaimer");
  const sinMusculos = volume.unmappedSets
    ? ` ${volume.unmappedSets} series no se reparten porque sus ejercicios no tienen músculos asignados: ${volume.unmappedExercises.slice(0, 3).join(", ")}.`
    : "";
  const sinPrincipal = volume.indirectOnlySets
    ? ` ${volume.indirectOnlySets} series no colorean ninguna zona porque su ejercicio no tiene músculo principal: ${volume.indirectOnlyExercises.slice(0, 3).join(", ")}.`
    : "";
  aviso.textContent = "Cuenta tus series efectivas por zona. No mide activación muscular ni sustituye una valoración profesional."
    + sinMusculos + sinPrincipal;
}

function render() {
  applyThemePreferences();
  renderDailyDashboard();
  renderMuscleMap();
  renderFoods();
  renderNutritionLibrary();
  renderProgress();
  renderRoutineExerciseOptions();
  renderRoutineManager();
  renderTraining();
  renderSettings();
  renderCompactRestBar();
}

const tabIds = new Set([
  ...[...document.querySelectorAll(".tab")].map((button) => button.dataset.tab),
  "ajustes",
]);

function showTab(tabId, { updateUrl = true } = {}) {
  if (!tabIds.has(tabId)) return;
  const tabs = [...document.querySelectorAll(".tab")];
  const tabIndex = tabs.findIndex((button) => button.dataset.tab === tabId);
  const tabsNav = document.querySelector(".tabs");
  const previousIndex = Number(tabsNav?.dataset.activeIndex ?? tabIndex);
  document.querySelectorAll(".tab, .panel").forEach((element) => element.classList.remove("active"));
  document.querySelector(`.tab[data-tab="${tabId}"]`)?.classList.add("active");
  tabs.forEach((button) => {
    if (button.dataset.tab === tabId) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  $(tabId).classList.add("active");
  if (tabsNav) {
    tabsNav.classList.remove("is-switching");
    if (tabIndex >= 0) {
      const directionMultiplier = tabIndex < previousIndex ? -1 : 1;
      tabsNav.style.setProperty("--previous-tab-index", previousIndex);
      tabsNav.style.setProperty("--active-tab-index", tabIndex);
      tabsNav.style.setProperty("--nav-direction", directionMultiplier);
      tabsNav.dataset.activeIndex = String(tabIndex);
      tabsNav.dataset.hasActiveTab = "true";
      tabsNav.dataset.direction = tabIndex < previousIndex ? "backward" : "forward";
      if (tabIndex !== previousIndex) {
        void tabsNav.offsetWidth;
        tabsNav.classList.add("is-switching");
        window.clearTimeout(navAnimationTimer);
        navAnimationTimer = window.setTimeout(() => {
          tabsNav.classList.remove("is-switching");
        }, 760);
      }
    } else {
      tabsNav.dataset.hasActiveTab = "false";
    }
  }
  if (updateUrl && window.location.hash !== `#${tabId}`) {
    window.history.pushState({}, "", `#${tabId}`);
  }
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
}

function syncTabFromHash() {
  showTab(window.location.hash.slice(1) || "diario", { updateUrl: false });
}

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => showTab(button.dataset.tab));
});
window.addEventListener("hashchange", syncTabFromHash);
document.querySelector(".brand")?.addEventListener("click", (event) => {
  event.preventDefault();
  showTab("diario");
});
syncTabFromHash();

$("progressExerciseSelect").addEventListener("change", () => {
  exerciseProgressExpanded = false;
  renderProgress();
});
// Los selectores se acotan a su propio grupo: el Diario y el mapa muscular
// tienen periodos independientes y comparten la clase .period-tab.
$("exerciseProgressMore").addEventListener("click", () => {
  exerciseProgressExpanded = !exerciseProgressExpanded;
  renderProgress();
});

document.querySelectorAll("[data-period]").forEach((button) => {
  button.addEventListener("click", () => {
    diaryPeriod = button.dataset.period;
    exerciseProgressExpanded = false;
    document.querySelectorAll("[data-period]").forEach((item) => {
      item.classList.toggle("active", item === button);
    });
    renderDailyDashboard();
    renderProgress();
  });
});

document.querySelectorAll("[data-muscle-period]").forEach((button) => {
  button.addEventListener("click", () => {
    muscleMapPeriod = button.dataset.musclePeriod;
    renderMuscleMap();
  });
});

// La figura vivía solo en Ajustes, a cuatro toques del mapa, así que quien
// abría el mapa no sabía que se podía cambiar. Escribe la misma preferencia:
// no es un ajuste nuevo, es el mismo donde se usa.
document.querySelectorAll("[data-map-figure]").forEach((button) => {
  button.addEventListener("click", () => {
    if (state.owner.preferences?.mapFigure === button.dataset.mapFigure) return;
    commit((next) => {
      next.owner.preferences.mapFigure = button.dataset.mapFigure === "female" ? "female" : "male";
    }, null);
  });
});

$("dashboardStartWorkoutBtn").addEventListener("click", () => {
  const button = $("dashboardStartWorkoutBtn");
  if (button.dataset.action === "review") {
    openDailyDetail(button.dataset.date || today);
    return;
  }
  if (button.dataset.action === "continue") {
    trainingView = "session";
    showTab("entreno");
    renderTraining();
    return;
  }
  const selected = parseRoutineDayValue(button.dataset.routineDay);
  if (!selected) return;
  const started = commit(
    (next) => startSessionFromRoutineDay(next, selected.routineId, selected.routineDayId),
    "Entrenamiento de hoy iniciado. La rutina original queda intacta.",
  );
  if (started) {
    trainingView = "session";
    showTab("entreno");
    renderTraining();
  }
});

$("entryDate").value = today;
$("entryDate").addEventListener("change", () => {
  setDailyForm($("entryDate").value);
  render();
});

$("dailyDetailCloseBtn").addEventListener("click", closeDailyDetail);
$("dailyDetailPanel").addEventListener("click", (event) => {
  if (event.target === $("dailyDetailPanel")) closeDailyDetail();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("dailyDetailPanel").hidden) closeDailyDetail();
});

$("dailyForm").addEventListener("submit", (event) => {
  event.preventDefault();
  commit((next) => {
    const day = getLegacyDay(undefined, true, next);
    Object.assign(day, {
      weight: numberValue("weight"),
      waist: numberValue("waist"),
      steps: numberValue("steps"),
      cardioMinutes: numberValue("cardioMinutes"),
      sleep: numberValue("sleep"),
      energy: numberValue("energy"),
      hunger: numberValue("hunger"),
      shoulderPain: numberValue("shoulderPain"),
      notes: $("notes").value.trim(),
    });
  }, "Registro diario guardado.");
});

document.querySelectorAll("[data-routine-planner-view]").forEach((button) => {
  button.addEventListener("click", () => {
    routinePlannerView = button.dataset.routinePlannerView;
    selectedPlannedWorkout = null;
    renderRoutineManager();
  });
});

$("prevPlannerMonthBtn").addEventListener("click", () => {
  plannerMonthDate.setMonth(plannerMonthDate.getMonth() - 1, 1);
  renderRoutineManager();
});

$("nextPlannerMonthBtn").addEventListener("click", () => {
  plannerMonthDate.setMonth(plannerMonthDate.getMonth() + 1, 1);
  renderRoutineManager();
});

$("editPlanBtn").addEventListener("click", () => {
  routinePlannerView = "library";
  renderRoutineManager();
});

$("plannedWorkoutBackBtn").addEventListener("click", () => {
  selectedPlannedWorkout = null;
  routinePlannerView = "calendar";
  renderRoutineManager();
});

$("plannedExtraWorkoutBtn").addEventListener("click", () => {
  selectedPlannedWorkout = null;
  selectedRoutineId = null;
  routinePlannerView = "library";
  renderRoutineManager();
  $("startFreeSessionBtn").scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  $("startFreeSessionBtn").focus({ preventScroll: true });
  showNotice("Entrenamiento libre listo: puedes empezar y añadir ejercicios solo para esta sesión.");
});

$("foodForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("foodName").value.trim();
  if (!name) return;
  const saved = commit((next) => {
    getLegacyDay(undefined, true, next).foods.push({
      name,
      calories: numberValue("foodCalories") || 0,
      protein: numberValue("foodProtein") || 0,
      carbs: numberValue("foodCarbs") || 0,
      fat: numberValue("foodFat") || 0,
    });
  }, "Comida añadida al prototipo.");
  if (saved) event.target.reset();
});

document.querySelectorAll("[data-food]").forEach((button) => {
  button.addEventListener("click", () => {
    $("foodName").value = button.dataset.food;
    $("foodCalories").value = button.dataset.calories;
    $("foodProtein").value = button.dataset.protein;
    $("foodCarbs").value = button.dataset.carbs;
    $("foodFat").value = button.dataset.fat;
  });
});

$("addNewRoutineExerciseBtn").addEventListener("click", () => {
  const input = $("newRoutineExerciseName");
  if (!input.reportValidity()) return;
  const rawName = input.value.trim();
  if (rawName.length < 2) {
    showNotice("Escribe el nombre del ejercicio.", { error: true });
    return;
  }
  const entry = catalogEntryForName(rawName);
  const exerciseName = entry ? translatedCatalogName(entry) : rawName;
  if (newRoutineDraftExercises.some((draft) => (
    (entry?.id && draft.exerciseId === entry.id)
    || normalizeExerciseName(draft.exerciseName) === normalizeExerciseName(exerciseName)
  ))) {
    showNotice(`${exerciseName} ya está en esta rutina.`, { error: true });
    return;
  }
  let plan = null;
  if (newRoutinePlanFields) {
    const inputs = [...newRoutinePlanFields.element.querySelectorAll("input")];
    const invalid = inputs.find((field) => !field.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    plan = newRoutinePlanFields.value();
    if (Number(plan.repMin) > Number(plan.repMax)) {
      showNotice("Las repeticiones máximas no pueden ser menores que las mínimas.", { error: true });
      return;
    }
  }
  newRoutineDraftExercises.push({ exerciseId: entry?.id, exerciseName, entry, plan });
  input.value = "";
  resetNewRoutinePlanFields();
  renderNewRoutineDraftExercises();
  input.focus({ preventScroll: true });
});

$("backRoutineBasicsBtn").addEventListener("click", () => {
  routineCreationStep = "basics";
  renderRoutineCreationStep();
});

$("createRoutineForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("routineName").value;
  const weekdays = selectedWeekdays("newRoutineWeekdays");
  // Si no hay nada seleccionado, lo más probable es que haya intentado tocar un
  // día ya ocupado: en el móvil no hay tooltip que lo explique y el botón se
  // vive como roto. El aviso dice qué pasa y qué hacer.
  if (!weekdays.length) {
    const ocupados = weekdayAssignments({ includeDemo: false });
    const detalle = describeOccupiedWeekdays(ocupados);
    showNotice(
      detalle
        ? `Selecciona al menos un día. Los días tachados no están libres: ${detalle}.`
        : "Selecciona al menos un día para la rutina.",
      { error: true },
    );
    $("newRoutineWeekdays").scrollIntoView({ block: "center", behavior: scrollBehavior() });
    return;
  }
  const selectedColor = document.querySelector('input[name="routineAccentColor"]:checked')?.value ?? "auto";
  const selectedType = document.querySelector('input[name="routineDayType"]:checked')?.value ?? "strength";
  const selectedCardioType = document.querySelector('input[name="cardioActivityType"]:checked')?.value ?? "run";
  if (selectedType === "strength" && routineCreationStep === "basics") {
    const nextMode = selectedNewRoutineMode();
    if (newRoutineDraftExercises.length && nextMode !== routineCreationMode) {
      newRoutineDraftExercises = [];
      showNotice("Has cambiado el estilo. Añade de nuevo los ejercicios con la estructura elegida.");
    }
    routineCreationMode = nextMode;
    routineCreationStep = "exercises";
    renderRoutineCreationStep();
    $("routineExercisesStep").scrollIntoView({ block: "start", behavior: scrollBehavior() });
    return;
  }
  if (selectedType === "strength" && !newRoutineDraftExercises.length) {
    showNotice("Añade al menos un ejercicio antes de guardar la rutina.", { error: true });
    return;
  }
  let createdRoutineId = null;
  const saved = commit(
    (next) => {
      const routine = createRoutineWithWeekdays(next, name, weekdays, {
        accentColor: selectedColor === "auto" ? null : selectedColor,
        dayType: selectedType,
        cardioType: selectedType === "cardio" ? selectedCardioType : "run",
        mode: selectedType === "cardio" ? "log" : routineCreationMode,
      });
      createdRoutineId = routine.id;
      if (selectedType === "strength") {
        const day = routine.days[0];
        newRoutineDraftExercises.forEach((draft) => {
          const routineExercise = addExerciseToRoutineDay(next, routine.id, day.id, draft.exerciseName, {
            exerciseId: draft.exerciseId,
            ...(draft.plan ?? {}),
          });
          attachCatalogMetadata(next, routineExercise.exerciseId, draft.entry);
        });
      }
      return routine;
    },
    `Rutina ${name.trim()} creada con ${countLabel(weekdays.length, "día")}.`,
  );
  if (saved) {
    routinePlannerView = "library";
    event.target.reset();
    delete $("routineName").dataset.cardioSuggestion;
    resetRoutineCreationWizard();
    syncNewRoutineCardioVisibility();
    $("createRoutineCard").open = false;
    selectedRoutineId = createdRoutineId;
    renderRoutineManager();
  }
});

document.querySelectorAll('input[name="routineDayType"]').forEach((input) => {
  input.addEventListener("change", syncNewRoutineCardioVisibility);
});

$("routineName").addEventListener("input", () => {
  delete $("routineName").dataset.cardioSuggestion;
});

document.querySelectorAll('input[name="selectedRoutineAccentColor"]').forEach((input) => {
  input.addEventListener("change", () => {
    if (!input.checked || !selectedRoutineId) return;
    const color = input.value === "auto" ? null : input.value;
    commit(
      (next) => setRoutineAccentColor(next, selectedRoutineId, color),
      color ? `Color de la rutina cambiado a ${accentLabels[color]}.` : "Color automático activado.",
    );
  });
});

$("routineDetailBackBtn").addEventListener("click", () => {
  selectedRoutineId = null;
  selectedPlannedWorkout = null;
  routinePlannerView = "library";
  renderRoutineManager();
});

$("addRoutineDayForm").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!selectedRoutineId) return;
  const [weekday] = selectedWeekdays("addRoutineDayWeekdays");
  if (weekday === undefined) {
    showNotice("Selecciona un día libre para crear una variante en esta rutina.", { error: true });
    return;
  }
  commit((next) => {
    const type = $("addRoutineDayType").value === "cardio" ? "cardio" : "strength";
    const cardioType = type === "cardio" ? $("addRoutineCardioType").value : "run";
    const day = addRoutineDay(next, selectedRoutineId, weekdayName(weekday), { type, cardioType });
    setRoutineDayWeekday(next, selectedRoutineId, day.id, weekday);
  }, `Variante para ${weekdayName(weekday)} creada dentro de la rutina.`);
});

$("addRoutineDayType").addEventListener("change", syncAddRoutineCardioVisibility);

$("startFreeSessionBtn").addEventListener("click", (event) => {
  const existing = getFreeSessionDraft(state);
  trainingView = "free-draft";
  if (existing) {
    renderTraining();
    return;
  }
  const created = runOnce(
    event.currentTarget,
    () => commit((next) => createFreeSessionDraft(next), "Borrador creado. El tiempo empezará cuando tú decidas."),
  );
  if (!created) trainingView = "routines";
});

$("freeDraftBackBtn").addEventListener("click", () => {
  trainingView = "routines";
  renderTraining();
});

$("startFreeDraftBtn").addEventListener("click", () => {
  const draft = getFreeSessionDraft(state);
  if (!draft) return;
  trainingView = "session";
  const started = commit(
    next => startFreeSessionDraft(next, draft.id),
    "Entrenamiento iniciado. El tiempo y el Diario ya cuentan desde ahora.",
  );
  if (!started) trainingView = "free-draft";
});

$("discardFreeDraftBtn").addEventListener("click", async () => {
  const draft = getFreeSessionDraft(state);
  if (!draft) return;
  if (!(await confirmDialog("Se borrará este borrador y sus ejercicios preparados. No había entrenamiento registrado todavía.", {
    title: "Descartar borrador",
    confirmLabel: "Descartar",
    danger: true,
  }))) return;
  const discarded = commit(
    next => discardFreeSessionDraft(next, draft.id),
    "Borrador descartado.",
  );
  if (discarded) trainingView = "routines";
});

$("continueSessionBtn").addEventListener("click", () => {
  trainingView = "session";
  renderTraining();
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
});

["cardioDistanceKm", "cardioDuration", "cardioPoolLengthM"].forEach((id) => {
  $(id).addEventListener("input", updateCardioPacePreview);
});

$("cardioSessionForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = getActiveSession(state);
  if (!active) return;
  const definition = cardioActivityDefinition(active.cardio?.activityType);
  const durationSeconds = parseDurationInput($("cardioDuration").value);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    showNotice("Introduce el tiempo como mm:ss, por ejemplo 25:00.", { error: true });
    return;
  }
  commit((next) => addCardioToSession(next, active.id, {
    activityType: definition.type,
    distanceKm: cardioDistanceFromForm(definition),
    durationSeconds,
    steps: numberValue("cardioSteps"),
    elevationGainM: numberValue("cardioElevationGainM"),
    inclinePercent: numberValue("cardioInclinePercent"),
    poolLengthM: numberValue("cardioPoolLengthM"),
    resistanceLevel: numberValue("cardioResistanceLevel"),
    cadencePerMinute: numberValue("cardioCadencePerMinute"),
    averagePowerWatts: numberValue("cardioAveragePowerWatts"),
    averageHeartRateBpm: numberValue("cardioAverageHeartRateBpm"),
    caloriesKcal: numberValue("cardioCaloriesKcal"),
    note: $("cardioNote").value,
  }), `Actividad de ${definition.label.toLowerCase()} guardada. Las métricas derivadas se calcularon automáticamente.`);
});

$("backToRoutinesBtn").addEventListener("click", async () => {
  const active = getActiveSession(state);
  if (active) {
    for (const exercise of active.exercises.filter((item) => item.routineExerciseId)) {
      await offerGuidedPlanUpdate(active, exercise);
    }
  }
  trainingView = "routines";
  renderTraining();
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
});

async function confirmDiscardActiveSession() {
  const active = getActiveSession(state);
  if (!active) return;
  const savedSets = sessionSetCount(active);
  const detail = (active.sessionType ?? "strength") === "cardio"
    ? active.cardio?.completedAt
      ? " Se eliminará el cardio registrado sin añadirlo al Diario."
      : " No se añadirá nada al Diario."
    : savedSets
    ? ` Se eliminarán ${countLabel(savedSets, "serie")} de esta sesión sin añadirlas al Diario.`
    : " No se añadirá nada al Diario.";
  if (!(await confirmDialog(`¿Descartar “${active.source.label}”?${detail} Esta acción no se puede deshacer.`, { title: "Descartar sesión", confirmLabel: "Descartar", danger: true }))) return;
  const discarded = commit((next) => discardSession(next, active.id), "Sesión descartada. Ya puedes empezar otro entrenamiento.");
  if (!discarded) return;
  stopAllRestTimers({ clear: true });
  expandedSessionExerciseId = null;
  trainingView = "routines";
  renderTraining();
}

$("discardSessionBtn").addEventListener("click", confirmDiscardActiveSession);
$("discardSessionFromRoutinesBtn").addEventListener("click", confirmDiscardActiveSession);

$("finishSessionBtn").addEventListener("click", async () => {
  const active = getActiveSession(state);
  if (!active) return;
  for (const exercise of active.exercises.filter((item) => item.routineExerciseId)) {
    await offerGuidedPlanUpdate(active, exercise);
  }
  const omittedExercises = active.exercises.filter((exercise) => exercise.status === "skipped").length;
  const untouchedExercises = active.exercises.filter((exercise) => (
    exercise.status !== "skipped" && !exercise.sets.length
  )).length;
  const warning = untouchedExercises || omittedExercises
    ? `Hay ${countLabel(untouchedExercises, "ejercicio")} sin registrar y ${countLabel(omittedExercises, "ejercicio")} omitido. `
    : "";
  if (!(await confirmDialog(`${warning}¿Finalizar? Se guardará lo que realmente hiciste y ya no podrá editarse.`, { title: "Finalizar entrenamiento", confirmLabel: "Finalizar" }))) return;
  commit((next) => completeSession(next, active.id), "Entrenamiento finalizado.");
  stopAllRestTimers({ clear: true });
  expandedSessionExerciseId = null;
});

$("addExerciseForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = catalogEditingSession();
  if (!active) return;
  const name = $("newExerciseName").value;
  const replacementId = replacementTargetExerciseId;
  if (replacementId && active.status !== "in_progress") return;
  const saved = commit((next) => {
    if (replacementId) {
      replaceSessionExerciseForToday(next, active.id, replacementId, name);
    } else {
      addExerciseToSession(next, active.id, name);
    }
  }, replacementId ? "Alternativa guardada solo para esta sesión." : "Ejercicio personal añadido.");
  if (saved) {
    replacementTargetExerciseId = null;
    event.target.reset();
    renderCatalogResults();
  }
});

$("cancelReplacementBtn").addEventListener("click", () => {
  replacementTargetExerciseId = null;
  renderCatalogResults();
  showNotice("Cambio de ejercicio cancelado.");
});

$("undoSetBtn").addEventListener("click", () => {
  const undoType = state.training.undo?.type;
  commit(
    next => restoreLastTrainingUndo(next),
    undoType === "remove_routine_exercise" ? "Ejercicio restaurado en toda la rutina." : "Serie recuperada.",
  );
});

["catalogSearch", "catalogCategory", "catalogEquipment", "catalogTarget"].forEach((id) => {
  $(id).addEventListener(id === "catalogSearch" ? "input" : "change", () => {
    catalogResultLimit = 4;
    renderCatalogResults();
  });
});

$("settingsBtn").addEventListener("click", () => {
  setSettingsView("menu");
  showTab("ajustes");
});
$("settingsCloseBtn").addEventListener("click", () => {
  if (settingsView === "menu") {
    showTab("diario");
    return;
  }
  setSettingsView("menu");
});

document.querySelectorAll("[data-open-settings]").forEach((button) => {
  button.addEventListener("click", () => {
    setSettingsView(button.dataset.openSettings);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  });
});

$("settingsForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const selectedAccent = document.querySelector('input[name="accentColor"]:checked')?.value
    ?? defaultPreferences.accentColor;
  const selectedAppearance = document.querySelector('input[name="appearanceMode"]:checked')?.value
    ?? defaultPreferences.appearanceMode;
  const saved = commit((next) => {
    ensureUiState(next);
    next.owner.displayName = $("profileName").value.trim();
    next.owner.profile = {
      birthDate: $("profileBirthDate").value || null,
      heightCm: numberValue("profileHeight"),
      weightKg: numberValue("profileWeight"),
    };
    next.owner.targets = {
      calories: numberValue("targetCalories") || defaultTargets.calories,
      protein: numberValue("targetProtein") ?? defaultTargets.protein,
      steps: numberValue("targetSteps") ?? defaultTargets.steps,
    };
    next.owner.preferences = {
      accentColor: selectedAccent,
      appearanceMode: selectedAppearance,
      effortScale: $("effortScale").value || defaultPreferences.effortScale,
      defaultRestSeconds: numberValue("defaultRestSeconds") || defaultPreferences.defaultRestSeconds,
      autoRestTimer: $("autoRestTimer").checked,
      mapFigure: $("mapFigure").value === "female" ? "female" : "male",
    };
  }, "Ajustes y objetivos guardados.");
  if (saved) setSettingsView("menu");
});

document.querySelectorAll('input[name="accentColor"]').forEach((input) => {
  input.addEventListener("change", () => {
    applyThemePreferences({
      ...state,
      owner: {
        ...state.owner,
        preferences: { ...getPreferences(), accentColor: input.value },
      },
    });
  });
});

document.querySelectorAll('input[name="appearanceMode"]').forEach((input) => {
  input.addEventListener("change", () => {
    applyThemePreferences({
      ...state,
      owner: {
        ...state.owner,
        preferences: { ...getPreferences(), appearanceMode: input.value },
      },
    });
  });
});

let labelPreviewUrl = null;
$("labelPhoto").addEventListener("change", (event) => {
  if (labelPreviewUrl) URL.revokeObjectURL(labelPreviewUrl);
  const file = event.target.files[0];
  const preview = $("labelPhotoPreview");
  if (!file) {
    preview.hidden = true;
    preview.removeAttribute("src");
    labelPreviewUrl = null;
    return;
  }
  const validation = validateLabelPhotoFile(file);
  if (validation.error) {
    event.target.value = "";
    preview.hidden = true;
    preview.removeAttribute("src");
    labelPreviewUrl = null;
    showNotice(validation.error, { error: true, area: "appNotice" });
    return;
  }
  labelPreviewUrl = URL.createObjectURL(file);
  preview.src = labelPreviewUrl;
  preview.hidden = false;
});

async function compressLabelPhoto(file) {
  if (!file) return null;
  const validation = validateLabelPhotoFile(file);
  if (validation.error) throw new Error(validation.error);
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = document.createElement("img");
    image.src = objectUrl;
    await image.decode();
    const maximumSide = 900;
    const scale = Math.min(1, maximumSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", .72));
    if (!blob) throw new Error("No se pudo preparar la foto.");
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(reader.result), { once: true });
      reader.addEventListener("error", () => reject(new Error("No se pudo leer la foto.")), { once: true });
      reader.readAsDataURL(blob);
    });
    if (String(dataUrl).length > 900000) {
      throw new Error("La foto sigue siendo demasiado grande. Acércate a la etiqueta y recórtala antes de guardarla.");
    }
    return String(dataUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

$("labelForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const photo = $("labelPhoto").files[0];
  let photoDataUrl = null;
  try {
    photoDataUrl = await compressLabelPhoto(photo);
  } catch (error) {
    showNotice(error.message, { error: true, area: "appNotice" });
    return;
  }
  const saved = commit((next) => {
    ensureUiState(next);
    next.nutrition.labels.push({
      id: `label-${Date.now().toString(36)}`,
      product: $("labelProduct").value.trim(),
      brand: $("labelBrand").value.trim(),
      caloriesPer100g: numberValue("labelCalories") || 0,
      proteinPer100g: numberValue("labelProtein") || 0,
      carbsPer100g: numberValue("labelCarbs") || 0,
      fatPer100g: numberValue("labelFat") || 0,
      photoName: photo?.name ?? null,
      photoDataUrl,
      createdAt: new Date().toISOString(),
    });
  }, "Etiqueta guardada con los valores específicos de esa marca.");
  if (saved) {
    event.target.reset();
    $("labelPhotoPreview").hidden = true;
    if (labelPreviewUrl) URL.revokeObjectURL(labelPreviewUrl);
    labelPreviewUrl = null;
  }
});

$("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `aurum-fit-v2-${today}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

$("importBtn").addEventListener("click", () => $("importFile").click());

$("loadDemoDataBtn").addEventListener("click", async () => {
  if (!account?.isAdmin) return;
  const confirmed = await confirmDialog(
    "Se añadirán rutinas, entrenamientos, días y comidas ficticias de los últimos 2 meses. "
    + "Tus datos reales se conservan y podrás quitar la demo después. ¿Cargar demo?",
    { title: "Cargar demo", confirmLabel: "Cargar demo" },
  );
  if (!confirmed) return;
  const saved = commit((next) => {
    seedDemoData(next, { now: new Date().toISOString() });
  }, "");
  if (saved) {
    setSettingsView("menu");
    showTab("diario");
    showNotice("Demo de 2 meses cargada. Tus datos reales siguen separados.", { area: "appNotice" });
  }
});

$("removeDemoDataBtn").addEventListener("click", async () => {
  const confirmed = await confirmDialog(
    "Se quitarán solo las rutinas, sesiones, días y alimentos marcados como demo. "
    + "Tus datos reales no se borrarán. ¿Quitar demo?",
    { title: "Quitar demo", confirmLabel: "Quitar demo", danger: true },
  );
  if (!confirmed) return;
  const saved = commit((next) => {
    removeDemoData(next);
  }, "", { preserveUpdatedAt: true });
  if (saved) {
    showNotice("Datos demo retirados. Los datos reales se han conservado.", { area: "appNotice" });
  }
});

$("importFile").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = parseImportPayload(await file.text());
    const cleanedImport = structuredClone(imported);
    cleanupPublishedData(cleanedImport);
    const sessionCount = cleanedImport.training.sessions.length;
    const legacyDayCount = Object.keys(cleanedImport.legacy.days).length;
    const confirmed = await confirmDialog(
      `La copia contiene ${sessionCount} sesiones y ${legacyDayCount} días del prototipo. `
      + "Si continúas, el estado actual quedará en la copia de seguridad local. ¿Importar?",
      { title: "Importar copia", confirmLabel: "Importar" },
    );
    if (!confirmed) return;
    state = persistState(localStorage, cleanedImport);
    setDailyForm($("entryDate").value);
    render();
    showNotice("Copia importada. El estado anterior se conserva como respaldo.", { area: "appNotice" });
  } catch (error) {
    showNotice(error.message || "No se pudo importar la copia.", {
      error: true,
      area: "appNotice",
    });
  } finally {
    event.target.value = "";
  }
});

renderCardioActivityPicker();
syncNewRoutineCardioVisibility();
renderRoutineCreationStep();
syncAddRoutineCardioVisibility();
setDailyForm(today);
// --- Cuenta y sincronización --------------------------------------------------
// La lógica vive en sync.js; aquí solo se conecta con la pantalla y con el
// estado. Nada de esto bloquea la app: si falla, se queda en "pendiente".

const changesLabel = (count) => `${count} ${count === 1 ? "cambio" : "cambios"}`;

function renderAccount() {
  const signedIn = Boolean(account);
  $("accountForm").hidden = signedIn;
  $("accountPanel").hidden = !signedIn;
  if (!signedIn) {
    $("settingsSyncSummary").textContent = "Sin cuenta: solo en este móvil";
    return;
  }
  const pending = sync.countPending(state, sync.loadMarks(localStorage, account.userId));
  const status = syncRunning
    ? "Sincronizando…"
    : syncMessage || (pending ? `${changesLabel(pending)} pendiente${pending === 1 ? "" : "s"} de subir.` : "Todo guardado en tu cuenta.");
  $("accountEmailLabel").textContent = account.email;
  $("accountKind").textContent = account.isAdmin ? "Cuenta maestra" : "Tu cuenta";
  $("syncStatus").textContent = status;
  $("settingsSyncSummary").textContent = pending ? `${account.email} · ${pending} pendiente${pending === 1 ? "" : "s"}` : account.email;
  $("syncNowBtn").disabled = Boolean(syncRunning);
}

function applyRemote(merge) {
  const next = structuredClone(state);
  const added = merge(next);
  if (added.sessions || added.routines || added.exercises) {
    state = persistState(localStorage, next, next.meta.updatedAt);
    render();
  }
  return added;
}

function signOutLocally(message) {
  account = null;
  sync.saveAccount(localStorage, null);
  syncMessage = message;
  renderSettings(); // también vuelve a esconder lo de la cuenta maestra
}

async function runSync() {
  if (!account || !navigator.onLine) {
    renderAccount();
    return null;
  }
  if (syncRunning) return syncRunning;
  syncRunning = (async () => {
    renderAccount();
    try {
      const report = await sync.syncOnce({
        base: API_BASE,
        account,
        storage: localStorage,
        getState: () => state,
        applyRemote,
      });
      syncMessage = report.rejected
        ? report.rejected === 1
          ? "1 elemento no se pudo subir; sigue en el móvil."
          : `${report.rejected} elementos no se pudieron subir; siguen en el móvil.`
        : "";
      return report;
    } catch (error) {
      if (error instanceof sync.AuthError) {
        // Si la cuenta maestra ha borrado esta cuenta, se borra también todo
        // lo del móvil y la app vuelve a empezar de cero.
        if (await sync.accountDeleted(API_BASE, account.userId)) {
          sync.wipeLocalData(localStorage);
          sessionStorage.setItem(ACCOUNT_DELETED_NOTICE, "1");
          location.reload();
          return null;
        }
        signOutLocally(error.message);
        showNotice(error.message, { error: true, area: "appNotice" });
      } else if (error instanceof TypeError) {
        // fetch lanza TypeError sin conexión o con el servidor apagado.
        syncMessage = "Sin conexión con el servidor. Se reintentará.";
      } else {
        syncMessage = error.message || "No se pudo sincronizar. Se reintentará.";
      }
      return null;
    } finally {
      syncRunning = null;
      renderAccount();
    }
  })();
  return syncRunning;
}

// Tras guardar algo, sube en unos segundos (agrupa varios cambios seguidos).
function scheduleSync() {
  if (!account) return;
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(runSync, 3000);
}

$("changePasswordForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("changePasswordBtn");
  button.disabled = true;
  try {
    await sync.changePassword(API_BASE, account, $("currentPassword").value, $("newPassword").value);
    event.target.reset();
    event.target.closest("details").open = false;
    showNotice("Contraseña cambiada. En tus otros móviles tendrás que entrar con la nueva.", { area: "appNotice" });
  } catch (error) {
    if (error instanceof sync.AuthError) {
      signOutLocally("Tu sesión ha caducado. Vuelve a entrar.");
    } else {
      showNotice(error.message || "Sin conexión. Prueba otra vez con internet.", { error: true, area: "appNotice" });
    }
  } finally {
    button.disabled = false;
  }
});

$("accountForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const mode = event.submitter?.value === "register" ? "register" : "login";
  const email = $("accountEmail").value.trim();
  const password = $("accountPassword").value;
  const buttons = [$("accountLoginBtn"), $("accountRegisterBtn")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    account = await sync.authenticate(API_BASE, mode, email, password);
    account.isAdmin = (await sync.fetchIsAdmin(API_BASE, account)) ?? false;
    sync.saveAccount(localStorage, account);
    renderSettings();
    $("accountPassword").value = "";
    syncMessage = "";
    showNotice(
      mode === "register" ? "Cuenta creada. Subiendo tus datos…" : "Sesión iniciada. Sincronizando…",
      { area: "appNotice" },
    );
    const report = await runSync();
    if (report) {
      showNotice(
        `Listo: ${report.uploaded} subidos y ${report.downloaded} recuperados de tu cuenta.`,
        { area: "appNotice" },
      );
    }
  } catch (error) {
    showNotice(error.message, { error: true, area: "appNotice" });
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
    renderAccount();
  }
});

$("syncNowBtn").addEventListener("click", runSync);

$("logoutBtn").addEventListener("click", async () => {
  const pending = sync.countPending(state, sync.loadMarks(localStorage, account.userId));
  const confirmed = await confirmDialog(
    (pending ? `Hay ${changesLabel(pending)} sin subir: quedará${pending === 1 ? "" : "n"} solo en este móvil. ` : "")
      + "Tus datos no se borran del móvil. ¿Cerrar sesión?",
    { title: "Cerrar sesión", confirmLabel: "Cerrar sesión" },
  );
  if (!confirmed) return;
  await sync.logout(API_BASE, account);
  signOutLocally("");
});

const ACCOUNT_DELETED_NOTICE = "aurum-fit-account-deleted";
if (sessionStorage.getItem(ACCOUNT_DELETED_NOTICE)) {
  sessionStorage.removeItem(ACCOUNT_DELETED_NOTICE);
  showNotice("Tu cuenta ha sido eliminada y se han borrado sus datos de este móvil.", { error: true, area: "appNotice" });
}

window.addEventListener("online", runSync);

// Al abrir, se vuelve a preguntar si la cuenta es la maestra (por si cambió en
// el servidor). Sin conexión se queda lo que había guardado.
if (account) {
  sync.fetchIsAdmin(API_BASE, account).then((isAdmin) => {
    if (isAdmin === null || !account || isAdmin === account.isAdmin) return;
    account.isAdmin = isAdmin;
    sync.saveAccount(localStorage, account);
    renderSettings();
  });
}

// --- Buzón de sugerencias -----------------------------------------------------
const FEEDBACK_KINDS = { idea: "Idea", bug: "Fallo", other: "Otra" };

async function renderFeedbackInbox() {
  const items = account ? await sync.loadFeedback(API_BASE, account) : null;
  $("feedbackInbox").hidden = !items;
  if (!items) return;
  const pending = items.filter((item) => !item.done).length;
  $("feedbackInboxCount").textContent = `${pending} sin revisar`;
  const list = $("feedbackList");
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "muted";
    empty.textContent = "Todavía no ha llegado ninguna.";
    list.append(empty);
  }
  for (const item of items) {
    const row = document.createElement("li");
    row.className = "feedback-item";
    row.classList.toggle("is-done", item.done);
    const meta = document.createElement("small");
    const date = new Date(`${item.created_at}Z`).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
    meta.textContent = `${FEEDBACK_KINDS[item.kind] ?? item.kind} · ${item.email ?? "Sin cuenta"} · ${date}`;
    const text = document.createElement("p");
    // Como texto plano: el mensaje lo escribe cualquiera (ver sync.test.js).
    text.textContent = item.message;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "button button-quiet";
    toggle.textContent = item.done ? "Reabrir" : "Hecho";
    toggle.addEventListener("click", async () => {
      await sync.toggleFeedbackDone(API_BASE, account, item.id);
      renderFeedbackInbox();
    });
    row.append(meta, text, toggle);
    list.append(row);
  }
}

$("feedbackForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = $("feedbackMessage").value.trim();
  if (message.length < 3) {
    showNotice("Escribe un poco más antes de enviar.", { error: true, area: "appNotice" });
    return;
  }
  $("feedbackSendBtn").disabled = true;
  try {
    await sync.sendFeedback(API_BASE, account, $("feedbackKind").value, message);
    $("feedbackMessage").value = "";
    showNotice("¡Gracias! Sugerencia enviada.", { area: "appNotice" });
    renderFeedbackInbox();
  } catch (error) {
    // El texto se queda en el cuadro para poder reenviarlo.
    showNotice(error.message, { error: true, area: "appNotice" });
  } finally {
    $("feedbackSendBtn").disabled = false;
  }
});

document.querySelector('[data-open-settings="feedback"]').addEventListener("click", renderFeedbackInbox);

// --- Cuentas (solo cuenta maestra) ---------------------------------------------
const shortDate = (iso) => (iso
  ? new Date(`${iso}Z`).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" })
  : "Nunca");

function adminStat(label, value) {
  const stat = document.createElement("div");
  const term = document.createElement("span");
  term.textContent = label;
  const data = document.createElement("strong");
  data.textContent = value;
  stat.append(term, data);
  return stat;
}

// La provisional se enseña en grande y con botón de copiar: hay que pasarla a
// mano y no puede haber dudas entre letras.
function showTemporaryPassword(box, email, password) {
  box.replaceChildren();
  const label = document.createElement("span");
  label.className = "eyebrow";
  label.textContent = "Contraseña provisional";
  const value = document.createElement("code");
  value.textContent = password;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "button button-accent";
  copy.textContent = "Copiar";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(password);
      copy.textContent = "Copiada";
    } catch {
      showNotice("No se pudo copiar. Selecciónala y cópiala a mano.", { error: true, area: "appNotice" });
    }
  });
  const help = document.createElement("small");
  help.textContent = `Pásasela a ${email} por privado. Al entrar, que la cambie en Ajustes > Cuenta y copia.`;
  const row = document.createElement("div");
  row.className = "temp-password-row";
  row.append(value, copy);
  box.append(label, row, help);
  box.hidden = false;
}

async function renderAdminUsers() {
  const list = $("adminUsersList");
  list.replaceChildren();
  let users;
  try {
    users = await sync.loadUsers(API_BASE, account);
  } catch (error) {
    showNotice(error.message, { error: true, area: "appNotice" });
    return;
  }
  const others = users.filter((user) => !user.is_admin).length;
  $("adminUsersCount").textContent = `${others} ${others === 1 ? "usuario" : "usuarios"}`;
  for (const user of users) {
    const row = document.createElement("li");
    row.className = `admin-user${user.is_admin ? " is-master" : ""}`;

    const head = document.createElement("div");
    head.className = "admin-user-head";
    const email = document.createElement("strong");
    email.textContent = user.email;
    const badge = document.createElement("span");
    badge.className = "status-badge";
    badge.textContent = user.is_admin ? "Cuenta maestra" : "Usuario";
    head.append(email, badge);

    const stats = document.createElement("div");
    stats.className = "admin-user-stats";
    stats.append(
      adminStat("Sesiones", String(user.sessions)),
      adminStat("Rutinas", String(user.routines)),
      adminStat("Última subida", shortDate(user.last_upload)),
    );
    const since = document.createElement("small");
    since.textContent = `Alta el ${shortDate(user.created_at)}`;
    row.append(head, stats, since);

    // A la propia cuenta maestra no se le ofrece resetear: te echaría a ti.
    if (!user.is_admin) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-secondary admin-user-reset";
      button.textContent = "Resetear contraseña";
      const temporary = document.createElement("div");
      temporary.className = "temp-password";
      temporary.hidden = true;
      button.addEventListener("click", async () => {
        const confirmed = await confirmDialog(
          `Se creará una contraseña provisional para ${user.email} y se cerrará su sesión en todos sus móviles. `
            + "Sus datos no se tocan. ¿Resetear?",
          { title: "Resetear contraseña", confirmLabel: "Resetear" },
        );
        if (!confirmed) return;
        button.disabled = true;
        try {
          showTemporaryPassword(temporary, user.email, await sync.resetPassword(API_BASE, account, user.id));
        } catch (error) {
          showNotice(error.message, { error: true, area: "appNotice" });
        } finally {
          button.disabled = false;
        }
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button-danger admin-user-reset";
      remove.textContent = "Borrar cuenta";
      remove.addEventListener("click", async () => {
        const confirmed = await confirmDialog(
          `Se borrará la cuenta ${user.email} y todo lo que tiene en el servidor: `
            + `${user.sessions} ${user.sessions === 1 ? "sesión" : "sesiones"} y `
            + `${user.routines} ${user.routines === 1 ? "rutina" : "rutinas"}. `
            + "Además, la próxima vez que abra la app con internet se borrará todo lo de su móvil. "
            + "No se puede deshacer. ¿Borrar?",
          { title: "Borrar cuenta", confirmLabel: "Borrar cuenta", danger: true },
        );
        if (!confirmed) return;
        remove.disabled = true;
        try {
          await sync.deleteUser(API_BASE, account, user.id);
          showNotice(`Cuenta ${user.email} borrada.`, { area: "appNotice" });
          await renderAdminUsers();
        } catch (error) {
          remove.disabled = false;
          showNotice(error.message, { error: true, area: "appNotice" });
        }
      });
      row.append(button, temporary, remove);
    }
    list.append(row);
  }
}

$("adminUsersRow").addEventListener("click", renderAdminUsers);

render();
loadCatalog();

if (loadResult.notices.length) {
  showNotice(loadResult.notices.join(" "), {
    error: loadResult.persistenceAvailable === false,
    area: "appNotice",
  });
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  let reloadingForServiceWorker = false;
  const reportServiceWorkerUpdateFailure = (error) => {
    const networkFailure = ["TypeError", "NetworkError"].includes(error?.name);
    if (navigator.serviceWorker.controller && networkFailure) {
      fetch("service-worker.js", { cache: "no-store" })
        .then(() => console.error("No se pudo actualizar el service worker.", error))
        .catch(() => {});
      return;
    }
    console.error("No se pudo actualizar el service worker.", error);
  };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadingForServiceWorker) return;
    reloadingForServiceWorker = true;
    window.location.reload();
  });
  navigator.serviceWorker.register("service-worker.js")
    .then((registration) => registration.update())
    .catch(reportServiceWorkerUpdateFailure);
}
runSync();
