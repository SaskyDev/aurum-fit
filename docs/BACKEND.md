# Backend de Aurum Fit

Fecha: 14 de diciembre de 2026.
Última revisión: 14 de diciembre de 2026.

## Qué hace y por qué existe

Hasta diciembre Aurum Fit era una app que vivía solo en el móvil. Todo se
guardaba en el navegador, y eso tiene un problema muy claro: si se borra la app
o cambias de móvil, pierdes todo tu historial de entrenamientos. La copia
exportable ayudaba, pero había que acordarse de hacerla.

El backend soluciona eso. Cada persona puede crear una cuenta y la app sube una
copia de su entrenamiento a un servidor. Si cambia de móvil, entra con su cuenta
y lo recupera todo.

Lo que no he querido cambiar es la idea principal de la app: **el móvil sigue
siendo la fuente de verdad y la app sigue funcionando sin conexión**. En el
gimnasio muchas veces no hay cobertura, así que nada de lo que hace la app
depende del servidor. El servidor es una copia y un punto de sincronización,
no el sitio donde "vive" el dato.

Además he añadido un buzón de sugerencias en Ajustes: cualquiera puede escribir
lo que cambiaría o lo que falla, y solo el administrador puede leer la lista.
La cuenta del administrador es la cuenta maestra. Puede leer el buzón, cargar
los datos de demostración (dos meses de historial ficticio para revisar la app),
ver la lista de cuentas, borrar una cuenta si hay algún problema con esa persona
(se borra del servidor y, la próxima vez que esa persona abra la app con
internet, también de su móvil)
y resetear la contraseña de alguien que la ha olvidado:
el servidor genera una provisional, se la paso y la persona la cambia al entrar.
Lo que no puede es ver lo que entrena cada persona: de cada cuenta solo ve el
email, la fecha de alta, cuántas sesiones y rutinas tiene y cuándo subió algo
por última vez. Lo hice así a propósito, porque son datos de salud y a los
usuarios se les ha dicho que nadie más ve sus datos.

## Cómo está montado

```
 iPhone / navegador                    Servidor de casa (SaskyNAS, Unraid)
 ┌──────────────────────┐             ┌───────────────────────────────────┐
 │ Aurum Fit (PWA)      │   HTTPS     │ Tailscale Funnel (:8443)          │
 │ datos en localStorage│ ──────────▶ │        │                          │
 │ sync.js              │             │        ▼                          │
 └──────────────────────┘             │ contenedor API (FastAPI)          │
   servida por GitHub Pages           │        │  red interna de Docker   │
                                      │        ▼                          │
                                      │ contenedor MariaDB 11.8           │
                                      │ datos y copias en el disco 1      │
                                      └───────────────────────────────────┘
```

- **La app** se sigue publicando en GitHub Pages, igual que antes.
- **La API** está hecha en Python con FastAPI. Es la única que habla con la base
  de datos.
- **La base de datos** es MariaDB. No tiene ningún puerto abierto hacia fuera:
  solo la ve la API por la red interna de Docker.
- **Tailscale Funnel** publica la API en internet con HTTPS y un certificado
  válido, sin abrir puertos en el router de casa.

### Por qué estas tecnologías

- **Python y FastAPI.** FastAPI comprueba cada petición contra un modelo de
  datos antes de ejecutar nada, así que un dato mal formado se rechaza solo, con
  un error claro. Además genera la documentación de la API automáticamente en
  `/docs`, que sirve para probarla sin tener la app delante.
- **MariaDB.** Es una base de datos relacional, y los datos de entrenamiento lo
  son: una sesión tiene ejercicios, un ejercicio tiene series. Me deja poner
  reglas en la propia base de datos (claves foráneas y `CHECK`) que funcionan
  como segunda barrera aunque la API fallara.
- **SQL escrito a mano, sin ORM.** Con PyMySQL y consultas parametrizadas. Así
  cada consulta se ve tal cual y sé exactamente lo que hace. Los parámetros van
  siempre separados de la consulta (`%s`), que es lo que evita la inyección SQL.
- **Docker.** Lo que corre en el servidor es lo mismo que he probado en el Mac:
  la imagen instala exactamente las versiones de `uv.lock`.

## El modelo de datos

El esquema completo, con el porqué de cada columna comentado, está en
`backend/db/schema.sql`. Resumido:

- **`users`**: la cuenta. Email único y el hash de la contraseña, nunca la
  contraseña.
- **`auth_tokens`**: los inicios de sesión abiertos. Solo se guarda el hash del
  token.
- **`exercises`**: los ejercicios de cada persona, con sus músculos.
- **`routines`**: los planes de entrenamiento, con sus días.
- **`sessions`**: cada entrenamiento terminado.
- **`session_exercises`** y **`sets`**: los ejercicios de cada sesión y sus
  series.
- **`session_cardio`**: los datos de una sesión de cardio.
- **`feedback`**: las sugerencias del buzón.
- **`deleted_routines`**: las rutinas borradas (solo el ID), para que el borrado
  llegue a todos los móviles de la cuenta.
- **`deleted_accounts`**: solo el ID de las cuentas borradas, para que su app
  sepa que tiene que vaciar el móvil.

Algunas decisiones que vale la pena explicar:

- **El peso va en `DECIMAL`, no en `FLOAT`.** Un `FLOAT` puede guardar 102,25 kg
  como 102,2499999. Con `DECIMAL(6,2)` se guarda exacto.
- **`NULL` no es lo mismo que 0.** Una serie sin peso anotado (por ejemplo, con
  el peso corporal) se guarda como `NULL`. Si la guardara como 0 kg, las
  estadísticas mentirían.
- **Reglas `CHECK`.** Las repeticiones van de 1 a 1000, el peso de 0 a 2000 y el
  RIR de 0 a 5. Una serie hecha tiene que tener repeticiones, y una serie anulada
  no puede tener ni repeticiones ni peso. La API ya lo valida, pero si algún día
  se escapara un error, la base de datos lo pararía igual.
- **Los IDs los genera el móvil.** Cada sesión nace en el móvil con su propio ID
  (`session-<uuid>`) aunque no haya conexión. Al subirla se usa ese mismo ID, y
  eso es lo que permite que subirla dos veces no la duplique.
- **La sesión no depende de la rutina.** Una sesión guarda una copia de cómo era
  la rutina ese día. Si después se cambia o se borra la rutina, el historial no
  se toca: lo que pasó, pasó.
- **Los ejercicios tienen clave doble (cuenta + ID).** Los ejercicios del
  catálogo tienen un ID fijo, igual para todo el mundo (`dataset-0001` es el
  mismo press de banca para todos). Con una clave simple, la segunda persona que
  usara ese ejercicio chocaría con la primera.
- **Copia exacta de lo que manda el móvil.** Además de las columnas para
  consultar, cada sesión, rutina y ejercicio guarda el JSON tal cual llegó
  (columna `payload`). Así, al restaurar en un móvil nuevo, recibe exactamente lo
  que subió, campo a campo.
- **Las fechas se guardan en UTC.** El móvil manda la hora en UTC y así se queda.
  Cada móvil la muestra en su zona horaria.

## La sincronización

Lo más delicado del proyecto era decidir qué pasa cuando el móvil y el servidor
no tienen lo mismo. Estas son las reglas:

- **Las sesiones solo se suben cuando están terminadas.** Una sesión terminada ya
  no cambia (el historial es inmutable), así que no puede haber conflicto. Una a
  medias nunca sale del móvil.
- **Subir lo mismo dos veces no duplica nada.** La subida es un `PUT` con el ID
  del móvil. Si llega otra vez la misma sesión, el servidor compara una huella
  (hash SHA-256) del contenido y responde "ya la tengo". Si llega el mismo ID con
  otro contenido, la rechaza (409) y no toca la que tenía.
- **De una rutina gana la versión más reciente**, según su fecha de última
  modificación (`updatedAt`). Si un móvil atrasado manda una versión vieja, el
  servidor no la acepta y le devuelve la buena.
- **De un ejercicio gana el móvil.** Es un dato pequeño y personal, así que lo
  último que manda el móvil sustituye a lo guardado.
- **Eliminar una rutina la borra del todo.** En el móvil, en el servidor y en
  cualquier otro móvil con la misma cuenta. El servidor guarda una "lápida" (solo
  el ID) y los otros móviles la borran en su siguiente sincronización. Si se
  borra sin conexión, el borrado se manda cuando vuelve, y si otro móvil intenta
  subirla después, no vuelve a aparecer: el borrado gana. Las sesiones hechas con
  ella no se tocan, porque guardan su propia copia.
- **Todo o nada.** Una sesión se guarda en una transacción: o entra entera
  (sesión, ejercicios, series y cardio) o no entra nada. Nunca queda una sesión a
  medias en el servidor.

### En la app (`sync.js`)

No hay una cola de "pendientes de subir". Lo que falta por subir se calcula
comparando el estado del móvil con unas marcas de "esto ya está en el servidor".
Lo hice así por dos motivos:

1. No hace falta tocar cada parte de la app que guarda algo. La app sigue
   guardando como siempre y la sincronización mira después qué ha cambiado.
2. La primera vez que alguien entra con su cuenta no tiene marcas, así que se
   sube todo lo que ya tenía. Los usuarios que usaban la app antes de las cuentas
   no tienen que hacer nada para pasar su historial.

La app sincroniza al abrirse, al recuperar la conexión y unos segundos después
de cada cambio. La demo y el entrenamiento en curso nunca salen del móvil.

## Seguridad

- **Nadie ve los datos de otro.** Es la regla más importante. Cada ruta saca el
  usuario del token de la petición (`current_user_id`) y filtra por él. Nunca se
  fía de un ID de usuario que mande el móvil, porque ese se puede cambiar a mano
  para pedir los datos de otra persona (lo que se llama un fallo IDOR). Cada ruta
  tiene una prueba que lo comprueba con dos cuentas.
- **Contraseñas con Argon2id**, el algoritmo que recomienda OWASP. Es lento a
  propósito, para que probar millones de contraseñas robadas cueste muchísimo.
- **Mismo mensaje para todo error de login.** Si el email no existe o la
  contraseña está mal, la respuesta es la misma y tarda lo mismo. Así no se puede
  usar el login para averiguar quién tiene cuenta.
- **Freno a quien prueba contraseñas.** Tras 10 intentos fallidos en 15 minutos,
  ese email queda bloqueado un rato.
- **Tokens aleatorios y revocables.** Al entrar se genera un token aleatorio de
  32 bytes que dura 180 días (el móvil puede pasar semanas sin conexión). En la
  base de datos solo se guarda su hash, así que una copia de la base de datos no
  sirve para entrar. Elegí este sistema en vez de JWT porque un token guardado se
  puede anular al momento al cerrar sesión, y un JWT no.
- **La cuenta maestra no ve entrenamientos.** Sus rutas solo devuelven recuentos
  (`COUNT`, `MAX`), nunca el contenido. Al resetear una contraseña se cierran
  todas las sesiones abiertas de esa cuenta.
- **CORS con lista cerrada.** El navegador solo deja que la app hable con la API
  desde la dirección publicada de la app. Una web cualquiera no puede usar la API
  desde el navegador de un usuario.
- **El buzón pinta los mensajes como texto.** Cualquiera puede escribir una
  sugerencia, así que si se pintara como HTML, un mensaje con código se
  ejecutaría al abrir la lista. Hay una prueba que falla si alguien lo cambia.
- **Datos sensibles fuera del repositorio.** Las contraseñas de la base de datos
  se generan en el servidor la primera vez y nunca salen de allí. El email del
  administrador también está solo en el servidor, porque el repositorio es
  público.
- **La API corre sin privilegios** (usuario `nobody` dentro del contenedor) y solo
  escucha dentro del servidor. Desde fuera solo se llega por Funnel.

## Las rutas de la API

| Ruta | Qué hace | Hace falta login |
|---|---|---|
| `GET /api/health` | Comprueba que la API está viva | No |
| `POST /api/auth/register` | Crea la cuenta y deja la sesión iniciada | No |
| `POST /api/auth/login` | Inicia sesión y devuelve un token | No |
| `POST /api/auth/logout` | Anula el token | Sí |
| `PUT /api/auth/password` | Cambia tu contraseña (pide la actual) y cierra tus otros móviles | Sí |
| `GET /api/me` | Los datos de tu cuenta y si es la cuenta maestra | Sí |
| `PUT /api/sessions/{id}` | Sube una sesión terminada | Sí |
| `GET /api/sessions` | Lista tus sesiones | Sí |
| `PUT /api/routines/{id}` | Sube una rutina | Sí |
| `DELETE /api/routines/{id}` | Borra una rutina tuya | Sí |
| `PUT /api/exercises/{id}` | Sube un ejercicio | Sí |
| `GET /api/sync` | Descarga todo lo tuyo para restaurar un móvil | Sí |
| `POST /api/feedback` | Envía una sugerencia | No (si hay login, queda el autor) |
| `GET /api/feedback` | Lista las sugerencias | Solo el administrador |
| `PUT /api/feedback/{id}/done` | Marca una sugerencia como hecha | Solo el administrador |
| `GET /api/admin/users` | Lista de cuentas con recuentos (la maestra, marcada y primera), sin entrenamientos | Solo el administrador |
| `PUT /api/admin/users/{id}/password` | Genera una contraseña provisional y cierra sus sesiones | Solo el administrador |
| `DELETE /api/admin/users/{id}` | Borra una cuenta y todo lo suyo del servidor (no la maestra) | Solo el administrador |
| `GET /api/accounts/{id}/deleted` | Dice si esa cuenta fue borrada, para que su app vacíe el móvil | No |

Con la API en marcha, la documentación interactiva está en `/docs`.

## Despliegue y copias de seguridad

El servidor es un ordenador viejo de casa con Unraid. Unraid no trae Docker
Compose, así que el despliegue es un script con órdenes `docker` normales
(`backend/deploy/saskynas.sh`). El script:

1. Genera las contraseñas la primera vez.
2. Construye las imágenes de la API y de la base de datos.
3. Arranca MariaDB y espera a que esté lista.
4. Aplica los cambios de esquema pendientes (`backend/db/migrations/`). Todos
   llevan `IF NOT EXISTS`, así que repetirlos no hace nada.
5. Recrea la API y comprueba que responde.

Los datos de la base de datos están en el disco del servidor y no dentro de la
imagen de Docker, porque Unraid trata esa imagen como algo que se puede borrar y
regenerar.

Cada día a las 4:00 se hace una copia de la base de datos (`deploy/backup.sh`),
comprimida, y se guardan 30 días. La copia se escribe primero con otro nombre y
se renombra al final, así una copia a medias nunca parece buena. Comprobé que se
puede restaurar: la restauré en una base de datos aparte y estaban las 47
sesiones y las 689 series de la prueba.

## Cómo se ha probado

- **40 pruebas del backend** (`backend/tests/`, con pytest) contra una MariaDB
  real en Docker, no contra una simulación. Cubren el registro y el login, la
  subida sin duplicados, los conflictos, la validación de datos, que una sesión
  rota no deje nada a medias, la restauración exacta, el buzón, la cuenta maestra y,
  en todas las rutas, que una cuenta no vea ni pise los datos de otra.
- **13 pruebas de la sincronización y la cuenta en la app** (`tests/sync.test.js`) con un
  servidor simulado que sigue las mismas reglas: primera subida, restaurar en un
  móvil vacío, que gane la rutina más reciente, que nunca se pise una sesión del
  móvil y que un token caducado pida volver a entrar.
- **Las pruebas importantes las he roto a propósito** para ver que se ponen en
  rojo. Por ejemplo, quité el filtro por usuario del listado de sesiones y la
  prueba anti-IDOR falló, que es lo que tiene que pasar. Una prueba que pasa
  siempre no protege nada.
- **Con datos reales de la app.** Generé dos meses de historial con la propia app
  y lo subí entero: 47 sesiones, 3 rutinas y 12 ejercicios, sin un solo rechazo,
  y volvieron idénticos.
- **En el navegador y en un iPhone de verdad.** Crear cuenta, subir, borrar todo
  lo local, volver a entrar y recuperarlo. En el iPhone también probé entrenar en
  modo avión: el cambio queda pendiente y se sube solo al volver la conexión.

## Líneas de futuro

Lo he dejado preparado para crecer, pero estas mejoras se harán cuando hagan
falta (están en `IDEAS_APARCADAS.md` con la condición para retomarlas):

- Sincronizar también nutrición, diario y perfil.
- Recuperar la contraseña por email (mientras, la cuenta maestra la resetea).
- Descargar solo lo nuevo desde la última sincronización, en vez del historial
  entero, si el número de usuarios crece.
- Una segunda copia de seguridad en otro disco o en otra máquina.
