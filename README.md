# Fix_Go

## Plataforma Web para la Gestión de Talleres Mecánicos

Fix_Go es una plataforma web para la interacción entre clientes y talleres mecánicos. Permite gestionar usuarios, talleres, vehículos, citas, mecánicos, horarios, seguimiento de servicios, evidencias y reseñas.

El proyecto está en desarrollo y ya integra flujos funcionales para cliente,
taller y mecánico, con persistencia MySQL. Las funciones implementadas, sus
pruebas y las validaciones pendientes se detallan en `PROJECT_STATUS.md`.

---

# 1. Estado funcional

El objetivo de Fix_Go es desarrollar una plataforma que permita centralizar la gestión de servicios relacionados con talleres mecánicos.

La plataforma contempla diferentes tipos de usuarios:

- Administrador
- Taller
- Mecánico
- Cliente

El código actual incluye registro e inicio de sesión, protección por rol,
vehículos, talleres, categorías, citas y disponibilidad, gestión de mecánicos,
seguimiento del vehículo, evidencias, historial por vehículo, reseñas, foro y panel de
administración. El administrador puede gestionar cuentas, talleres y consultar
la afiliación de mecánicos; las categorías se siguen administrando desde su módulo.

---

# 2. Arquitectura

El proyecto utiliza una arquitectura cliente-servidor:

```text
                    FIX_GO

              ┌─────────────────┐
              │    FRONTEND     │
              │ React + Vite    │
              └────────┬────────┘
                       │
                    Axios
                       │
                       ▼
              ┌─────────────────┐
              │     BACKEND     │
              │ Node + Express  │
              └────────┬────────┘
                       │
                    mysql2
                       │
                       ▼
              ┌─────────────────┐
              │    MySQL        │
              │    Docker       │
              └─────────────────┘
Roles

El sistema contempla los siguientes roles:

Administrador
Taller
Mecánico
Cliente

Funcionalidades implementadas (el proyecto sigue en desarrollo):

- Registro, inicio de sesión, JWT y autorización por roles.
- Paneles de cliente, taller y mecánico; administración inicial de categorías.
- Consulta y gestión de talleres, categorías y mecánicos.
- Perfiles de cliente y taller, cambio autenticado de contraseña, foto de cuenta,
  logo y portada del taller.
- Vehículos y citas con horarios y disponibilidad. Clientes y talleres pueden
  reprogramar o cancelar citas pendientes/aceptadas si aún no tienen avances;
  la API vuelve a validar horarios, propiedad y conflictos al guardar.
- Seguimiento por cita: el mecánico registra avances; el taller consulta el
  último progreso en sus citas y el cliente lo consulta en el detalle de cita.
  El estado del vehículo se mantiene separado del estado general de la cita.
- Historial de servicios por vehículo y detalle completo de cita, con evidencias
  privadas de los avances.
- Reseñas de citas finalizadas y consulta pública de reseñas, promedio y cantidad.
- Administración protegida de usuarios y talleres, con búsqueda, filtros,
  edición, activación/desactivación e invalidación de sesiones al cambiar roles.
- Directorio administrativo de mecánicos con sus afiliaciones a talleres.
- Frontend React/Vite, API Node/Express y persistencia MySQL mediante Docker.

Las migraciones `008_resenas_por_cita.sql`, `009_version_sesion_usuario.sql` y
`010_estado_taller.sql` están aplicadas en la base habitual `taller_mecanico`.
El estado de pruebas, validaciones visuales pendientes y próximos requerimientos
se mantienen en `PROJECT_STATUS.md`.

## Flujo principal implementado

Registro
   ↓
Login
   ↓
Autenticación JWT
   ↓
Dashboard Cliente
   ↓
Consulta de Talleres
   ↓
Perfil del Taller
   ↓
Mis Vehículos
   ↓
Registrar y administrar vehículos
   ↓
Agendar cita con disponibilidad
   ↓
Asignar y confirmar mecánico
   ↓
Registrar avances y evidencias
   ↓
Consultar detalle, historial y reseñas
Estructura general
Fix_Go/
│
├── README.md
├── AGENTS.md
├── PROJECT_STATUS.md
│
├── backend/
│
├── frontend/
│
└── docker-compose.yml

Ejecución
Backend
cd backend
npm install
npm run dev
Frontend
cd frontend
npm install
npm run dev
Docker
docker compose up -d

Comprobar contenedores:

docker ps

Detener contenedores:

docker compose down

No utilizar docker compose down -v sin confirmar previamente que no se perderán datos.

Base de datos

El script de la base de datos se encuentra en:

backend/base_de_datos.sql

La conexión depende de la configuración de Docker y de las variables de entorno utilizadas por el backend.

Variables de entorno

Las credenciales y secretos deben mantenerse en archivos .env.

Ejemplo:

DB_HOST=
DB_PORT=
DB_USER=
DB_PASSWORD=
DB_NAME=
JWT_SECRET=

No subir archivos .env al repositorio.

## Siguientes prioridades

- Revisar seguridad y preparar una lista verificable para producción.
- Incorporar disponibilidad basada en los mecánicos asignados.
- Completar validación visual de las pantallas administrativas en navegador.
- Añadir recuperación de contraseña e invitación segura de mecánicos.
- Validar visualmente los cambios recientes de progreso y los flujos de horario
  y perfil que aún no cuentan con evidencia manual.
- Definir un proceso repetible de migraciones y una suite común de ejecución.
- Otras funciones no confirmadas en el codigo siguen pendientes; el foro de comentarios ya esta implementado y probado en QA.


## Altas administrativas y restablecimiento de contrasenas

En `/admin/usuarios`, el administrador puede crear clientes, propietarios con su establecimiento y mecanicos afiliados, y desde el directorio puede generar una contrasena temporal para cuentas no administrativas. La clave temporal se muestra una sola vez y obliga al usuario a establecer una nueva antes de usar rutas privadas.

La columna de cambio obligatorio se incorpora mediante `backend/migrations/011_cambio_obligatorio_password.sql`. La migracion se aplico en `taller_mecanico` el 2026-11-27 despues de generar y verificar un respaldo completo; el detalle de la columna y las comprobaciones posteriores se registra en `PROJECT_STATUS.md`.

## Notificaciones internas

Las notificaciones persistentes para clientes, talleres y mecanicos utilizan `backend/migrations/012_notificaciones_internas.sql`, aplicada en `taller_mecanico` el 2026-11-27 despues de generar y verificar un respaldo. La API protegida ofrece `GET /api/notificaciones`, `GET /api/notificaciones/no-leidas`, `PATCH /api/notificaciones/:id/leida` y `PATCH /api/notificaciones/leidas`; cada usuario solo consulta y actualiza sus propios registros. Las notificaciones se generan dentro de las transacciones de citas, confirmaciones, asignaciones y avances de vehiculo. El respaldo, SHA-256 y las verificaciones se documentan en `PROJECT_STATUS.md`.

## Foro de comentarios

El foro esta disponible para usuarios autenticados de todos los roles en `/foro`, con detalle de publicacion en `/foro/publicaciones/:id`. Permite listar publicaciones paginadas, publicar, comentar, editar contenido propio y eliminar contenido propio. Los administradores pueden eliminar publicaciones y comentarios de cualquier autor. El backend limita los titulos a 255 caracteres, las publicaciones a 10,000 y los comentarios a 5,000; comprueba la identidad desde el JWT y usa consultas parametrizadas. El contenido se presenta como texto de React, sin insertar HTML. Al borrar una publicacion, sus comentarios se borran primero dentro de la misma transaccion. Se reutilizan `foro_publicaciones` y `foro_comentarios`; no se agregaron tablas, columnas ni migraciones. Rutas API y validaciones QA estan registradas en `PROJECT_STATUS.md`.

## Progressive Web App (PWA)

FixGo genera un Web App Manifest y un Service Worker con `vite-plugin-pwa`. La app declara modo `standalone`, idioma `es-MX`, colores de marca, orientación adaptable y los iconos propios PNG de 192x192, 512x512, maskable 512x512, favicon y Apple Touch Icon. El logo maestro está en `frontend/src/assets/fixgo-logo-master.png`; se regeneran los tamaños con `cd frontend` y `npm run generate:pwa-icons`.

Para probar la compilación PWA localmente (Service Worker habilitado en `localhost`):

```bash
cd frontend
npm run generate:pwa-icons
npm run build
npm run verify:pwa-build
npm run preview -- --host 127.0.0.1
```

Abre `http://127.0.0.1:4173` y prueba una ruta interna directamente, por ejemplo `/cliente/citas`. Para producción, publica `frontend/dist` bajo HTTPS y configura el servidor estático para entregar `index.html` en rutas de React Router, excluyendo `/api/`. `vite preview` ya aplica el fallback SPA.

Define `VITE_API_URL` al compilar para apuntar a la API HTTPS de producción (o a `/api` si el host usa un proxy inverso). La URL es configuración pública del cliente; no debe contener secretos. Configura CORS en el backend para el origen del frontend cuando sean dominios distintos.

El Service Worker precarga únicamente el shell compilado y recursos estáticos. Usa `index.html` como fallback de navegación y excluye `/api/`. No hay caché dinámica de API, datos privados ni operaciones diferidas; las acciones requieren respuesta del servidor y deben repetirse manualmente si fallan por conexión. FixGo muestra el estado de conexión y explica que no se guardaron cambios sin confirmación. Las versiones nuevas se anuncian y esperan la acción del usuario para actualizar y recargar.

Chrome y navegadores compatibles pueden ofrecer **Instalar FixGo**. Si no envían el evento de instalación, **Cómo instalar** muestra los pasos del menú del navegador. En iOS, abrir en Safari, usar **Compartir** y elegir **Añadir a pantalla de inicio**. La instalación y las notificaciones de actualización deben validarse manualmente en los navegadores y dispositivos de destino; HTTPS es requisito para producción (localhost está permitido para desarrollo).

## Despliegue en Render

El archivo `render.yaml` prepara dos servicios: `fixgo-frontend` como Static Site y `fixgo-api` como Node Web Service. El frontend publica `frontend/dist`; el backend usa `npm ci` y `npm start`. Al crear la API por primera vez, Render genera `JWT_SECRET`; no se guarda ningún secreto en el repositorio. Revisa los dominios asignados antes del primer despliegue: si difieren de `https://fixgo-frontend.onrender.com` y `https://fixgo-api.onrender.com`, actualiza `CORS_ORIGINS` y `VITE_API_URL` en Render y vuelve a desplegar ambos servicios.

Build y Start:

| Servicio | Root Directory | Build Command | Start Command / Publish |
| --- | --- | --- | --- |
| API | `backend` | `npm ci` | `npm start` |
| Frontend | `frontend` | `npm ci && npm run generate:pwa-icons && npm run build` | Static Site; publicar `dist` |

Variables del backend: `NODE_ENV=production`, `JWT_SECRET` (generado, mínimo 32 caracteres), `DB_HOST`, `DB_PORT=4000`, `DB_USER` (usuario completo con el prefijo que da TiDB Cloud), `DB_PASSWORD`, `DB_NAME=taller_mecanico`, `DB_SSL=true`, `DB_SSL_CA_PATH=/etc/secrets/isrgrootx1.pem` y `CORS_ORIGINS` (origen HTTPS exacto del frontend, sin ruta). Render debe tener un Secret File llamado `isrgrootx1.pem`, cargado desde el archivo local del mismo nombre; Render lo expone bajo `/etc/secrets/`. El archivo contiene un certificado público, no una clave privada ni una contraseña. El backend valida la cadena CA, exige validación del certificado del servidor y TLS 1.2 como mínimo. Como alternativa, `DB_SSL_CA` acepta el contenido PEM en una variable, pero no una ruta. No coloques contraseñas ni JWT secrets en archivos versionados. Render inyecta `PORT`; no se debe fijar manualmente. Variables de compilación del frontend: `VITE_API_URL=https://<dominio-api-asignado>/api`; es pública y no debe contener secretos. La configuración de Blueprint utiliza los dominios previstos arriba.

La base de producción prevista es TiDB Cloud Starter en modo MySQL Compatible, con endpoint público accesible desde Render y TLS obligatorio. Usa el host y usuario prefijado que muestra TiDB Cloud, puerto `4000`, y un usuario de aplicación de privilegios mínimos. No apuntes a `localhost`, a Docker de desarrollo ni a un respaldo real. `backend/base_de_datos.sql` es el esquema completo para instalación nueva, con 17 tablas: `usuarios`, `talleres`, `horarios_taller`, `categorias`, `taller_categoria`, `mecanicos_taller`, `horarios`, `afiliaciones`, `vehiculos`, `citas`, `notificaciones`, `estados_vehiculo`, `historial_vehiculo`, `evidencias`, `resenas`, `foro_publicaciones` y `foro_comentarios`. El esquema incluye los cambios de las migraciones 001–012 y se debe importar una sola vez en la base vacía; no ejecutes luego las migraciones sobre esa instalación. No existe un ejecutor de migraciones en el proyecto; para una base heredada se debe inspeccionar y planificar cada migración con respaldo previo, sin ejecutar el script completo a ciegas.

Render health check: `GET /api/health` realiza `SELECT 1` y responde 200 solo cuando la conexión MySQL funciona. React Router usa la regla Rewrite `/*` → `/index.html`, incluida en `render.yaml`. El backend acepta únicamente el origen definido en `CORS_ORIGINS` en producción. La PWA precachea solo recursos estáticos compilados, nunca la API ni respuestas autenticadas; los despliegues deben mantenerse bajo HTTPS.

**Archivos subidos:** perfiles, logos/portadas y evidencias se guardan en el sistema de archivos local del backend. Antes de aceptar cargas en producción, adjunta un disco persistente a la API montado en `/var/data` y configura `PERFILES_DIR=/var/data/perfiles`, `TALLERES_DIR=/var/data/talleres` y `EVIDENCIAS_DIR=/var/data/evidencias`. Sin almacenamiento persistente, esos archivos pueden perderse en un redeploy o reinicio; el Blueprint no crea un disco ni presupone un plan de pago.

**Configuración manual:** crear y asegurar la instancia TiDB Cloud Starter en modo MySQL Compatible; cargar el archivo `isrgrootx1.pem` como Secret File en el servicio de API de Render; completar credenciales de conexión en el dashboard; comprobar TLS, firewall/lista de IP de salida y permisos; revisar los dominios reales y los valores CORS/API; adjuntar y configurar el disco para archivos; crear el primer usuario administrador mediante el procedimiento existente, ya que no hay credenciales productivas predefinidas. No importar datos de desarrollo ni los respaldos del repositorio.

## Tutoriales para talleres y mecánicos

Las rutas `/taller/tutoriales` y `/mecanico/tutoriales` permiten subir videos MP4 o WebM de hasta 100 MiB, consultar los tutoriales gratuitos publicados y administrar los videos propios. La API `/api/tutoriales` requiere JWT y los roles `taller` o `mecanico`; el autor debe tener un taller activo o una afiliación vigente. Los archivos se sirven únicamente a usuarios autorizados. Tres tutoriales gratuitos externos se enlazan a YouTube con atribución a ChrisFix.

Para una instalación nueva, `backend/base_de_datos.sql` incluye la tabla. Para una base existente, aplicar una sola vez `backend/migrations/013_tutoriales.sql` después de un respaldo. En la base local se aplicó el 2026-11-30 tras respaldar en `backups/fix_go_pre_013_2026-11-30.sql` (SHA-256 `20F62049C0A724FC4C8F759D07FA7199F31D23E78E0EFEFD919F319EBE585470`); se verificaron 18 tablas y 14 columnas de `tutoriales`. No se aplicó en producción.

En desarrollo, los videos se guardan en `TUTORIALES_DIR` o en `backend/uploads/tutoriales`. En Render, `TUTORIAL_STORAGE=r2` exige un bucket privado de Cloudflare R2 y las variables `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. La subida pasa por un archivo temporal que se borra después de enviar el objeto a R2; la reproducción usa un enlace firmado de 30 minutos tras verificar JWT y acceso. Sin R2 configurado, la API rechaza nuevas cargas y los cobros reales permanecen deshabilitados. Los videos de pago se guardan como borradores hasta que el creador acepta la versión vigente del acuerdo comercial y los cobros están configurados.

## Base para ventas de tutoriales (2026-11-30)

La migración `backend/migrations/014_tutoriales_ventas.sql` añade el precio en centavos, el estado `retirado` y `tutorial_compras`. Una instalación nueva ya incluye esos campos en `backend/base_de_datos.sql`. En MySQL local se aplicó tras respaldar `backups/fix_go_pre_014_2026-11-30.sql` (SHA-256 `DB62FB19D9020222C18628CE08D9654C55820B0AF2F8C5C49FE105FCBE950CF5`); se verificaron 19 tablas y 16 columnas en `tutoriales`. Producción no se modificó.

El formulario permite fijar un precio en MXN para un video de pago, que permanece como borrador. El backend reserva la visualización de un video de pago para su creador o un comprador con registro `aprobado`; impide borrar un video con compras y permite retirarlo del catálogo sin eliminar el archivo. `backend/services/tutorialComisiones.js` calcula 55 % para el creador y 45 % para FixGo sobre el neto real después de la tarifa del procesador, en centavos.

**Cobros reales aún desactivados:** Checkout Pro utiliza Orders API, que coincide con la configuración de la aplicación FixGo en Mercado Pago. La migración `015_tutorial_intentos_pago.sql` separa cada intento de compra; `016_tutorial_orders.sql` cambia el identificador de preferencia por el de order. Ambas están aplicadas en MySQL local de desarrollo, con respaldo previo. Producción no se modificó.

### Checkout de tutoriales y preparación de producción

`POST /api/tutoriales/:id/comprar` crea una order `ORDTST` con el precio guardado en MySQL y devuelve el `checkout_url`. `POST /api/tutoriales/pagos/webhook` exige firma HMAC y consulta la order en Mercado Pago antes de acreditar acceso. `POST /api/tutoriales/pagos/reconciliar` permite al comprador autenticado verificar sus orders pendientes directamente con Mercado Pago cuando abre la página; no confía en el estado del navegador. El acceso se conserva tras una notificación repetida y se revoca ante reembolso o contracargo. `GET /api/tutoriales/mis-compras` muestra las compras de la cuenta.

En la prueba local se aprobó una order de $100 MXN con credenciales de prueba. Mercado Pago devolvió `processed/accredited`; FixGo verificó la order, aprobó la compra y sirvió el video WebM al comprador. La notificación automática no apareció en el monitor de Webhooks; la consulta autenticada resolvió el acceso. Se probó también un webhook firmado simulado y su repetición. El 55/45 se calcula sobre el neto real, que Orders API no devuelve directamente: las columnas de comisión permanecen nulas hasta conciliar el reporte de Mercado Pago. No hay transferencia al creador implementada.

Para producción faltan recepción automática y monitoreo de Webhooks, conciliación del neto y liquidaciones, términos comerciales versionados, y pruebas de reembolsos/contracargos con Orders. `NODE_ENV=production` bloquea este checkout. Nunca se debe usar `MP_ACCESS_TOKEN_TEST` para cobros reales.
Las migraciones 015–018 agregan historial de orders, conciliaciones con el reporte de Mercado Pago, liquidaciones y fecha de aceptación comercial. Las 013–018 están aplicadas solo en MySQL local; producción requiere respaldo y ejecución controlada. El panel `/admin/tutoriales` registra el neto real y los pagos hechos a creadores. `docs/tutoriales_cobros.md` describe la salida a producción.
