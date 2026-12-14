-- Esquema de Aurum Fit en el servidor (MariaDB).
--
-- Regla que sostiene todo: el móvil es la fuente de verdad y el servidor es
-- sincronización y copia. Por eso los IDs los genera el móvil (salvo el del
-- usuario) y las sesiones terminadas nunca se modifican aquí.
--
-- Docker ejecuta este archivo una sola vez, al crear la base de datos vacía.
-- Cambiarlo después NO altera una base ya creada: eso será una migración.

-- utf8mb4 y no utf8: el "utf8" de MySQL/MariaDB solo admite 3 bytes por
-- carácter y rompe con emojis en notas o nombres.
SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- users: la cuenta. Es lo único cuyo ID genera el servidor.
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  -- UUID y no AUTO_INCREMENT: un 1, 2, 3… deja adivinar las cuentas de otros.
  id            CHAR(36)     NOT NULL PRIMARY KEY,
  -- 254 es la longitud máxima real de un email. Se guarda en minúsculas
  -- (lo hace la API) para que Ana@x.com y ana@x.com sean la misma cuenta.
  email         VARCHAR(254) NOT NULL UNIQUE,
  -- Nunca la contraseña: solo su hash. 255 deja margen para cambiar de algoritmo.
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME(3)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- auth_tokens: las sesiones de login abiertas (un token por móvil).
-- Token aleatorio guardado en BD y no JWT: así se puede revocar (cerrar sesión,
-- o cuando Alex resetea una contraseña a mano), cosa que un JWT no permite.
-- ---------------------------------------------------------------------------
CREATE TABLE auth_tokens (
  -- Se guarda el SHA-256 del token, nunca el token: si alguien roba la base de
  -- datos, no puede entrar con lo que hay aquí. SHA-256 basta (y no Argon2)
  -- porque el token es aleatorio y largo: no se puede adivinar probando.
  token_hash CHAR(64)    NOT NULL PRIMARY KEY,
  user_id    CHAR(36)    NOT NULL,
  created_at DATETIME(3) NOT NULL,
  -- Largo a propósito: el móvil puede pasar semanas sin conexión.
  expires_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- exercises: los ejercicios de cada usuario, con sus músculos.
-- Si cambian en el móvil, se sobrescriben: gana el móvil.
-- ---------------------------------------------------------------------------
CREATE TABLE exercises (
  -- ID del móvil. NO es único entre cuentas: los ejercicios del catálogo usan
  -- su ID del catálogo (dataset-0001...), igual para todo el mundo. Por eso la
  -- clave es el par (user_id, id): cada cuenta tiene su propio "dataset-0001".
  id               VARCHAR(64)  NOT NULL,
  user_id          CHAR(36)     NOT NULL,
  name             VARCHAR(120) NOT NULL,
  measurement_type VARCHAR(30)  NOT NULL DEFAULT 'weight_reps',
  source           VARCHAR(30)  NULL,
  category         VARCHAR(60)  NULL,
  equipment        VARCHAR(60)  NULL,
  -- {"direct": [...], "secondary": [...]}. JSON porque se guarda y se devuelve
  -- entero y nunca se busca por dentro. NULL = ejercicio sin músculos repartidos.
  muscles          JSON         NULL,
  created_at       DATETIME(3)  NOT NULL,
  payload          JSON         NOT NULL,  -- copia fiel para restaurar (ver sessions)
  PRIMARY KEY (user_id, id),
  -- Borrar una cuenta borra en cadena todo lo suyo.
  CONSTRAINT fk_exercises_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- routines: el plan. Lo único que cambia, y ahí gana el cambio más reciente.
-- ---------------------------------------------------------------------------
CREATE TABLE routines (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,  -- ID del móvil
  user_id      CHAR(36)     NOT NULL,
  name         VARCHAR(120) NOT NULL,
  mode         ENUM('log', 'guided')      NOT NULL DEFAULT 'log',
  accent_color VARCHAR(20)  NULL,
  status       ENUM('active', 'archived') NOT NULL DEFAULT 'active',
  -- Días, weekdays, ejercicios y plan en JSON: la rutina se sube y se devuelve
  -- entera. En tablas habría que sincronizar cada alta y baja de día o ejercicio.
  days         JSON         NOT NULL,
  created_at   DATETIME(3)  NOT NULL,
  -- La API solo acepta una versión con updated_at más nuevo que este.
  updated_at   DATETIME(3)  NOT NULL,
  payload      JSON         NOT NULL,  -- copia fiel para restaurar (ver sessions)
  CONSTRAINT fk_routines_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- sessions: un entrenamiento TERMINADO. Inmutable.
-- Sin status (solo llegan terminadas) y sin updated_at (no se modifican).
-- ---------------------------------------------------------------------------
CREATE TABLE sessions (
  -- El ID del móvil como clave primaria hace imposible el duplicado: subirla
  -- dos veces choca con esta clave y la API responde "ya la tengo".
  id               VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id          CHAR(36)     NOT NULL,
  session_type     ENUM('strength', 'cardio')    NOT NULL,
  source_type      ENUM('free', 'routine_day')   NOT NULL,
  -- Sin clave foránea a propósito: si la rutina se archiva o cambia, la sesión
  -- no puede romperse. El historial no depende del plan.
  routine_id       VARCHAR(64)  NULL,
  label            VARCHAR(200) NOT NULL,  -- copia: "Torso · Día A"
  snapshot         JSON         NULL,      -- la foto del plan de ese día
  -- En UTC, para que el cambio de hora no descuadre nada.
  started_at       DATETIME(3)  NOT NULL,
  ended_at         DATETIME(3)  NOT NULL,
  duration_seconds INT UNSIGNED NOT NULL,
  received_at      DATETIME(3)  NOT NULL,  -- cuándo llegó al servidor
  -- SHA-256 del JSON recibido. Si la misma sesión llega otra vez, se compara
  -- este hash: igual = "ya la tengo" (200); distinto = algo va mal (409) y se
  -- conserva la primera, porque el historial es inmutable.
  payload_hash     CHAR(64)     NOT NULL,
  -- La sesión EXACTA que mandó el móvil. Las columnas de arriba sirven para
  -- consultar (fechas, volumen...); esta copia sirve para devolverla idéntica
  -- al restaurar en un móvil nuevo, incluidos campos que la API no usa.
  payload          JSON         NOT NULL,
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  -- El historial se pide casi siempre como "las de este usuario, por fecha".
  INDEX idx_sessions_user_started (user_id, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- session_exercises: los ejercicios que se hicieron en cada sesión.
-- ---------------------------------------------------------------------------
CREATE TABLE session_exercises (
  id               VARCHAR(64)  NOT NULL PRIMARY KEY,  -- ID del móvil
  -- Aquí SÍ hay clave foránea: un ejercicio de sesión no existe sin su sesión.
  session_id       VARCHAR(64)  NOT NULL,
  exercise_id      VARCHAR(64)  NULL,      -- sin FK, como routine_id
  exercise_name    VARCHAR(120) NOT NULL,  -- copia del nombre de ese día
  -- "position" y no "order": ORDER es palabra reservada de SQL.
  position         SMALLINT UNSIGNED NOT NULL,
  status           ENUM('active', 'skipped') NOT NULL DEFAULT 'active',
  is_extra         BOOLEAN      NOT NULL DEFAULT FALSE,
  substituted_from JSON         NULL,
  -- Foto del plan guiado. NULL en las sesiones de registro.
  planned_sets     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  rep_min          SMALLINT UNSIGNED NULL,
  rep_max          SMALLINT UNSIGNED NULL,
  target_load_kg   DECIMAL(6,2) NULL,  -- NULL = sin referencia, que no es 0 kg
  plan_note        VARCHAR(300) NOT NULL DEFAULT '',
  session_note     VARCHAR(300) NOT NULL DEFAULT '',
  CONSTRAINT fk_session_exercises_session FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- sets: las series. La unidad mínima de lo que ocurrió.
-- Los rangos se validan en la API Y aquí (CHECK): si algo se cuela por la API,
-- la base de datos lo para.
-- ---------------------------------------------------------------------------
CREATE TABLE sets (
  id                  VARCHAR(64) NOT NULL PRIMARY KEY,  -- ID del móvil
  session_exercise_id VARCHAR(64) NOT NULL,
  position            SMALLINT UNSIGNED NOT NULL,
  plan_order          SMALLINT UNSIGNED NULL,  -- hueco del plan que cubre
  status              ENUM('completed', 'skipped') NOT NULL,
  set_type            ENUM('effective', 'approach', 'warmup') NULL,  -- NULL si anulada
  reps                SMALLINT UNSIGNED NULL,
  -- DECIMAL y no FLOAT: FLOAT guarda 102,5 como 102,4999…; DECIMAL es exacto.
  -- NULL = sin peso anotado (peso corporal). NO es 0 kg.
  load_kg             DECIMAL(6,2) NULL,
  rir                 TINYINT UNSIGNED NULL,
  rpe                 DECIMAL(3,1) NULL,  -- solo datos antiguos; la app usa RIR
  note                VARCHAR(300) NOT NULL DEFAULT '',
  completed_at        DATETIME(3)  NULL,  -- NULL en las anuladas
  CONSTRAINT fk_sets_session_exercise FOREIGN KEY (session_exercise_id) REFERENCES session_exercises (id) ON DELETE CASCADE,
  CONSTRAINT chk_sets_reps CHECK (reps IS NULL OR reps BETWEEN 1 AND 1000),
  CONSTRAINT chk_sets_load CHECK (load_kg IS NULL OR load_kg BETWEEN 0 AND 2000),
  CONSTRAINT chk_sets_rir  CHECK (rir IS NULL OR rir BETWEEN 0 AND 5),
  -- Una serie hecha tiene repeticiones y tipo; una anulada no tiene ninguno.
  CONSTRAINT chk_sets_completed CHECK (
    (status = 'completed' AND reps IS NOT NULL AND set_type IS NOT NULL)
    OR (status = 'skipped' AND reps IS NULL AND load_kg IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- session_cardio: los datos de una sesión de cardio (relación 1 a 1).
-- Todo opcional: se guarda tal cual lo manda el móvil.
-- ---------------------------------------------------------------------------
CREATE TABLE session_cardio (
  -- Clave primaria Y foránea a la vez: como mucho una fila por sesión.
  session_id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  activity_type          VARCHAR(30)  NOT NULL,
  location_type          ENUM('indoor', 'outdoor') NOT NULL,
  source                 VARCHAR(20)  NOT NULL DEFAULT 'manual',
  distance_km            DECIMAL(8,3) NULL,
  duration_seconds       INT UNSIGNED NULL,
  pace_seconds_per_km    INT UNSIGNED NULL,
  pace_seconds_per_100m  INT UNSIGNED NULL,
  pace_seconds_per_500m  INT UNSIGNED NULL,
  average_speed_kmh      DECIMAL(6,2) NULL,
  pool_lengths           SMALLINT UNSIGNED NULL,
  pool_length_m          SMALLINT UNSIGNED NULL,
  steps                  INT UNSIGNED NULL,
  elevation_gain_m       DECIMAL(7,1) NULL,
  incline_percent        DECIMAL(4,1) NULL,
  resistance_level       SMALLINT UNSIGNED NULL,
  average_heart_rate_bpm SMALLINT UNSIGNED NULL,
  calories_kcal          SMALLINT UNSIGNED NULL,
  cadence_per_minute     SMALLINT UNSIGNED NULL,
  average_power_watts    SMALLINT UNSIGNED NULL,
  note                   VARCHAR(300) NOT NULL DEFAULT '',
  completed_at           DATETIME(3)  NULL,
  CONSTRAINT fk_session_cardio_session FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
