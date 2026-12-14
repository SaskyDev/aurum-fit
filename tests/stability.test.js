import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const serviceWorkerSource = fs.readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");
const shellVersion = serviceWorkerSource.match(/const SHELL_VERSION = "(\d+)";/)[1];
const shellAssetCount = serviceWorkerSource
  .slice(serviceWorkerSource.indexOf("const SHELL_ASSETS"), serviceWorkerSource.indexOf("const OPTIONAL_ASSETS"))
  .match(/\.\//g).length;

function loadServiceWorker({ oldCaches = [], failingAssets = [] } = {}) {
  const source = fs.readFileSync(new URL("../service-worker.js", import.meta.url), "utf8");
  const listeners = {};
  const opened = [];
  const deleted = [];
  const puts = [];
  const fetched = [];
  const legacyCacheHits = [];
  const navigations = [];
  const cache = {
    addAll: async (assets) => { opened.push({ name: "assets", assets }); },
    put: async (request, response) => { puts.push({ request, response }); },
  };
  const caches = {
    open: async (name) => {
      opened.push({ name });
      return cache;
    },
    keys: async () => oldCaches,
    delete: async (name) => { deleted.push(name); return true; },
    match: async () => undefined,
  };
  class FakeRequest {
    constructor(request, options = {}) {
      if (typeof request === "string") this.url = request;
      else Object.assign(this, request);
      Object.assign(this, options);
    }
  }
  const legacyWorker = {
    active: true,
    cache: new Map([
      ["./", "v9"],
      ["./index.html", "v9"],
      ["./styles.css?v=10", "v9"],
      ["./app.js?v=10", "v9"],
      ["./core.js?v=10", "v9"],
      ["./data/exercises.es.json", "v9"],
    ]),
    intercept(request) {
      if (!this.active) return null;
      const responseVersion = this.cache.get(request.url);
      if (!responseVersion) return null;
      legacyCacheHits.push(request.url);
      return {
        ok: true,
        version: responseVersion,
        clone() { return this; },
      };
    },
  };
  const fetch = async (request) => {
    fetched.push(request);
    const url = String(request.url ?? "");
    if (failingAssets.some((asset) => url.includes(asset))) {
      return { ok: false, status: 404, clone() { return this; } };
    }
    const intercepted = legacyWorker.intercept(request);
    if (intercepted) return intercepted;
    const currentShell = request.mode === "navigate"
      || request.destination === "document"
      || url === "./"
      || url.includes(`?v=${shellVersion}`);
    return {
      ok: true,
      version: currentShell ? `v${shellVersion}` : "v9",
      clone() { return this; },
    };
  };
  const context = {
    caches,
    fetch,
    Request: FakeRequest,
    self: {
      addEventListener: (name, handler) => { listeners[name] = handler; },
      clients: {
        claim: async () => { legacyWorker.active = false; },
        matchAll: async () => [{
          url: "http://localhost:8000/",
          navigate: async (url) => { navigations.push(url); },
        }],
      },
      skipWaiting: async () => {},
    },
  };
  vm.runInNewContext(source, context);
  return { listeners, opened, deleted, puts, fetched, legacyCacheHits, legacyWorker, navigations };
}

test("actualiza desde una caché antigua y precarga un shell coherente", async () => {
  const worker = loadServiceWorker({ oldCaches: ["aurum-fit-shell-v1", "aurum-fit-shell-v9"] });
  let activation;
  worker.listeners.activate({ waitUntil: (promise) => { activation = promise; } });
  await activation;
  assert.deepEqual(worker.deleted, ["aurum-fit-shell-v1", "aurum-fit-shell-v9"]);
  assert.deepEqual(worker.navigations, ["http://localhost:8000/"]);

  let installation;
  worker.listeners.install({ waitUntil: (promise) => { installation = promise; } });
  await installation;
  assert.equal(worker.fetched.length, shellAssetCount + 1, "el shell más el catálogo opcional");
  assert.ok(worker.fetched.every((request) => request.url.includes(`?v=${shellVersion}`)));
  assert.deepEqual(worker.legacyCacheHits, []);
  assert.ok(worker.puts.every(({ response }) => response.version === `v${shellVersion}`));
});

test("la navegación antigua converge a la versión actual tras reclamar el cliente", async () => {
  const worker = loadServiceWorker({ oldCaches: ["aurum-fit-shell-v9"] });
  const oldResponse = worker.legacyWorker.intercept({ url: "./" });
  assert.equal(oldResponse.version, "v9");

  let activation;
  worker.listeners.activate({ waitUntil: (promise) => { activation = promise; } });
  await activation;

  let responsePromise;
  worker.listeners.fetch({
    request: { method: "GET", mode: "navigate", destination: "document", url: "./" },
    respondWith: (promise) => { responsePromise = promise; },
  });
  const response = await responsePromise;
  assert.equal(response.version, `v${shellVersion}`);
  assert.deepEqual(worker.navigations, ["http://localhost:8000/"]);
});
test("prioriza la red para documentos y actualiza la caché activa", async () => {
  const worker = loadServiceWorker();
  let responsePromise;
  worker.listeners.fetch({
    request: { method: "GET", mode: "navigate", destination: "document" },
    respondWith: (promise) => { responsePromise = promise; },
  });
  const response = await responsePromise;
  assert.equal(response.ok, true);
  assert.equal(worker.puts.length, 1);
});

test("la instalación offline exige el shell pero tolera un catálogo caído", async () => {
  const conCatalogoCaido = loadServiceWorker({ failingAssets: ["exercises.es.json"] });
  let instalacion;
  conCatalogoCaido.listeners.install({ waitUntil: (promise) => { instalacion = promise; } });
  await instalacion;

  const cacheado = conCatalogoCaido.puts.map(({ request }) => String(request));
  assert.equal(cacheado.length, shellAssetCount);
  assert.ok(cacheado.every((url) => url.includes(`?v=${shellVersion}`)));
  assert.ok(!cacheado.some((url) => url.includes("exercises.es.json")));
  assert.ok(cacheado.some((url) => url.includes("index.html")));

  const conShellCaido = loadServiceWorker({ failingAssets: ["app.js"] });
  let instalacionFallida;
  conShellCaido.listeners.install({ waitUntil: (promise) => { instalacionFallida = promise; } });
  await assert.rejects(instalacionFallida, /No se pudo precargar/);
});

test("la versión de caché está sincronizada en todo el shell", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const htmlVersions = [...html.matchAll(/\?v=(\d+)/g)].map((match) => match[1]);
  const appVersions = [...app.matchAll(/\?v=(\d+)/g)].map((match) => match[1]);

  // Se comprueba que todas coincidan, no cuántas hay: añadir un recurso
  // versionado es normal, servir dos versiones a la vez no.
  assert.ok(htmlVersions.length >= 4, "index.html perdió referencias versionadas");
  assert.ok(appVersions.length >= 2, "app.js perdió referencias versionadas");
  assert.ok([...htmlVersions, ...appVersions].every((version) => version === shellVersion));
});

test("las confirmaciones usan un diálogo accesible propio y no window.confirm", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const styles = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.doesNotMatch(app, /window\.confirm\(/);
  assert.match(app, /function confirmDialog\(message, \{/);
  assert.match(app, /box\.setAttribute\("role", "alertdialog"\)/);
  assert.match(app, /box\.setAttribute\("aria-modal", "true"\)/);
  assert.match(app, /box\.setAttribute\("aria-labelledby", titleId\)/);
  assert.match(app, /if \(event\.key === "Escape"\)/);
  assert.match(app, /const focusable = \[cancelBtn, confirmBtn\]/);
  assert.match(app, /previouslyFocused instanceof HTMLElement\) previouslyFocused\.focus\(\)/);
  assert.match(styles, /\.dialog-overlay \{/);
  assert.match(styles, /\.overlay-open \{ overflow: hidden; \}/);

  const confirmaciones = app.match(/await confirmDialog\(/g) ?? [];
  // La eliminación global y descartar un borrador son acciones destructivas.
  // Cerrar sesión avisa si quedan cambios sin subir a la cuenta.
  assert.equal(confirmaciones.length, 14);
  assert.match(app, /title: "Descartar borrador"/);
  assert.match(app, /title: "Cerrar sesión"/);
  assert.match(app, /title: "Resetear contraseña"/);
  assert.match(app, /title: "Borrar cuenta", confirmLabel: "Borrar cuenta", danger: true/);
});

test("el catálogo avisa de los ejercicios sin revisión profesional", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const styles = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(app, /entry\.reviewStatus === "pending_professional_review"/);
  assert.match(app, /"catalog-review-pending", "Sin revisión profesional todavía"/);
  assert.match(styles, /\.catalog-card \.catalog-review-pending \{/);

  // El matiz del origen se perdió una vez al rehacer la cabecera del ejercicio:
  // quedó "Catálogo auditado" a secas, y encima pintado en mayúsculas y color
  // de acento, o sea afirmando más justo después de perder la reserva.
  assert.match(app, /"Catálogo auditado · revisión pendiente"/);
  assert.doesNotMatch(app, /"Catálogo auditado"/);

  // El botón Guía enseña las instrucciones del dataset. Bajo ese nombre ganan
  // autoridad, así que llevan el mismo descargo que en el catálogo, y no se
  // llaman "verificadas" cuando nadie las ha verificado.
  const guia = app.slice(app.indexOf("function openExerciseGuide"), app.indexOf("function openSessionNoteSheet"));
  assert.match(guia, /Texto del dataset pendiente de revisión profesional\. No es consejo médico\./);
  assert.doesNotMatch(app, /guía verificada/);
});

test("el detalle por zona nombra los ejercicios y se puede tocar", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

  // El número dice cuánto; el ejercicio dice de dónde viene, que es lo que
  // permite decidir qué cambiar. Los datos ya venían de computeMuscleVolume.
  assert.match(app, /detalle\.className = "muscle-row-exercises"/);
  assert.match(css, /\.muscle-exercise-list \{/);

  // Directo e implicación van en grupos separados con su título. Mezclados,
  // dos ejercicios con el mismo número parecían aportar lo mismo a la zona.
  assert.match(app, /\[\["direct", "Trabajo directo"\], \["secondary", "Con implicación"\]\]/);
  assert.match(app, /ejercicios\.filter\(\(ejercicio\) => ejercicio\.kind === kind\)/);
  assert.match(app, /if \(!grupo\.length\) return;/, "un grupo vacío no puede dejar un título suelto");

  // Y van plegados, una zona cada vez: abiertos todos a la vez eran cuarenta
  // líneas seguidas y la tabla dejaba de poderse recorrer.
  assert.match(app, /let openMuscleZone = null;/);
  assert.match(app, /detalle\.hidden = openMuscleZone !== region\.id;/);
  assert.match(app, /openMuscleZone = openMuscleZone === region\.id \? null : region\.id;/);
  assert.match(app, /toggle\.setAttribute\("aria-expanded", String\(openMuscleZone === region\.id\)\)/);
  assert.match(app, /toggle\.setAttribute\("aria-controls", detalleId\)/);

  // El summary era un <details> pelado, sin una sola regla de estilo: se leía
  // como texto muerto. Ahora es un control con objetivo táctil de 44 px.
  // Una sola regla para el summary, no una nueva encima de la vieja, o la
  // comprobación mira un bloque y el navegador aplica otro: así fue como bajar
  // la altura a 20px no ponía nada en rojo.
  const reglasSummary = css.match(/\.muscle-map-detail > summary \{[^}]*\}/g) ?? [];
  assert.equal(reglasSummary.length, 1, "hay dos reglas para el mismo summary");
  assert.match(reglasSummary[0], /min-height: 44px;/, "el control de detalle perdió su objetivo táctil");
  assert.match(reglasSummary[0], /border: 1px solid rgba\(var\(--accent-rgb\)/, "y su peso visual: en gris apagado parecía un pie de tabla");
  assert.match(html, /Ver detalle por zona/);

  // Y la figura se cambia donde se usa, no a cuatro toques en Ajustes. Escribe
  // la MISMA preferencia: si fuese otra, las dos pantallas se contradirían.
  assert.match(html, /data-map-figure="male"/);
  assert.match(html, /data-map-figure="female"/);
  assert.match(app, /next\.owner\.preferences\.mapFigure = button\.dataset\.mapFigure === "female" \? "female" : "male"/);
  assert.match(app, /button\.setAttribute\("aria-pressed", String\(button\.dataset\.mapFigure === figuraActual\)\)/);
});

test("la leyenda del mapa dice hacia dónde crece la escala", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  // La intuición de "más oscuro = más trabajo" vale en tema claro y se invierte
  // en oscuro por fuerza: allí el "sin trabajo" está pegado al suelo de
  // luminosidad (0.282 contra 0.217 de la tarjeta) y solo queda subir. Con
  // cuatro muestras sueltas había que leer los números para saber la dirección;
  // en una barra continua con extremos rotulados se ve.
  assert.match(app, /escala\.append\(createElement\("small", "muscle-legend-end", "menos"\)\)/);
  assert.match(app, /escala\.append\(createElement\("small", "muscle-legend-end", "más"\)\)/);
  assert.match(app, /const barra = createElement\("span", "muscle-legend-bar"\)/);
  assert.match(css, /\.muscle-legend-bar \{[^}]*overflow: hidden;/);

  // Cada tramo lleva la tinta que se lee sobre SU color, no una por tema: el
  // cobre y el ámbar son de luminosidad media y piden lados distintos. Con una
  // sola tinta por tema el cobre se quedaba en 3,04:1.
  assert.match(css, /:root:not\(\[data-theme="light"\]\) \.muscle-legend-step\.intensity-low \{ color: #ffffff; \}/);
  assert.match(css, /:root\[data-theme="light"\] \.muscle-legend-step\.intensity-medium,\s*\n:root\[data-theme="light"\] \.muscle-legend-step\.intensity-high \{ color: #ffffff; \}/);
});

test("el mapa no inventa color: la trama, el tramo y el trazo compartido", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  // Una zona con implicación pero sin trabajo directo NO se pinta con la escala
  // de color: se marca con trama. Colorearla diría que la has entrenado.
  assert.match(app, /const onlySecondary = intensity === "none" && secondarySets > 0;/);
  assert.match(app, /if \(onlySecondary\) group\.style\.fill = `url\(#\$\{hatchId\}\)`;/);
  assert.match(css, /\.muscle-hatch-line \{/);

  // Los abductores comparten trazo con el glúteo porque el glúteo medio ES el
  // abductor de cadera. Al compartir forma manda la región con más volumen
  // directo, así que el dibujo puede enseñar los abductores "trabajados" con 0
  // series propias. No es un invento —es el mismo músculo— pero el título del
  // grupo tiene que seguir declarando los números de CADA región por separado,
  // que es lo único que impide que el mapa mienta.
  assert.match(app, /const REGION_SHARED_SHAPE = \{ abductors: "glutes" \};/);
  assert.match(app, /el glúteo medio es\s*\n\/\/ precisamente el abductor de la cadera/);
  const titulo = app.slice(app.indexOf("const title = document.createElementNS(SVG_NS, \"title\")"), app.indexOf("svg.appendChild(group)"));
  assert.match(titulo, /datos\s*\n\s*\.map\(/, "el título recorre TODAS las regiones del trazo, no solo la principal");
  assert.match(titulo, /\$\{item\.directSets\} series directas, \$\{item\.secondarySets\} con implicación/);

  // Y el resumen en texto nombra la región que manda, no la que va de paso.
  assert.match(app, /trabajados\.push\(`\$\{muscleRegionLabel\(principal\.regionId\)\} \(\$\{principal\.directSets\}\)`\)/);
});

test("el mapa muscular vive en el Diario con periodo propio y alternativa en texto", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  const diario = html.slice(html.indexOf('id="diario"'), html.indexOf('id="comida"'));
  assert.ok(diario.includes('id="muscleMapCard"'), "el mapa debe estar dentro del Diario");
  assert.match(html, /data-muscle-period="session"[\s\S]*data-muscle-period="week"[\s\S]*data-muscle-period="month"/);
  assert.match(html, /<button class="period-tab active" type="button" data-muscle-period="week"/);

  // El Diario y el mapa comparten la clase .period-tab: si el selector vuelve a
  // ser global, pulsar un periodo del mapa rompe el del Diario y al revés.
  assert.doesNotMatch(app, /querySelectorAll\("\.period-tab"\)/);
  assert.match(app, /querySelectorAll\("\[data-period\]"\)/);
  assert.match(app, /querySelectorAll\("\[data-muscle-period\]"\)/);

  // La escala de color deja dos tramos por debajo de 3:1 contra la superficie:
  // la tabla y la leyenda son el desahogo obligatorio, no un adorno.
  assert.ok(diario.includes('id="muscleMapRows"'), "falta la tabla por zona");
  assert.ok(diario.includes('id="muscleMapLegend"'), "falta la leyenda");
  assert.match(app, /svg\.setAttribute\(\s*"aria-label"/);
  assert.match(app, /No mide activación muscular ni sustituye una valoración profesional/);
});

test("la figura anatómica cubre las dos vistas y conserva su atribución", async () => {
  const { BODY_FIGURES } = await import("../body-paths.js");
  const notices = fs.readFileSync(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8");
  const source = fs.readFileSync(new URL("../body-paths.js", import.meta.url), "utf8");

  // La geometría es de terceros bajo MIT. La atribución es obligatoria: si
  // desaparece de THIRD_PARTY_NOTICES.md dejamos de cumplir la licencia.
  assert.match(notices, /MuscleMap/);
  assert.match(notices, /Melih Colpan/);
  assert.match(notices, /MIT/);
  assert.match(notices, /openGym/);
  assert.match(source, /MuscleMap.*Melih Colpan/s);

  ["male", "female"].forEach((figura) => {
    ["front", "back"].forEach((vista) => {
      const v = BODY_FIGURES[figura][vista];
      assert.match(v.viewBox, /^[\d\s.-]+$/, `viewBox inválido en ${figura}/${vista}`);
      assert.ok(v.inert.length, `${figura}/${vista} sin silueta`);
      assert.ok(Object.keys(v.regions).length >= 12, `${figura}/${vista} con pocas regiones`);
    });
  });

  // El dorsal y la espalda superior venían como una sola parte en la fuente y
  // para nosotros son dos regiones con 81 y 88 ejercicios principales.
  ["male", "female"].forEach((figura) => {
    const back = BODY_FIGURES[figura].back.regions;
    assert.ok(back.lats?.length, `faltan los dorsales en ${figura}`);
    assert.ok(back.upper_back?.length, `falta la espalda superior en ${figura}`);
  });

  ["chest", "abs", "quads", "biceps", "obliques", "serratus"].forEach((region) => {
    assert.ok(BODY_FIGURES.male.front.regions[region]?.length, `falta ${region} de frente`);
  });
  ["traps", "glutes", "hamstrings", "triceps", "lower_back", "calves"].forEach((region) => {
    assert.ok(BODY_FIGURES.male.back.regions[region]?.length, `falta ${region} de espaldas`);
  });
});

test("el shell precarga la figura y la app la importa", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(serviceWorkerSource, /body-paths\.js\?v=\$\{SHELL_VERSION\}/);
  assert.match(app, /import \{ BODY_FIGURES \} from "\.\/body-paths\.js\?v=\d+"/);
  // 92 KB de trazos no pueden quedar fuera de la instalación offline.
  assert.ok(
    serviceWorkerSource.indexOf("body-paths.js") < serviceWorkerSource.indexOf("OPTIONAL_ASSETS"),
    "la figura debe ser un recurso obligatorio del shell, no opcional",
  );
});

test("los músculos se guardan en el ejercicio y no se recalculan al pintar", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  // El historial tiene que leerse sin conexión y sin catálogo: si el mapa
  // cruzase contra el catálogo al renderizar, offline se quedaría en blanco.
  assert.match(app, /exercise\.muscles = muscles/);
  assert.match(app, /function backfillExerciseMuscles\(\)/);
  assert.match(app, /backfillExerciseMuscles\(\);/);
  assert.doesNotMatch(app, /computeMuscleVolume\(state, \{[^}]*catalog/);
});

test("el submit de serie conserva el bloqueo aunque renderice otro formulario", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /const pendingSetSubmissions = new Set\(\)/);
  assert.match(app, /pendingSetSubmissions\.has\(key\)/);
  assert.match(app, /const submissionKey = `\$\{session\.id\}:\$\{sessionExercise\.id\}:\$\{order\}`/);
  // Se comprueba que el bloqueo envuelve al commit entero, no el literal del
  // mensaje: el aviso pasó a darse después del commit, porque hasta que la
  // serie no está guardada no se sabe si superó un récord. Lo que no puede
  // cambiar es que runOnce siga recibiendo la clave.
  assert.match(app, /runOnce\(submit, \(\) => commit\([\s\S]*?, submissionKey\)/);
});

test("Importar deja el input fuera del foco y la actualización offline no silencia fallos online", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="importFile"[\s\S]*tabindex="-1"[\s\S]*aria-hidden="true"[\s\S]*hidden/);
  assert.match(app, /navigator\.serviceWorker\.controller && networkFailure/);
  assert.match(app, /fetch\("service-worker\.js", \{ cache: "no-store" \}\)/);
  assert.match(app, /console\.error\("No se pudo actualizar el service worker\./);
  assert.doesNotMatch(app, /swReloadKey/);
});

test("la navegación principal tiene tres destinos y Diario es el inicio", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const tabs = [...html.matchAll(/data-tab="([^"]+)"/g)].map((match) => match[1]);

  assert.deepEqual(tabs, ["entreno", "diario", "comida"]);
  assert.match(html, /<section id="diario" class="panel active">/);
  assert.match(app, /window\.location\.hash\.slice\(1\) \|\| "diario"/);
});

test("el catálogo espera una búsqueda y la sesión distingue los tres tipos de serie", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /No mostramos todo el catálogo de golpe/);
  assert.match(app, /\["effective", "Efectiva"\]/);
  assert.match(app, /\["approach", "Aproximación"\]/);
  assert.match(app, /\["warmup", "Calentamiento"\]/);
  assert.match(app, /openSetTypePicker/);
  assert.doesNotMatch(app, /placeholder: "(?:10|60|2)"/);
});

test("el catálogo reconoce variantes unilaterales en español", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const catalog = JSON.parse(fs.readFileSync(new URL("../data/exercises.es.json", import.meta.url), "utf8"));
  assert.match(app, /catalogDerivedAliases/);
  assert.match(app, /aliases\.push\("unilateral", "una mano", "un brazo"\)/);
  assert.match(app, /function translatedCatalogName/);
  assert.match(app, /entry\.nameOriginal/);
  assert.ok(catalog.exercises.some((exercise) => exercise.nameEs === "Remo unilateral con mancuerna"));
  assert.ok(catalog.exercises.some((exercise) => exercise.nameEs === "Jalón unilateral en polea"));
});

test("la interfaz limita el catálogo y mantiene el descanso fuera del ejercicio", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(app, /let catalogResultLimit = 4/);
  assert.match(app, /Ver todos \(\$\{matches\.length\.toLocaleString/);
  assert.match(app, /function renderCompactRestBar/);
  assert.match(app, /document\.querySelectorAll\("\.session-exercise\[open\]"\)/);
  assert.match(app, /compact-rest-action/);
  assert.match(css, /\.compact-rest-bar/);
  assert.doesNotMatch(html, /id="restTimerDisplay"/);
  assert.match(app, /createExerciseQuickAction\("Cambiar", "swap", "change"/);
  assert.match(app, /sessionExercise\.status === "skipped" \? "Incluir" : "Hoy no"/);
  assert.doesNotMatch(app, /"Sustituir solo hoy"|"Omitir hoy"/);
});

test("Diario, limpieza de demostración, etiquetas y ajustes tienen una base visible y separada", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /id="weeklyRingValue"/);
  assert.match(html, /id="dashboardWorkoutExercises"/);
  assert.match(html, /id="labelPhoto"[^>]*capture="environment"/);
  assert.match(html, /id="ajustes" class="panel settings-panel"/);
  assert.match(html, /id="loadDemoDataBtn"/);
  assert.match(html, /id="removeDemoDataBtn"/);
  assert.match(html, /id="settingsPageTitle"/);
  assert.match(html, /data-open-settings="profile"/);
  assert.match(html, /data-open-settings="data"/);
  assert.match(html, /class="tab-liquid-indicator"[^>]*aria-hidden="true"/);
  assert.match(html, /data-tab="diario" aria-current="page"/);
  assert.match(html, /name="appearanceMode" value="system"/);
  assert.match(html, /name="appearanceMode" value="dark"/);
  assert.match(html, /name="appearanceMode" value="light"/);
  assert.doesNotMatch(html, /class="settings-back-row"/);
  assert.match(app, /seedDemoData\(next/);
  assert.match(app, /removeDemoData\(next\)/);
  assert.match(app, /settingsView === "menu"[\s\S]*showTab\("diario"\)/);
  assert.match(app, /cleanupPublishedData\(cleaned\)/);
  assert.match(app, /matchMedia\("\(prefers-color-scheme: dark\)"\)/);
  assert.match(app, /root\.dataset\.theme = resolvedTheme/);
  assert.match(app, /setAttribute\("aria-current", "page"\)/);
  assert.match(css, /\.tab-liquid-indicator/);
  assert.match(css, /data-theme="light"/);
  assert.match(css, /width: min\(430px, calc\(100% - 32px\)\)/);
  assert.match(css, /:root\[data-theme="light"\] \.surface\.color-panel/);
  assert.match(css, /:root\[data-theme="light"\] \.tab\.active[\s\S]*color: var\(--on-accent\)/);
  assert.match(css, /@keyframes nav-liquid-travel/);
  assert.match(css, /@keyframes nav-icon-pop/);
  assert.match(app, /--previous-tab-index/);
  assert.match(app, /--nav-direction/);
  assert.doesNotMatch(html, /id="loadDemoBtn"|id="removeDemoBtn"|id="demoBadge"/);
});

test("Entrenamiento prioriza rutinas y deja sesión libre e historial fuera del flujo principal", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const routinePosition = html.indexOf('id="routineManager"');
  const freePosition = html.indexOf('id="startFreeSessionBtn"');
  assert.ok(routinePosition >= 0 && freePosition > routinePosition);
  assert.match(html, /id="activeSessionResume"/);
  assert.match(html, /id="continueSessionBtn"/);
  assert.match(html, /id="discardSessionFromRoutinesBtn"/);
  assert.match(html, /id="discardSessionBtn"/);
  assert.match(html, /id="backToRoutinesBtn"/);
  assert.doesNotMatch(html, /id="completedSessionList"/);
  assert.doesNotMatch(html, /id="exerciseHistory"/);
  assert.match(app, /let trainingView = "routines"/);
  assert.doesNotMatch(app, /setAttribute\("aria-label", "Series previstas"\)/);
  assert.match(app, /discardSession\(next, active\.id\)/);
  assert.match(app, /\$\("routineManager"\)\.hidden = trainingView !== "routines"/);
  assert.match(html, /Crear entrenamiento diferente/);
  assert.doesNotMatch(html, /Añadir día de entrenamiento/);
});

test("el anillo calcula cumplimiento diario y calorías no reutiliza el texto de proteína", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="dailyGoalCount">0 de 0 objetivos/);
  assert.match(html, /class="exercise-picker-summary"/);
  assert.ok(html.indexOf('id="sessionExerciseList"') < html.indexOf('class="exercise-picker surface"'));
  assert.match(app, /const dailyGoalRatios = \[/);
  assert.match(app, /function sessionMatchesScheduledDay/);
  assert.match(app, /suggested \? \(completedScheduledSession \? 1 : 0\) : null/);
  assert.match(app, /\$\("weeklyRingValue"\)\.textContent = `\$\{dailyProgress\}%`/);
  assert.match(app, /Quedan \$\{remainingCalories\.toLocaleString/);
  assert.doesNotMatch(app, /dashboardNutritionDetail"\)\.textContent = `\$\{selectedTotals\.protein/);
});

test("la nueva estructura separa Rutinas, Entrenamiento y el detalle completo del Diario", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.doesNotMatch(html, /class="topbar"/);
  assert.match(html, /data-tab="entreno"[\s\S]*Rutinas/);
  assert.match(html, /id="routineDetailBackBtn"[\s\S]*aria-label="Volver a rutinas"/);
  assert.match(html, /id="dailyDetailPanel"[\s\S]*Resumen completo/);
  assert.match(app, /openDailyDetail\(date\)/);
  assert.match(app, /startSessionFromRoutineDay\(next, selected\.routineId, selected\.routineDayId/);
});

test("los días son reversibles y cada ejercicio conserva vistas con acciones compactas", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(app, /setRoutineDayWeekdays\(next, routine\.id, routineDay\.id, updated\)/);
  assert.match(app, /const allowDuplicate = !sessionExercise\.routineExerciseId/);
  assert.match(app, /\["history", "Historial"\]/);
  assert.match(app, /\["current", "Actual"\]/);
  assert.match(app, /\["progress", "Progreso"\]/);
  assert.match(app, /createLastReferenceCard/);
  assert.match(app, /reference-list/);
  assert.match(app, /attachSetSwipe/);
  assert.match(app, /set-swipe-duplicate/);
  assert.match(app, /set-swipe-delete/);
  assert.match(app, /label: "RIR", value: workoutSet\.rir, min: 0, max: 5/);
  assert.match(app, /openSetTypePicker/);
  assert.match(app, /setInputHints/);
  assert.match(app, /step: 0\.25/);
  assert.match(app, /compact-set-form/);
  assert.match(app, /compact-set-row-content/);
  assert.match(app, /set-row-keyboard-action/);
  assert.doesNotMatch(app, /Aún no hay series registradas/);
  assert.match(app, /exercise-reference-pair/);
  assert.match(app, /chart-legend exercise-chart-legend/);
  assert.match(app, /Todas tus sesiones anteriores, sin modificar el histórico/);
  assert.match(app, /Mejor serie efectiva de cada entrenamiento/);
  assert.doesNotMatch(app, /placeholder: "RIR|placeholder: "Reps|placeholder: "10"|placeholder: "2"/);
  assert.match(css, /\.reference-card/);
  assert.match(css, /\.set-row-content/);
  assert.match(css, /\.load-stepper/);
  assert.match(css, /\.set-form input::placeholder/);
  assert.match(css, /\.set-type-option:has\(input:checked\)/);
  assert.match(css, /\.set-form \{[\s\S]*grid-template-columns: 36px minmax\(70px, 1\.05fr\)/);
  assert.match(css, /\.set-form input,[\s\S]*min-width: 0/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.set-form-headings \{[\s\S]*display: none/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.set-type-field \{[\s\S]*grid-column: 1 \/ -1/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.set-cell::before/);
  assert.match(app, /button\.dataset\.action === "continue"/);
  assert.match(app, /Ver entrenamiento completado/);
});

test("Rutinas adopta tarjetas tipo workout moderno con grupos musculares y menús compactos", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /id="routineSpotlight"/);
  assert.match(app, /function routineTheme/);
  assert.match(app, /createMuscleIcon/);
  assert.match(app, /group: "lower"/);
  assert.match(app, /group: "push"/);
  assert.match(app, /group: "pull"/);
  assert.match(app, /routineSpotlight/);
  assert.match(css, /\.routine-spotlight/);
  assert.match(css, /\.routine-theme-lower/);
  assert.match(css, /\.muscle-icon/);
  assert.match(css, /\.exercise-exception-menu[\s\S]*max-width: min\(230px, 100%\)/);
  assert.match(css, /\.set-form-number[\s\S]*width: clamp/);
});

test("Rutinas separa calendario y biblioteca con próximos entrenos coloreados", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /data-routine-planner-view="calendar"/);
  assert.match(html, /data-routine-planner-view="library"/);
  assert.match(html, /id="routineCalendarView"/);
  assert.match(html, /id="routineLibraryView"/);
  assert.match(html, /id="routineCalendarGrid"/);
  assert.match(html, /id="upcomingWorkoutList"/);
  assert.match(html, /id="plannedWorkoutPanel"/);
  assert.match(app, /let routinePlannerView = "calendar"/);
  assert.match(app, /function renderRoutineCalendar/);
  assert.match(app, /function upcomingScheduledWorkouts/);
  assert.match(app, /function openPlannedWorkout/);
  assert.match(app, /routinePlannerView = button\.dataset\.routinePlannerView/);
  assert.match(css, /\.routine-planner-tabs/);
  assert.match(css, /\.routine-calendar-grid/);
  assert.match(css, /\.upcoming-workout-card/);
  assert.match(css, /\.planned-workout-panel/);
  assert.match(css, /\.status-dot-completed/);
});

test("Calendario y sesión activa tienen estados visuales temporales y duración total", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /id="activeSessionElapsed"/);
  assert.match(html, /planned-open-button/);
  assert.match(html, /assets\/icons\.svg#calendar/);
  assert.match(app, /const noticeTimers = new Map\(\)/);
  assert.match(app, /window\.setTimeout\(\(\) => \{/);
  assert.match(app, /function formatWorkoutDuration/);
  assert.match(app, /function sessionElapsedSeconds/);
  assert.match(app, /session\.durationSeconds/);
  assert.match(app, /routine-theme-\$\{theme\.group\}/);
  assert.match(css, /\.routine-calendar[\s\S]*border-color: var\(--canvas\)/);
  assert.match(css, /\.status-dot-planned[\s\S]*var\(--routine-accent, var\(--accent\)\)/);
  assert.match(css, /\.planned-open-button[\s\S]*width: min\(100%, 360px\)/);
  assert.match(css, /\.session-elapsed/);
  assert.match(css, /@keyframes toast-in/);
});

test("rutinas, calendario y paneles usan color contextual sin sombras decorativas", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /name="routineAccentColor"/);
  assert.match(html, /id="selectedRoutineColorEditor"/);
  assert.match(html, /planned-extra-button/);
  assert.match(app, /function routineAccentName/);
  assert.match(app, /setRoutineAccentColor/);
  assert.match(app, /sessionsInDiaryPeriod/);
  assert.match(css, /\.status-dot \{[\s\S]*box-shadow: none/);
  assert.match(css, /\.routine-accent-red/);
  assert.match(css, /\.routine-accent-blue/);
  assert.match(css, /\.color-panel-orange/);
  assert.match(css, /\.color-panel-violet/);
  assert.match(css, /\.planned-extra-button/);
});

test("la navegación y los colores se mantienen minimalistas y coherentes entre pantallas", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /minimal-icon-button bare-arrow-button/);
  assert.match(html, /planned-move-button[\s\S]*<rect[\s\S]*<path/);
  assert.match(html, /<details id="selectedRoutineColorEditor"/);
  assert.doesNotMatch(html, /<fieldset id="selectedRoutineColorPicker"/);
  assert.match(app, /function routineForSession/);
  assert.match(app, /applyRoutineVisualClasses\(\$\("activeSessionPanel"\), activeRoutine\)/);
  assert.match(app, /createElement\("strong", "", routine\.name\)/);
  assert.doesNotMatch(app, /createElement\("strong", "", routineDay\.name \|\| routine\.name\)/);
  assert.match(app, /createDayDetailSection\("Nutrición registrada", "nutrition"\)/);
  assert.match(app, /createDayDetailSection\("Entrenamiento", "training"\)/);
  assert.match(css, /\.bare-arrow-button/);
  assert.match(css, /\.planned-skip-button[\s\S]*border-radius: 999px/);
  assert.match(css, /\.day-detail-section-nutrition/);
  assert.match(css, /\.day-detail-section-training/);
});

test("cardio se integra en rutinas, sesión activa y diario sin usar series", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(html, /name="routineDayType" value="strength"/);
  assert.match(html, /name="routineDayType" value="cardio"/);
  assert.match(html, /id="cardioSessionForm"/);
  assert.match(html, /id="cardioDistanceKm"/);
  assert.match(html, /id="cardioDuration"/);
  assert.match(html, /id="cardioPacePreview"/);
  assert.match(html, /id="cardioActivityPicker"/);
  assert.match(html, /id="cardioMetricFields"/);
  assert.match(html, /id="cardioElevationGainM"/);
  assert.match(html, /id="cardioInclinePercent"/);
  assert.match(html, /id="cardioPoolLengthM"/);
  assert.match(html, /id="cardioResistanceLevel"/);
  assert.match(html, /id="cardioAverageHeartRateBpm"/);
  assert.match(app, /addCardioToSession/);
  assert.match(app, /archiveRoutine/);
  assert.match(app, /function parseDurationInput/);
  assert.match(app, /function formatPace/);
  assert.match(app, /const cardioActivityCatalog/);
  assert.match(app, /function renderCardioActivityPicker/);
  assert.match(app, /function syncCardioMetricFields/);
  assert.match(app, /paceSecondsPer100m/);
  assert.match(app, /averageSpeedKmh/);
  assert.match(app, /routineDayType\(suggested\.routineDay\) === "cardio"/);
  assert.match(app, /\$\("exercisePicker"\)\.hidden = isCardioSession \|\| trainingView !== "session"/);
  assert.match(app, /Las métricas derivadas se calcularon automáticamente/);
  assert.match(app, /function renderCardioHistory/);
  assert.match(css, /\.cardio-session-card/);
  assert.match(css, /\.cardio-activity-picker/);
  assert.match(css, /\.cardio-derived-grid/);
  assert.match(app, /icon: "cardio-run"/);
  assert.match(html, /assets\/icons\.svg/);
  assert.match(css, /\.routine-theme-cardio/);
});

test("Biblioteca permite archivar una rutina con gesto hacia la izquierda", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(app, /function attachRoutineSwipe/);
  assert.match(app, /archiveRoutine\(next, routine\.id\)/);
  assert.match(app, /La rutina dejará de aparecer en el plan/);
  assert.match(css, /\.routine-swipe-row/);
  assert.match(css, /\.routine-swipe-delete/);
  assert.match(css, /touch-action: pan-y/);
});

test("una serie anulada no mete el ejercicio en el selector de Progreso", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  // Una serie anulada no lleva setType ni isWarmup, así que `?? "effective"`
  // la daba por efectiva: el ejercicio aparecía en el desplegable y la gráfica
  // salía vacía, porque los puntos sí filtran por completed. El filtro tiene
  // que estar en los DOS sitios, y este es el que se olvidó.
  const progreso = app.slice(app.indexOf("function renderProgress()"), app.indexOf("const rows = $(\"exerciseProgressRows\")"));
  const predicados = progreso.match(/exercise\.sets\.(?:some|filter)\([\s\S]*?\)\)/g) ?? [];
  assert.equal(predicados.length, 2, "renderProgress recorre las series dos veces: el selector y los puntos");
  predicados.forEach((predicado, indice) => {
    assert.match(
      predicado,
      /workoutSet\.status === "completed"/,
      `el recorrido ${indice + 1} de renderProgress no descarta las series anuladas`,
    );
  });
});

test("elegir el modo de rutina se explica opción por opción", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

  const picker = html.slice(html.indexOf('id="routineModePicker"'), html.indexOf("routine-color-fieldset"));

  // Antes las dos opciones eran dos píldoras con nombre y UNA sola línea de
  // texto debajo con todo junto. Quien empieza tiene que poder comparar: cada
  // opción explica qué pasa al entrenar, en su propia tarjeta.
  const explicaciones = picker.match(/<small><b>[^<]+<\/b>[^<]+<\/small>/g) ?? [];
  assert.equal(explicaciones.length, 2, "cada modalidad necesita su propia explicación");
  explicaciones.forEach((texto) => {
    assert.ok(texto.length > 80, `la explicación se quedó en un titular: ${texto}`);
  });

  // Y el dato que baja el riesgo de equivocarse: la conversión va en un solo
  // sentido, así que empezar por el modo simple no cierra ninguna puerta.
  assert.match(picker, /Registro/);
  assert.match(picker, /Planificada/);
  assert.match(picker, /Los pones tú/);
  assert.match(picker, /Los prepara la rutina/);
  assert.match(picker, /no al revés/);
  assert.match(picker, /routine-mode-note/);
  assert.doesNotMatch(picker, /weekday-choice/, "el modo no es un día de la semana: reutiliza el patrón de Fuerza/Cardio");
});

test("una rutina de fuerza no se guarda vacía y pasa antes por sus ejercicios", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(html, /id="routineExercisesStep"[^>]*hidden/);
  assert.match(html, /id="newRoutineExerciseList"/);
  assert.match(html, /id="addNewRoutineExerciseBtn"/);
  assert.match(html, /Continuar: añadir ejercicios/);
  assert.match(app, /newRoutineDraftExercises\.length/);
  assert.match(app, /addExerciseToRoutineDay\(/);
  assert.match(app, /Añade al menos un ejercicio antes de guardar la rutina/);
});

test("la hoja de desviación dice de qué número a qué número", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  const hoja = app.slice(app.indexOf("function planUpdateRows"), app.indexOf("async function offerGuidedPlanUpdate"));

  // El mensaje era "tus N series se alejan del plan actual", sin decir de qué
  // a qué. La comparación concreta ES el mensaje: plan 50 kg → hoy 42,5 kg.
  assert.match(hoja, /`Plan: \$\{antes\}`/);
  assert.match(hoja, /`Hoy: \$\{hoy\}`/);

  // Solo lo que se ha movido: preguntar por las repeticiones cuando solo cambió
  // el peso convierte una decisión de un segundo en un formulario de tres.
  assert.match(hoja, /if \("targetLoadKg" in proposal\)/);
  assert.match(hoja, /if \("repMin" in proposal \|\| "repMax" in proposal\)/);

  // Los botones nombran el número en el que se queda el plan.
  assert.match(hoja, /`Dejar el plan en \$\{resumenPlan\}`/);
  assert.match(hoja, /`Cambiar el plan a \$\{resumenHoy\}`/);

  // Concordancia: decía "Tus 1 series efectivas".
  assert.match(hoja, /countLabel\(proposal\.observedSetCount, "serie efectiva"\)/);

  // Tocar fuera NO puede contestar por el usuario: la firma de la desviación se
  // marca como preguntada antes de abrir, así que un toque despistado cerraba
  // la hoja como "no" y no volvía a salir nunca para esos mismos números.
  assert.doesNotMatch(hoja, /overlay\.addEventListener\("pointerdown"/);

  // Y el foco inicial va a un botón: enfocar un número abre el teclado del
  // móvil justo encima de la pregunta.
  assert.match(hoja, /initialFocus: today/);
});

test("guardar una serie arranca el descanso, corregirla no", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(app, /function startRestAfterSet\(exerciseId\)/);
  // Solo en series nuevas: corregir un número no es acabar de entrenar.
  assert.match(app, /if \(autoRestTimerEnabled\(\)\) startRestAfterSet\(sessionExercise\.id\);/);
  // Y después de guardar, no antes: si fallara la validación no debe arrancar.
  const submit = app.slice(app.indexOf("const saved = runOnce(submit"), app.indexOf("async function offerGuidedPlanUpdate"));
  assert.ok(
    submit.indexOf("const saved") < submit.indexOf("startRestAfterSet"),
    "el descanso no puede arrancar antes de saber si la serie se guardó",
  );
  assert.match(app, /Descanso de \$\{formatTimer\(restSeconds\)\} en marcha/);

  // El descanso por defecto de Ajustes existía pero el temporizador lo ignoraba.
  assert.match(app, /state\.owner\.preferences\?\.defaultRestSeconds/);
  assert.doesNotMatch(app, /duration: 60, remaining: 60/);

  // Es un ajuste, no una imposición: Brenzo lo ofrece como interruptor y aquí
  // también, encendido por defecto.
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="autoRestTimer" type="checkbox" role="switch"/);
  assert.match(app, /autoRestTimer: true,/);
  assert.match(app, /autoRestTimer: \$\("autoRestTimer"\)\.checked/);
});

test("la tinta sobre los rellenos de color se lee en los dos temas", async () => {
  const { checkFills } = await import("../scripts/check-theme-contrast.mjs");
  const { problemas, tintas, rellenos } = checkFills();

  // El fallo que motivó esto: `.set-check-button.is-complete` rellenaba con
  // --success y escribía con un #071009 fijo, elegido para el neón del tema
  // oscuro. Al volverse --success un tono oscuro en el tema claro, el ✓ de la
  // serie hecha se quedó en 2,78:1 y los seis acentos caían por debajo de 4,5.
  assert.deepEqual(problemas, [], "hay tinta ilegible sobre un relleno de color");

  // Comprobar que mira algo: si dejara de encontrar rellenos, pasaría vacío.
  assert.ok(Object.keys(rellenos.dark).length >= 7, "no encontró los rellenos del tema oscuro");
  assert.ok(Object.keys(rellenos.light).length >= 7, "no encontró los rellenos del tema claro");
  assert.notEqual(tintas.dark, tintas.light, "una sola tinta no puede servir para los dos temas");

  // Y que el check de serie use el token, no un hex a mano: validar solo el
  // token dejaba reintroducir el fallo exacto sin que nada se pusiera rojo.
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const reglas = css.match(/^\.set-check-button\.is-complete[^{]*\{[^}]*\}$/gm) ?? [];
  assert.ok(reglas.length >= 2, "no se encontraron las reglas del ✓ completado");
  reglas.forEach((regla) => {
    const color = regla.match(/[^-]color:\s*([^;]+);/);
    if (!color) return;
    assert.doesNotMatch(
      color[1],
      /#[0-9a-f]{3,8}/i,
      `el ✓ completado fija la tinta a mano en vez de usar --ink-on-fill: ${regla}`,
    );
  });
});

test("la paleta del tema claro cumple el contraste y coincide con el código", async () => {
  const { checkLightTheme, LIGHT_THEME } = await import("../scripts/check-theme-contrast.mjs");
  const styles = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.deepEqual(checkLightTheme(), [], "la paleta del tema claro dejó de cumplir el contraste");

  // El tema claro no es el oscuro con menos brillo: tiene sus propios tonos, y
  // el comprobador solo sirve si los valores son los que se usan de verdad.
  const bloque = styles.slice(styles.indexOf(':root[data-theme="light"] {'), styles.indexOf("* {"));
  assert.ok(bloque.includes(`--canvas: ${LIGHT_THEME.canvas};`), "el lienzo claro no coincide");
  assert.ok(bloque.includes(`--surface: ${LIGHT_THEME.surface};`), "la superficie clara no coincide");
  assert.ok(bloque.includes(`--danger: ${LIGHT_THEME.danger};`), "el rojo de peligro no coincide");
  Object.entries(LIGHT_THEME.accents).forEach(([nombre, { accent, ink }]) => {
    assert.match(app, new RegExp(`${nombre}: \\{ accent: "${accent}", accentStrong: "${ink}", success: "${ink}"`),
      `la paleta ${nombre} de app.js no coincide con la comprobada`);
  });

  // El acento como texto necesita su propio token: con el del relleno, los
  // encabezados se quedaban en 4,15:1 sobre el lienzo.
  assert.match(app, /--accent-ink", resolvedTheme === "light" \? palette\.accentStrong : palette\.accent/);
  assert.doesNotMatch(styles, /color: var\(--accent\)/);
});

test("un día ocupado explica por qué, no se queda mudo", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

  // El bug: al crear una segunda rutina, los días que ya ocupa otra están
  // deshabilitados y solo lo explicaba un `title`. En un móvil no hay puntero
  // que se pose, así que el usuario tocaba el día, no pasaba nada, pulsaba
  // Crear y le decía que no había elegido ninguno. El botón parecía roto.
  assert.match(app, /function describeOccupiedWeekdays\(occupiedBy\)/);
  assert.match(app, /occupiedBy\.get\(weekday\)\?\.routine\?\.name/);
  assert.match(app, /input\.setAttribute\(\s*"aria-label"/);
  assert.match(app, /wrapper\.classList\.toggle\("is-occupied", input\.disabled\)/);

  // Ayuda visible bajo cada uno de los dos selectores de días.
  assert.ok(html.includes('id="newRoutineWeekdaysHelp"'), "falta la ayuda al crear rutina");
  assert.ok(html.includes('id="addRoutineDayWeekdaysHelp"'), "falta la ayuda al añadir día");
  assert.match(app, /\$\("newRoutineWeekdaysHelp"\)/);
  assert.match(app, /\$\("addRoutineDayWeekdaysHelp"\)/);

  // Y el aviso de error nombra los días ocupados y su rutina.
  assert.match(app, /Los días tachados no están libres: \$\{detalle\}/);
  assert.match(app, /\$\("newRoutineWeekdays"\)\.scrollIntoView/);
});

test("la app arranca en oscuro aunque el móvil esté en claro", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  // Por defecto oscuro siempre; el sistema deja de mandar salvo que la persona
  // elija "Automático" a propósito desde Ajustes.
  assert.match(app, /appearanceMode: "dark",/);
  assert.doesNotMatch(app, /appearanceMode: "system",/);

  // Migración única para quien ya tenía "system" guardado por ser el valor por
  // defecto anterior. La marca evita repetirla si luego elige Automático.
  assert.match(app, /const DARK_DEFAULT_VERSION = 1;/);
  assert.match(app, /targetState\.meta\.darkDefaultVersion !== DARK_DEFAULT_VERSION/);
  assert.match(app, /targetState\.meta\.darkDefaultVersion = DARK_DEFAULT_VERSION;/);
  // Y tiene que persistir, no quedarse solo en memoria.
  assert.match(app, /state = persistState\(localStorage, state\);/);
});

test("el diario reciente se agrupa por año y mes en vez de ser una lista infinita", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

  // Antes imprimía un día por cada fecha del calendario desde el primer
  // registro, vacíos incluidos: con dos meses de uso medía catorce pantallas.
  assert.match(app, /function renderDiaryTimeline\(targets\)/);
  assert.match(app, /const hasContent = Boolean\(/);
  assert.match(app, /if \(!hasContent\) return;/);
  assert.match(app, /createElement\("details", "timeline-year"\)/);
  assert.match(app, /createElement\("details", "timeline-month"\)/);

  // Abrir un mes no puede perderse en el siguiente repintado.
  assert.match(app, /const diaryOpenGroups = new Set\(\)/);
  assert.match(app, /diaryOpenGroups\.add\(clave\)/);

  // El histórico por ejercicio se amplía a petición, como el catálogo.
  assert.ok(html.includes('id="exerciseProgressMore"'), "falta el botón de ampliar el histórico");
  assert.match(app, /const PROGRESS_ROWS_STEP = 8;/);
  assert.match(app, /exerciseProgressExpanded \? ordenados : ordenados\.slice\(0, PROGRESS_ROWS_STEP\)/);
  // Y se reinicia al cambiar de ejercicio o de periodo, para no dejar 200
  // filas abiertas al saltar a otro ejercicio.
  const cambios = app.match(/exerciseProgressExpanded = false;/g) ?? [];
  assert.ok(cambios.length >= 2, "el histórico debe replegarse al cambiar de ejercicio y de periodo");
});

test("el mapa muscular respeta la separación del resto de bloques del Diario", () => {
  const styles = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");

  // Era el único bloque del Diario sin margen ni relleno propios.
  const mapa = styles.slice(styles.indexOf(".muscle-map {"), styles.indexOf(".muscle-map .period-tabs"));
  assert.match(mapa, /margin-top: var\(--space-4\)/);
  assert.match(mapa, /padding: var\(--space-5\)/);

  // El bloque del diario reciente deja de llevar el tinte naranja.
  assert.match(html, /<div class="timeline-block surface">/);
  assert.doesNotMatch(html, /timeline-block[^>]*color-panel-orange/);
});

test("la fila de serie se arrastra sin transición y vuelve con ella", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  // El bug: .set-row-content transiciona transform 160ms y attachSetSwipe
  // escribe el transform en cada pointermove, así que la fila perseguía al dedo.
  assert.match(css, /\.swipe-set-row\.is-dragging \.set-row-content \{[^}]*transition-duration: 0ms/);

  const swipe = app.slice(
    app.indexOf("function attachSetSwipe"),
    app.indexOf("function createLastReferenceCard"),
  );
  assert.ok(swipe.length > 0, "attachSetSwipe debe existir");

  // La clase entra en pointerdown, antes del umbral de 12px de swiping-left/right.
  assert.match(swipe, /pointerdown[\s\S]*row\.classList\.add\("is-dragging"\)/);

  // Y sale en reset() ANTES de devolver el transform, para que la vuelta anime.
  const reset = swipe.slice(swipe.indexOf("const reset ="), swipe.indexOf("const finish ="));
  const salida = reset.indexOf('"is-dragging"');
  const vuelta = reset.indexOf("foreground.style.transform");
  assert.ok(salida >= 0, "reset() debe quitar is-dragging");
  assert.ok(salida < vuelta, "is-dragging debe salir antes de devolver el transform");
});

test("la reducción de movimiento se aplica a todo, no a una lista de selectores", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  // Un solo bloque, con comodín: antes eran cuatro bloques sueltos y una lista
  // de cinco selectores, así que toda animación nueva nacía sin proteger.
  const bloques = css.match(/@media \(prefers-reduced-motion: reduce\)/g) ?? [];
  assert.equal(bloques.length, 1, "debe haber un único bloque de reducción de movimiento");

  const bloque = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(bloque, /\*,\s*\*::before,\s*\*::after/);
  assert.match(bloque, /animation-duration: \.01ms !important/);
  assert.match(bloque, /transition-duration: \.01ms !important/);
  // .01ms y no 0: animationend/transitionend tienen que seguir disparando.
  assert.doesNotMatch(bloque, /animation-duration: 0s? !important/);

  // El CSS no alcanza al scroll pedido desde JS, que es donde se escapaba.
  assert.match(app, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(app, /function scrollBehavior\(\)/);
  assert.doesNotMatch(app, /behavior: "smooth"/);
  assert.doesNotMatch(app, /"smooth", block/);
});

test("el récord personal es un hecho recalculado, no una métrica estimada", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const core = fs.readFileSync(new URL("../core.js", import.meta.url), "utf8");

  // Se calcula al pintar y se muestra donde se registra el trabajo.
  assert.match(app, /createPersonalRecordCard\(sessionExercise\.exerciseId\)/);
  assert.match(app, /exercisePersonalRecords\(state, exerciseId\)/);
  assert.match(app, /Sin récord aún/);

  // No se guarda en el estado: si se guardara, corregir o borrar una serie
  // antigua dejaría la app afirmando un récord que ya no existe.
  assert.doesNotMatch(core, /personalRecord:|heaviestSet:\s*state|records:\s*\{/);
  assert.doesNotMatch(core, /validateState[\s\S]{0,4000}?record/i);

  // Y nunca se estima un 1RM para comparar pesos con repeticiones distintas.
  // Es la regla de no inventar métricas aplicada al récord: 100 kg x 1 y
  // 60 kg x 10 se muestran como hechos separados, no se ordenan con fórmula.
  //
  // Se miran los comentarios aparte: los que hay explican precisamente por qué
  // NO se usa la fórmula, así que buscar el término a secas se cazaría a sí
  // mismo y la prueba no valdría para nada.
  const sinComentarios = (fuente) => fuente
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
  for (const fuente of [core, app]) {
    assert.doesNotMatch(sinComentarios(fuente), /1RM|epley|brzycki|lombardi|oconner/i);
  }
});

test("guardar una serie la destaca una vez y solo canta récord si había uno", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  // Se anima, no se transiciona: la fila es un nodo nuevo en cada render, así
  // que una transición no tendría valor anterior desde el que partir. Si esto
  // se convierte en transition, el destello deja de verse.
  assert.match(css, /@keyframes set-saved/);
  assert.match(css, /\.swipe-set-row\.is-fresh \.set-row-content \{ animation: set-saved/);
  assert.match(css, /\.swipe-set-row\.is-record \.set-row-content \{ animation: set-record/);

  // Solo color: desplazar o escalar la fila empujaría a las de abajo justo
  // cuando estás mirando el número que acabas de escribir.
  const destellos = css.slice(css.indexOf("@keyframes set-saved"), css.indexOf(".swipe-set-row.is-record"));
  assert.doesNotMatch(destellos, /transform|translate|scale|margin|padding|width|height/);

  // El tinte no puede salir de color-mix() sobre --set-row-bg: ese token es un
  // linear-gradient, no un color, y color-mix() con una imagen es inválido. El
  // navegador tira la declaración y el fondo se queda transparente, dejando ver
  // las etiquetas del swipe. Pasó de verdad y no lo cazó ninguna prueba.
  assert.match(css, /--set-row-bg: linear-gradient/);
  assert.doesNotMatch(css, /color-mix\([^)]*var\(--set-row-bg\)/);

  // Se consume una sola vez: si no, arrancar el descanso o corregir otra serie
  // repetiría el destello y dejaría de significar "acabas de guardar esto".
  assert.match(app, /if \(freshSet && freshSet\.id === workoutSet\.id\) \{[\s\S]*?freshSet = null;/);

  // Y las clases se retiran al acabar la animación: cambiar de pestaña no
  // relanza render(), así que sin esto la fila se quedaría marcada para siempre.
  // Con .01ms de prefers-reduced-motion el evento sigue disparando, que es por
  // lo que ese bloque usa .01ms y no 0.
  assert.match(app, /addEventListener\("animationend"[\s\S]{0,160}?classList\.remove\("is-fresh", "is-record"\)[\s\S]{0,60}?once: true/);

  // Corregir una serie ya guardada no arranca descanso ni relanza el destello.
  const correccion = app.slice(app.indexOf("const editCompletedValue"), app.indexOf("sessionExercise.sets.slice"));
  assert.match(correccion, /updateSet\(next, session\.id/);
  assert.doesNotMatch(correccion, /startRestAfterSet|freshSet =/);
});

test("el récord solo se canta cuando había un récord anterior que superar", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const resumen = app.slice(app.indexOf("function recordSummary("), app.indexOf("function createPersonalRecordCard("));

  // La primera serie de un ejercicio nuevo es tu mejor marca, pero no has
  // superado nada: llamarlo récord vacía la palabra. Por eso se exige que
  // exista el récord anterior, no solo que la serie sea la mejor.
  assert.match(resumen, /records\.load && records\.previous\.heaviestSet/);
  assert.match(resumen, /records\.reps && records\.previous\.mostReps/);
  // Y se dice contra qué se compara, que es lo que lo hace un hecho y no un aplauso.
  assert.match(resumen, /antes \$\{records\.previous\.heaviestSet\.loadKg\}/);
  assert.match(resumen, /return partes\.length \? .* : null;/);

  // Sin récord, no se dice nada: el aviso se compone filtrando lo que no hay.
  assert.match(app, /\[\s*"Serie guardada\.",\s*logro,[\s\S]*?\]\.filter\(Boolean\)\.join\(" "\)/);
});

test("el entrenamiento compacto concentra serie, referencia, rueda y descanso sin controles redundantes", () => {
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  assert.match(app, /routine-mode-tag/);
  assert.match(app, /Planificada/);
  assert.match(app, /Registro/);
  assert.match(app, /function openNumericWheel/);
  assert.match(app, /step: 0\.25/);
  assert.match(app, /function trapModalFocus/);
  assert.match(app, /option\.tabIndex = index === selectedIndex \? 0 : -1/);
  assert.match(app, /ArrowUp: -1/);
  assert.match(app, /event\.stopPropagation\(\);[\s\S]*finish\(false\)/);
  assert.match(app, /function openSetTypePicker/);
  assert.match(app, /Calentamiento/);
  assert.match(app, /Aproximación/);
  assert.match(app, /Efectiva/);
  assert.match(app, /function renderCompactRestBar/);
  assert.match(app, /setSessionExerciseNote/);
  assert.match(app, /removeExerciseFromRoutine/);
  assert.match(app, /function createExerciseQuickAction/);
  assert.match(app, /button\.dataset\.quickAction = action/);
  assert.match(app, /\$\("cancelReplacementBtn"\)\.hidden = !replacementTargetExerciseId/);
  assert.match(app, /if \(exercise\.isSubstitution \|\| exercise\.substitutedFrom\) return/);
  assert.match(app, /plannedExerciseId = sessionExercise\.substitutedFrom\?\.exerciseId \?\? sessionExercise\.exerciseId/);
  assert.match(app, /removeExerciseFromRoutine\(next, session\.source\.routineId, plannedExerciseId/);
  assert.match(css, /\.numeric-wheel-sheet/);
  assert.match(css, /scroll-snap-type: y mandatory/);
  assert.match(css, /\.compact-rest-bar/);
  assert.match(css, /\.exercise-reference-pair/);
  assert.match(css, /\.routine-mode-log/);
  assert.match(css, /\.catalog-status-row/);
  assert.match(css, /\.exercise-quick-actions \{[\s\S]*grid-template-columns: repeat\(auto-fit, minmax\(96px, 1fr\)\)/);
  const compact = app.slice(app.indexOf("function renderSessionExercise(session"), app.indexOf("function renderTraining"));
  assert.doesNotMatch(compact, /createExerciseRestTimer\(sessionExercise\.id\)/);
});
