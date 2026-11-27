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
