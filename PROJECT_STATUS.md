# PROJECT STATUS - Fix_Go

## Foro de comentarios - 2026-11-27

**Implementado:**

- Foro para los cuatro roles autenticados, con listado reciente paginado, detalle con comentarios, creacion, edicion propia, comentario y borrado propio. El administrador puede borrar publicaciones y comentarios de cualquier usuario.
- API bajo `/api/foro`: `GET /publicaciones?pagina=&limite=`, `GET /publicaciones/:id`, `POST /publicaciones`, `PATCH /publicaciones/:id`, `DELETE /publicaciones/:id`, `POST /publicaciones/:id/comentarios`, `PATCH /comentarios/:id` y `DELETE /comentarios/:id`.
- La identidad del autor procede de `req.usuario`; los intentos de editar o borrar contenido ajeno devuelven 404. El router exige JWT en todas las operaciones. Las publicaciones validan titulo no vacio (maximo 255 caracteres), contenido no vacio (10,000) y comentarios no vacios (5,000). IDs y paginacion se validan; las consultas usan parametros. La vista renderiza el contenido en nodos de texto de React y no interpreta HTML.
- El borrado de una publicacion bloquea su fila y elimina primero comentarios y despues publicacion en una transaccion. El alta de comentarios bloquea la publicacion para coordinarse con su borrado. Los formularios evitan envios repetidos mientras la solicitud esta en curso.
- Se reutilizan las tablas declaradas `foro_publicaciones` y `foro_comentarios`; no se modifico `backend/base_de_datos.sql`, no se crearon migraciones y no se altero `taller_mecanico`.
- Frontend en `/foro` y `/foro/publicaciones/:id`, con formularios, acciones por autor/rol, confirmacion de borrado, paginacion, estados vacios/error/carga y estilos responsive. Navbar incluye el acceso para cliente, taller, mecanico y administrador.

**Pruebas automatizadas en QA aislado:**

- `node backend/tests/citas.horarios.integration.cjs --run --foro`: 37 casos HTTP/MySQL existentes de citas y 7 grupos de verificaciones del foro aprobados. El runner verifico MySQL temporal en tmpfs, sin volumen, sin `.env` y sin usar configuracion de la base habitual.
- Se cubrieron listado/paginacion, detalle y comentarios, acceso anonimo, alta, edicion propia, rechazo de contenido ajeno, suplantacion de autor, moderacion administrativa, comentario y edicion, rechazo de vacios y limites, IDs invalidos/inexistentes, borrado transaccional de comentarios al borrar publicacion y conteos sin cambios en usuarios, talleres, vehiculos, citas, historial, resenas y notificaciones.
- `node --check` de controlador, rutas y pruebas: aprobado. `npm run lint` y `npm run build` del frontend: aprobados.

**Pendiente:** validacion visual manual en navegador en escritorio y movil. La proteccion contra XSS se basa en renderizado de texto escapado por React; no se habilita HTML enriquecido. El esquema no contempla respuestas anidadas ni historial de moderacion; no forman parte de esta implementacion.

## Notificaciones internas — 2026-11-27

**Implementado:**

- Migracion 012 aplicada en `taller_mecanico`; crea la tabla persistente `notificaciones` con FK a `usuarios` y `citas`, indices por usuario/fecha y usuario/lectura y estado de lectura. La tabla tambien se incluye en `backend/base_de_datos.sql` para instalaciones nuevas.
- API autenticada para clientes, talleres y mecánicos: `GET /api/notificaciones`, `GET /api/notificaciones/no-leidas`, `PATCH /api/notificaciones/:id/leida` y `PATCH /api/notificaciones/leidas`. La identidad siempre procede de `req.usuario`; IDs ajenos no permiten consultar ni marcar registros. Si falta la migración, la API informa HTTP 503 y la generación no interrumpe operaciones ya existentes.
- Se integró la creación transaccional de avisos en las operaciones de citas y seguimiento. El taller recibe avisos por nuevas citas, acciones del cliente, confirmación del mecánico y avances. El cliente recibe aceptación, reprogramación/cancelación del taller, confirmación del mecánico, avances y finalización. El mecánico recibe asignación, reprogramación y cancelación por el taller. Se excluye al actor cuando es también destinatario; la confirmación repetida no crea avisos duplicados.
- Navbar con acceso y contador de no leídas para los tres roles; pantalla de notificaciones con lectura individual/masiva, fecha y navegación hacia la cita o panel correspondiente.

**Archivos de esta implementación:** `backend/migrations/012_notificaciones_internas.sql`, `backend/base_de_datos.sql`, `backend/services/notificaciones.js`, `backend/controllers/notificacionController.js`, `backend/routes/notificacionRoutes.js`, `backend/app.js`, `backend/controllers/citaController.js`, `backend/controllers/historialController.js`, `backend/tests/notificaciones.integration.cjs`, `backend/tests/citas.horarios.integration.cjs`, `backend/tests/citas.horarios.test.cjs`, `frontend/src/App.jsx`, `frontend/src/components/Navbar.jsx`, `frontend/src/pages/Notificaciones.jsx`, `frontend/src/styles/Notificaciones.css`, `README.md` y `PROJECT_STATUS.md`.

**Validación automatizada en QA aislado:**

- `node backend/tests/citas.horarios.integration.cjs --run --notificaciones`: migración aplicada dos veces en MySQL 8 temporal con tmpfs y sin volúmenes, 37 casos existentes de citas y 6 grupos de verificaciones de notificaciones aprobados. Se cubrieron creación, asignación, aceptación, confirmación idempotente, avances, finalización, reprogramación, cancelación, autenticación/roles, aislamiento por usuario, contador, lectura individual/masiva y operación fallida sin aviso.
- El suite confirmó persistencia leyendo registros guardados en MySQL tras nuevas consultas. El runner verificó que no se carga `.env` ni se utiliza la configuración habitual. No se realizaron escrituras en `taller_mecanico`.
- `node backend/tests/citas.horarios.test.cjs`: 55/55 pruebas unitarias aprobadas.
- `node --check` en los controladores, servicios y runners modificados: aprobado. `npm run lint` y `npm run build` del frontend: aprobados.

### Aplicacion en la base habitual - 2026-11-27

- Respaldo completo previo: `backups/fix_go_mysql_pre_migracion_012_20261127T203530Z.sql`, 27,326 bytes, con estructura y datos de las 16 tablas previas y marca de fin de `mysqldump`. SHA-256: `BAD0CCFDF8904912A74C6AC63E1B47C7D77A11ED0AA299C0A2C82F8F3D3A0D6C`.
- Se confirmo MySQL 8.0.43, base `taller_mecanico`, contenedor `taller_mysql` y volumen `tallermecanico_mysql_data`. `notificaciones` no existia antes. Se ejecuto exclusivamente `012_notificaciones_internas.sql` en una sesion conectada a esa base.
- La tabla nueva quedo vacia. Sus ocho columnas, tipos, nulabilidad y defaults coinciden con la migracion; tiene PK `id`, indices `idx_notificaciones_usuario_fecha`, `idx_notificaciones_usuario_leida_fecha` e `idx_notificaciones_cita`, FKs `fk_notificaciones_usuario` y `fk_notificaciones_cita` a las PK correspondientes con `NO ACTION`, y CHECK `chk_notificaciones_leida` (`leida` in (0,1)). Engine InnoDB, collation `utf8mb4_0900_ai_ci`; `CHECK TABLE notificaciones` devolvio `OK`.
- Los conteos antes/despues de las 16 tablas preexistentes coinciden: afiliaciones 0, categorias 10, citas 6, estados_vehiculo 5, evidencias 2, foro_comentarios 0, foro_publicaciones 0, historial_vehiculo 7, horarios 13, horarios_taller 10, mecanicos_taller 3, resenas 1, taller_categoria 4, talleres 4, usuarios 21 y vehiculos 12. Despues hay 17 tablas contando la nueva tabla con 0 filas. La migracion solo contiene `CREATE TABLE IF NOT EXISTS`, sin DML sobre tablas existentes.
- Ademas, se compararon en memoria los bloques `INSERT` del respaldo previo y del volcado posterior para cada una de las 16 tablas; no hubo diferencias. No se escribio un segundo archivo de respaldo.
- Con la configuracion de backend, `tablaDisponible()` detecta la tabla. El GET anonimo a `/api/notificaciones` respondio HTTP 401, que confirma el montaje/proteccion de la ruta; no se consultaron notificaciones de cuentas reales ni se genero ninguna fila. El uso autenticado se validara en la interfaz cuando corresponda.

**Pendiente:** validacion visual manual de campana, contador y navegacion por rol. No se modificaron servicios, codigo de aplicacion ni otras migraciones durante la aplicacion.

## Estado general

🟡 PROYECTO EN DESARROLLO

Revisión documental: 2026-11-27. El inventario distingue implementación,
pruebas automatizadas y comprobaciones manuales. La validación visual del cambio
más reciente en el panel del taller y de las nuevas pantallas administrativas
queda pendiente.

El proyecto continúa en desarrollo y cuenta con una integración funcional entre
frontend, backend y MySQL. Los detalles por módulo y sus pruebas se registran en
esta bitácora; las validaciones visuales pendientes se indican expresamente.
Los apartados con fecha conservan la evidencia de cada etapa; el resumen actual
y «Pendientes conocidos» prevalecen cuando una comprobación posterior actualiza
el estado de una etapa anterior.

### Estado actual de los módulos solicitados recientemente

- **Progreso del vehículo:** el mecánico registra avances, incluido «Listo para
  entrega». El taller consulta el último avance en sus citas y el cliente lo
  consulta en «Ver detalle» de su cita. La consulta se ordena por fecha e ID;
  progreso y estado general de cita permanecen separados. La regresión HTTP/MySQL
  aislada verificó guardado, consulta del taller, persistencia, permisos y ausencia
  de duplicados. Queda pendiente la comprobación visual del último cambio en el
  panel del taller. La revisión manual del 2026-10-30 confirmó la vista de detalle
  del cliente y F5; el reporte más reciente del problema del cliente solo revisó
  el endpoint y controles en código, sin reproducir visualmente ese caso actual.
- **Reseñas:** funcionalidad implementada y probada en QA. La migración
  `008_resenas_por_cita.sql` se aplicó en `taller_mecanico`; se verificaron
  `resenas.cita_id INT NULL`, el índice UNIQUE `uq_resenas_cita` y la FK
  `fk_resenas_cita` hacia `citas(id)`. La integración conservó los datos y no
  insertó reseñas de prueba en la base habitual. La suite aislada aprobó 26
  comprobaciones HTTP/DB.
- **Perfiles:** hay perfil editable para cliente y taller, cambio de contraseña,
  foto de cuenta, y administración separada de los datos, logo y portada del
  taller. Existe `backend/tests/perfil.integration.cjs`, que prepara MySQL
  temporal y ejecuta migraciones de perfil y seguridad; aprobó 186 verificaciones
  durante el desarrollo administrativo. No se declara validación visual de estas
  pantallas.
- **Agendamiento:** el formulario de cliente consulta disponibilidad y permite
  reservar un slot, tipo y vehículo; la API revalida horarios y conflictos. La
  modificación y cancelación por cliente y taller también están implementadas;
  solo aplican a citas pendientes/aceptadas sin avances. La reprogramación vuelve
  a comprobar horario y conflictos bajo bloqueos transaccionales, conserva el
  mecánico asignado y reinicia su confirmación. Sin cambios de esquema. La suite
  histórica de 55 pruebas unitarias, 37 casos HTTP/MySQL y comprobación manual de
  agendamiento/F5 están en `backend/tests/citas.horarios.RESULTADOS.md`; las
  pruebas nuevas se registran al final de esta bitácora.
- **Taller y categorías:** gestión de talleres, perfiles públicos, categorías
  dinámicas y administración de categorías están implementados. El panel ahora
  administra usuarios, talleres y estados, y presenta un directorio general de
  mecánicos con sus afiliaciones; la validación visual administrativa queda
  pendiente.
- **Pruebas disponibles:** `citas.horarios.test.cjs` y los runners de integración
  para citas/historial, reseñas y perfiles cubren backend y MySQL aislado. Los
  runners de perfil/administración (186 verificaciones), citas/historial (196
  respuestas HTTP) y reseñas (26 comprobaciones) aprobaron en MySQL efímero.
  El `npm test` del backend sigue siendo un placeholder sin suite conectada.

### Pendientes conocidos

- Revisar visualmente el panel del taller después de la incorporación del último
  progreso, incluida la persistencia al recargar.
- Reproducir visualmente para un cliente la consulta de progreso y confirmar su
  actualización tras recargar y usar los controles disponibles.
- La corrección de autenticación está implementada y validada en QA. La
  preparación para producción continúa pendiente; la limitación de login usa
  memoria por proceso y falta validación visual del panel administrativo.
- En las interfaces de horarios de taller y mecánicos, asociación/desvinculación
  de mecánicos y perfiles, falta una validación visual completa si no hay evidencia
  posterior específica en esta bitácora. Las pruebas históricas de API no equivalen
  a esa comprobación.

## Revisión de seguridad — 2026-11-26

Revisión estática de rutas, middleware, controladores, servicios de archivos,
configuración y dependencias. No se modificó código ni se consultó o alteró la
base habitual. Se ejecutó una comprobación aislada del comportamiento de
`bcryptjs` ante contraseña ausente; no se ejecutaron suites de integración.

### Estado de remediacion — 2026-11-27

**Corregido y validado en QA aislado:**

- Login valida correo y contrasena antes de consultar/bcrypt; los rechazos de
  bcrypt se capturan. Correo inexistente, cuenta inactiva y clave incorrecta
  reciben el mismo 401 generico. Registro, cambio de clave y alta de mecanicos
  aplican minimo 12 caracteres Unicode y maximo 72 bytes UTF-8.
- Login limita 20 fallos por IP cada 15 minutos; no bloquea cuentas ni de forma
  permanente, y un login exitoso limpia el contador. El contador actual vive en
  memoria por proceso.
- JWT se restringe a HS256 y el middleware consulta estado, rol y
  `auth_version` en cada solicitud protegida. El cambio de clave incrementa la
  version y entrega token nuevo; desactivacion/reactivacion y cambios de rol
  revocan tokens anteriores.
- Registro/login/cambio de clave devuelven errores genericos; los registros
  internos omiten credenciales y tokens. MySQL en desarrollo se publica en
  `127.0.0.1:3306`; el puerto del servicio dentro de Docker sigue en 3306.

**Migraciones aplicadas y verificadas en la base habitual:**

- `009_version_sesion_usuario.sql`: `usuarios.auth_version INT UNSIGNED NOT NULL
  DEFAULT 0`. Antes de ejecutarla se verifico `taller_mecanico` en MySQL 8.0.43,
  sin la columna y con 20 cuentas. Tras aplicar, las 20 cuentas tienen version 0;
  no cambiaron contrasenas ni relaciones.
- Respaldo previo: `backups/fix_go_pre_009_2026-11-27T18-03-15Z.sql`, 26,935
  bytes, 16 tablas, 13 sentencias INSERT; SHA-256
  `4F5FB840DFD0519C54D8C30D72CE757CA05D31756DB75A2B83AD2D7622DD4431`.
- `010_estado_taller.sql`: se agrego `talleres.activo TINYINT(1) NOT NULL
  DEFAULT 1` porque el esquema solo tenia estado de usuario. Los cuatro talleres
  existentes quedaron activos; propietarios, afiliaciones, citas e historial
  permanecen separados y conservados.
- Respaldo previo a 010: `backups/fix_go_pre_010_2026-11-27T18-20-03Z.sql`,
  27,027 bytes, 16 tablas; SHA-256
  `E55453B6D87EA4F27CE307B69D529807C571F1D3120A11B68156578B7125EEAB`.
- Verificacion final: `auth_version` tipo `int unsigned`, NOT NULL, default 0;
  `talleres.activo` tipo `tinyint(1)`, NOT NULL, default 1. Conteos conservados:
  20 usuarios, 4 talleres, 3 afiliaciones mecanico-taller, 4 categorias-taller,
  6 citas, 1 resena, 7 avances y 2 evidencias. `CHECK TABLE` dio OK en las tablas
  de usuarios, talleres, citas, resenas, historial y evidencias.

**Pendiente de produccion:**

- El limitador en memoria no comparte intentos entre procesos/instancias. Antes
  de escalar se requiere almacenamiento distribuido y configurar proxies
  confiables. MySQL debe permanecer en red privada sin puerto publico; el bind
  loopback actual es solo para desarrollo.
- `docker-compose.yml` solo define MySQL; no hay contenedor de aplicacion para
  validar trafico entre servicios. El 2026-11-27 se recreo unicamente el servicio
  `mysql` mediante `docker compose up -d --no-deps --force-recreate mysql`. Ahora
  `docker port taller_mysql` devuelve `3306/tcp -> 127.0.0.1:3306`; el contenedor
  conserva el volumen `tallermecanico_mysql_data` montado en `/var/lib/mysql`.
  El respaldo previo completo es
  `backups/fix_go_mysql_pre_local_bind_2026-11-27T18-57-46-956Z.sql` (27,079
  bytes, 16 tablas, 13 sentencias INSERT), SHA-256
  `220971ECA9E0559FCAD5A25C7234D757A76338CCFD05A3A6A6B0FD1D70FD5E22`.
  Despues de recrear, las 16 tablas y sus conteos coinciden con los previos;
  `taller_mecanico` sigue disponible en MySQL 8.0.43. El backend, ejecutado en el
  host y configurado con `DB_HOST=localhost`, volvio a conectarse correctamente.
  No hay otro contenedor de aplicacion activo; el puerto interno de MySQL sigue
  siendo 3306 para futura comunicacion dentro de la red Docker.
- Los logins se validaron con usuarios QA. No se probaron credenciales reales
  de las 20 cuentas; su contrasena no se consulto ni se modifico. El esquema y
  la version predeterminada de todas las cuentas existentes quedaron verificados.

**Pruebas automatizadas ejecutadas en MySQL temporal QA (`tmpfs`, sin volumen,
sin `.env` y sin conexion a `taller_mecanico`):**

- `node backend/tests/perfil.integration.cjs`: 186 verificaciones aprobadas;
  incluyo migraciones 009 y 010 repetidas, login valido/malformado/incorrecto,
  contrasenas cortas y mayores a 72 bytes, limitacion de intentos, cuenta
  inactiva, revocacion por cambio de clave/rol, renovacion de sesion, API y UI
  administrativa, filtros, edicion, estado propio protegido y conservacion de
  citas, resenas, avances, evidencias y afiliaciones al desactivar talleres.
- `node backend/tests/citas.horarios.integration.cjs --run --historial`: 196
  respuestas HTTP aprobadas para citas, horarios, historial, evidencias,
  permisos y revocacion al desactivar/reactivar un mecanico.
- `node backend/tests/citas.horarios.integration.cjs --run --resenas`: 26
  comprobaciones HTTP/DB aprobadas con JWT versionados.
- `node --check` en controladores, middleware y runners modificados: aprobado.
- `npm run lint` y `npm run build` del frontend: aprobados. El primer build en
  sandbox fallo con `spawn EPERM`; la ejecucion autorizada fuera del sandbox
  completo el build.

Los hallazgos siguientes conservan el registro de la auditoria inicial del
2026-11-26. El estado vigente es esta remediacion; la preparacion para
produccion continua pendiente.

### Hallazgos originales de la auditoria

1. **Alto — petición de login malformada puede detener el backend.** En
   `backend/controllers/authController.js` (`login`, líneas 78–103), el callback
   de MySQL es `async` y espera `bcrypt.compare` sin validar `password` ni capturar
   el rechazo. Para un correo existente y contraseña ausente/no textual,
   `bcryptjs` rechaza con `Illegal arguments`; al no manejarse la promesa en el
   callback, Node 24.14.0 termina el proceso por rechazo no manejado. La prueba
   aislada confirmó el rechazo y la terminación bajo la configuración Node usada.
   Una petición pública puede, por tanto, causar denegación de servicio. Validar
   campos antes de consultar y capturar errores en toda ruta asíncrona.
2. **Medio — credenciales sin política suficiente ni defensa ante intentos.**
   `backend/controllers/authController.js` (`register`, líneas 23–52) no exige
   longitud mínima ni límite de bytes para la contraseña; `login` tampoco valida
   el formato/campos y no tiene limitación de intentos. `bcryptjs` trunca a 72
   bytes UTF-8, pero el cambio de contraseña valida hasta 72 caracteres JS
   (`cambiarPassword`, líneas 189–195). Contraseñas vacías/cortas son admitidas
   al registrarse y claves largas pueden colisionar por truncamiento; sin
   limitación se facilita fuerza bruta. Aplicar validación común por bytes,
   política de contraseña y limitación por IP/cuenta; usar respuesta genérica de
   autenticación.
3. **Medio — no se revocan sesiones ni se rechazan cuentas inactivas.**
   `login` selecciona por correo sin filtrar `activo` (`authController.js:82–103`)
   y `backend/middleware/authMiddleware.js:15–24` solo verifica firma/expiración,
   sin comprobar estado o versión de sesión del usuario. Una cuenta marcada
   inactiva todavía puede iniciar sesión; un JWT emitido conserva rol y acceso
   hasta 8 horas incluso tras desactivación o cambio de rol/contraseña. Verificar
   estado de cuenta en autenticación y añadir revocación/versionado de sesiones.
4. **Medio — MySQL se publica en todas las interfaces del host.**
   `docker-compose.yml:13–17` publica `3306:3306` y conserva volumen persistente.
   Un host accesible desde una red expone el servicio MySQL; el acceso efectivo
   depende del firewall y de las cuentas/orígenes permitidos, que no se
   inspeccionaron. Para desarrollo local, enlazar el puerto a `127.0.0.1`; en
   despliegue, mantener MySQL en una red privada y limitar cuentas/orígenes.
5. **Bajo — errores internos expuestos en autenticación.**
   `backend/controllers/authController.js:55–58, 68–72, 87–90` devuelve
   `err.message`/`error.message` al cliente durante registro e inicio de sesión.
   Errores SQL pueden revelar nombres y detalles del esquema. Responder con
   mensajes genéricos y conservar el detalle solo en logs internos.

### Protecciones confirmadas en código y evidencia previa

- La creación pública rechaza el rol `administrador`; las rutas administrativas
  de categorías requieren JWT y ese rol (`backend/routes/categoriaRoutes.js`).
- Las rutas de cliente, taller y mecánico tienen middleware de rol; las consultas
  de vehículos, citas, talleres, historial y evidencias derivan propiedad de
  `req.usuario.id` y aplican filtros por propietario/asociación.
- Las consultas SQL revisadas usan placeholders. Los fragmentos dinámicos
  observados son constantes o listas de columnas/condiciones controladas por el
  servidor; no se encontró una ruta de inyección SQL en esta revisión.
- Las evidencias son privadas: el endpoint comprueba cita, avance, evidencia y
  cliente propietario; no se expone el directorio como estático. Subidas limitan
  tamaño/cantidad, comprueban MIME y firma del archivo, usan nombres UUID y se
  guardan fuera de rutas públicas. Las imágenes de perfil y taller también
  validan tipo, firma, tamaño y propiedad; logo/portada son recursos públicos
  intencionales.
- JWT expira en 8 horas y las rutas React privadas complementan, pero no
  sustituyen, la autorización backend. Los errores 500 de la mayoría de los
  controladores no devuelven el mensaje SQL al cliente.
- `.env` y secretos locales están excluidos por `.gitignore`; Git solo rastrea
  archivos `.env.example` con valores de reemplazo. No se encontraron secretos
  productivos rastreados en el inventario comprobado.

### Dependencias y aspectos no verificados

- `npm audit --json` ejecutado el 2026-11-26 en `backend/`: **0 vulnerabilidades**
  (0 críticas, altas, moderadas o bajas). Esto supersede el informe histórico del
  2026-10-13, que reportaba cinco paquetes vulnerables; no se cambió el lockfile.
- `app.js:9` configura CORS con los valores predeterminados (`*`). No se comprobó
  un robo de sesión por CORS: el frontend usa Bearer en `localStorage`, no
  cookies; aun así, definir una lista de orígenes antes del despliegue público.
- No se inspeccionaron los grants efectivos de MySQL, la fortaleza del `JWT_SECRET`
  local, el firewall/red del host Docker ni una instancia de producción. No se
  ejecutaron pruebas de penetración ni las suites completas.
- Actualización 2026-11-27: la cuenta activa, la versión JWT y los roles ya se
  comprueban en cada ruta protegida; el panel administrativo se implementó y
  aprobó en QA. La validación visual y el almacenamiento compartido del limitador
  antes de producción permanecen pendientes.

## Infraestructura

- [x] Git
- [x] GitHub
- [x] Node.js
- [x] React
- [x] Vite
- [x] Express
- [x] MySQL
- [x] Docker
- [x] Axios
- [x] JWT

## Autenticación

- [x] Registro de usuarios
- [x] Inicio de sesión
- [x] JWT
- [x] Middleware de autenticación
- [x] Identificación del usuario
- [x] Identificación del rol
- [x] Redirección según rol
- [x] `AuthContext` centraliza token, rol, autenticación, login y logout
- [x] Reconstrucción y limpieza de sesión desde `localStorage`
- [x] Persistencia de sesión validada después de recargar con F5
- [x] `ProtectedRoute` exige autenticación y restringe uno o varios roles
- [x] Rutas React protegidas para cliente, taller, mecánico y administrador
- [x] Logout funcional con limpieza de sesión y redirección al login
- [x] Rutas privadas bloqueadas sin sesión
- [x] Rutas privadas bloqueadas después de logout y botón Atrás
- [x] Detección y rechazo de rol manipulado en `localStorage`
- [x] Manejo de token inválido con limpieza de sesión
- [x] Interceptor Axios agrega automáticamente `Authorization: Bearer <token>`
- [x] Respuestas 401 limpian la sesión sin cerrar sesión ante 403
- [x] Navegación por rol validada manualmente con cliente, taller y mecánico
- [x] Lint global del frontend aprobado
- [x] Build de Vite aprobado

La respuesta 403 no cierra la sesión. La protección React mejora la
navegación y la experiencia de usuario; la autorización real permanece en el
backend. La fase fue validada manualmente con los roles cliente, taller y
mecánico, incluyendo acceso directo, F5, logout, botón Atrás, sesión ausente,
rol local manipulado y token inválido. La ruta de administrador permanece
protegida; no se habilitó ningún flujo público para crear administradores.

## Roles

- [x] Cliente
- [x] Taller
- [x] Mecánico
- [x] Administrador

Las interfaces principales de cliente, taller y mecánico están implementadas.
El panel de administrador gestiona categorías; los demás módulos administrativos
siguen pendientes.

## Cliente

### Dashboard

- [x] Dashboard del cliente
- [x] Consulta de talleres
- [x] Tarjetas de talleres
- [x] Navegación inferior

### Talleres

- [x] Lista de talleres
- [x] Perfil del taller
- [x] Información del taller
- [x] Agendar cita (flujo básico de creación)

### Vehículos

- [x] Mis vehículos
- [x] Consultar vehículos
- [x] Registrar vehículo
- [x] Guardar vehículo en MySQL
- [x] Editar vehículo
- [x] Eliminar vehículo
- [x] Control de propiedad de vehículos por usuario autenticado
- [x] Validación CRUD con dos usuarios diferentes

La propiedad se obtiene mediante `req.usuario.id`. GET por ID, PUT y DELETE
restringen las operaciones por `cliente_id`; el frontend no controla la
propiedad del vehículo. El aislamiento entre dos usuarios fue validado y la
persistencia se comprobó directamente en MySQL.

### Citas

- [x] Crear cita mediante `POST /api/citas`
- [x] Consultar citas propias mediante `GET /api/citas/mias`
- [x] Diseño ampliado de citas definido
- [x] Migración `001_expandir_citas_y_horarios_taller.sql` preparada y probada en QA
- [x] Migración 001 aplicada y validada en `taller_mecanico`
- [x] Columnas de tipo, descripción y duración activas en la base real
- [x] `POST /api/citas` adaptado al modelo ampliado
- [x] Tipos `diagnostico` y `reparacion` validados por el backend
- [x] Duraciones de 60/120 minutos determinadas por el backend
- [x] Conflictos por intervalos de taller y vehículo validados
- [x] Creación transaccional con bloqueo de taller y vehículo
- [x] `GET /api/citas/disponibilidad` implementado y validado
- [x] Slots backend de 30 minutos según horario, tipo y citas activas
- [x] Cancelar cita
- [ ] Modificar cita
- [x] Consultar y seleccionar disponibilidad desde el formulario de agendamiento
- [x] Revalidar disponibilidad y conflictos al guardar la cita

La creación está restringida al rol `cliente`. `cliente_id` se obtiene del
JWT, el vehículo debe pertenecer al usuario autenticado, el taller debe existir
y la fecha debe ser válida y futura. Las citas se crean en estado `pendiente`
con `mecanico_id` en `NULL`. El backend acepta `diagnostico` y `reparacion`,
asigna respectivamente 60 y 120 minutos, y exige una descripción de hasta
2,000 caracteres para reparación. Los campos de identidad, estado, mecánico y
duración enviados por el cliente se ignoran.

Los conflictos activos se validan por solapamiento real de intervalos tanto
para el taller como para el vehículo. La creación usa una transacción y bloquea
primero el taller y después el vehículo para reducir condiciones de carrera.
Una prueba concurrente produjo una creación `201` y un conflicto `409`, con una
sola cita activa. La capacidad temporal es una cita simultánea por taller.

La disponibilidad backend consulta `horarios_taller`, genera candidatos cada
30 minutos y aplica las duraciones de 60/120 minutos según el tipo. Las citas
`pendiente` y `aceptada` eliminan slots mediante solapamiento real;
`cancelada` y `finalizada` no bloquean. Un día sin horario devuelve un arreglo
vacío y no se asume disponibilidad ilimitada. El formulario `AgendarCita`
consulta estos slots y el POST revalida dentro de su transacción; la API es la
autoridad final de la reserva. Las pruebas unitarias, HTTP/MySQL y la validación
manual del navegador están registradas en `backend/tests/citas.horarios.RESULTADOS.md`.

El listado está restringido al rol `cliente` y filtra exclusivamente por el
ID obtenido del JWT. Devuelve datos de la cita, taller y vehículo ordenados por
fecha ascendente. El aislamiento entre dos clientes, los intentos de enviar un
`cliente_id` ajeno y la respuesta `200 []` para clientes sin citas fueron
validados con datos QA temporales, eliminados al terminar.

El diseño ampliado contempla `tipo_cita`, `descripcion_falla`,
`duracion_minutos` y la nueva tabla `horarios_taller`. La migración incremental
fue probada primero en QA y después aplicada correctamente a `taller_mecanico`,
con respaldo previo disponible en
`backups/fix_go_mysql_pre_migracion_001_20260912_221500_UTC.sql`. El backfill
asignó `diagnostico` y 60 minutos a las citas anteriores; `horarios_taller`
quedó creada y vacía, sin inventar disponibilidad para talleres existentes.

Los índices compuestos `idx_citas_taller_estado_fecha` e
`idx_citas_vehiculo_estado_fecha` están activos. InnoDB sustituyó los índices
simples redundantes de `taller_id` y `vehiculo_id`: las mismas columnas son el
prefijo izquierdo de los índices compuestos, las foreign keys permanecen
válidas y `EXPLAIN` confirma su uso. No es necesario recrear los índices
simples. El `POST /api/citas` está integrado con el formulario de agendamiento,
valida tipo, duración, horarios y disponibilidad dentro de una transacción.

### Perfil

- [x] Consultar y editar nombre y teléfono
- [x] Cambiar contraseña con verificación de la actual
- [x] Subir, consultar y eliminar foto de perfil

## Taller

- [x] Dashboard del taller
- [x] Registro de taller desde el frontend
- [x] Integración de `POST /api/talleres`
- [x] Propiedad del taller obtenida exclusivamente del JWT
- [x] Redirección del registro hacia la configuración de horarios
- [x] Estado sin talleres enlazado al flujo de registro
- [x] Perfil y edición de datos del taller
- [x] Perfil y edición de la cuenta de usuario del taller
- [x] Administrar foto de cuenta, logo y portada por separado
- [x] Gestión de citas
- [x] Gestión backend del horario semanal general
- [x] Consulta y reemplazo completo de horarios propios
- [x] Interfaz de configuración del horario semanal
- [x] Selección segura de talleres propios mediante `GET /api/talleres/mios`
- [x] Agregar, editar y eliminar múltiples bloques por día
- [x] Días cerrados y semana completamente vacía
- [x] Persistencia y recarga mediante `PUT` y `GET /api/talleres/:id/horarios`
- [x] Persistencia confirmada directamente en `horarios_taller`
- [x] Disponibilidad confirmada después de configurar un horario
- [x] Política de esta versión definida: un mecánico pertenece a un solo taller
- [x] Migración 002 del modelo de mecánicos preparada y validada en QA
- [x] Migración 002 aplicada y validada en `taller_mecanico`
- [x] Integridad de asociaciones, horarios y confirmación preparada en el esquema real
- [x] Listado de mecánicos asociados a talleres propios
- [x] Búsqueda segura de mecánico por correo exacto
- [x] Asociación de mecánico existente con propiedad tomada del JWT
- [x] Manejo transaccional y por `UNIQUE` de asociaciones duplicadas
- [x] Frontend de gestión inicial en `/taller/mecanicos`
- [x] Registro de nuevo mecánico desde el taller con rol `mecanico` forzado
- [x] Creación transaccional de cuenta y asociación inmediata al taller propio
- [x] Contraseña temporal establecida por el taller y login del mecánico validado
- [x] Protección frente a manipulación de rol, propietario, taller y estado
- [x] Formulario de registro integrado en `/taller/mecanicos`
- [x] Horarios individuales de mecánicos asociados
- [x] Propiedad del taller y asociación del mecánico validadas por JWT
- [x] Múltiples bloques, días sin horario, adyacencia y no superposición
- [x] Horario individual contenido dentro del horario general del taller
- [x] Persistencia en `horarios` y frontend de configuración individual
- [x] Desvinculación segura de mecánicos sin eliminar su cuenta
- [x] Bloqueo de desvinculación ante citas `pendiente` o `aceptada`
- [x] Historial y confirmación de citas canceladas/finalizadas conservados
- [x] Limpieza transaccional de horarios individuales al desvincular
- [x] Reasociación posterior sin heredar horarios del taller anterior
- [x] Acción de desvinculación integrada en `/taller/mecanicos`
- [x] Listado aislado de citas recibidas por taller
- [x] Candidatos asociados disponibles por horario y sin solapamiento
- [x] Asignación y reasignación transaccional de mecánicos
- [x] Reinicio de confirmación al cambiar de mecánico
- [x] Asignación idempotente al mismo mecánico
- [x] Frontend de citas del taller en `/taller/citas`
- [x] Listado aislado de citas asignadas al mecánico autenticado
- [x] Panel funcional del mecánico en `/mecanico`
- [x] Confirmación adicional de cita por el mecánico asignado
- [x] Confirmación idempotente con fecha original conservada
- [x] Protección transaccional frente a reasignaciones simultáneas
- [x] Confirmación visible desde el panel del taller
- [x] Gestión del estado general de citas por el taller
- [x] Transiciones controladas pendiente -> aceptada/cancelada y aceptada -> cancelada/finalizada
- [x] Finalización condicionada a mecánico asignado y confirmación adicional
- [x] Estado visual del cliente derivado de estado y confirmación sin mezclarlos
- [x] Categoría principal controlada en el registro y edición de talleres
- [x] Migración 003 aplicada con valor seguro para talleres existentes
- [x] Gestión de mecánicos
- [x] Historial de servicios por vehículo

El propietario puede consultar y reemplazar el horario semanal de cada uno de
sus talleres mediante `GET /api/talleres/:id/horarios` y
`PUT /api/talleres/:id/horarios`. Se permiten múltiples bloques y bloques
adyacentes por día; se rechazan duplicados, intervalos inválidos y
superposiciones. El reemplazo es transaccional, bloquea el taller y no afecta
horarios ajenos. El frontend permite seleccionar únicamente talleres devueltos
por el endpoint autenticado de talleres propios, representar los siete días,
administrar múltiples bloques y guardar una semana vacía. Después del PUT vuelve
a consultar el horario para confirmar visualmente la persistencia.

Las pruebas QA confirmaron la fila guardada en `horarios_taller`, el aislamiento
entre propietarios y la generación posterior de 7 slots de diagnóstico y 5 de
reparación para un bloque de lunes de 09:00 a 13:00. La validación manual del
formulario de agendamiento, su creación y persistencia con F5 está registrada
en `backend/tests/citas.horarios.RESULTADOS.md`; no equivale a validar todas las
pantallas de configuración de horarios.
Los talleres reales no recibieron horarios automáticos ni inventados.

El flujo de taller sin registros ahora permite registrar uno mediante
`POST /api/talleres`, sin enviar identificadores de propietario desde el
frontend. La API toma la propiedad del JWT y el nuevo taller aparece en
`GET /api/talleres/mios`; a continuación, la interfaz redirige a la configuración
de horarios. El flujo taller -> registrar -> configurar horario -> disponibilidad
fue validado con datos QA temporales y generó slots coherentes de 60/120 minutos.
La comprobación manual del agendamiento está documentada; no se afirma una
validación visual completa de la configuración de horarios del taller.

Pendientes del módulo:

1. Capacidad simultánea basada en mecánicos disponibles.
2. Recuperación de contraseña (el cambio autenticado ya está implementado).
3. Invitaciones seguras para nuevos mecánicos.

`horarios_taller` representa el horario general de apertura del establecimiento;
`horarios` representa la disponibilidad laboral individual de cada mecánico, y
`mecanicos_taller` representa su pertenencia a un taller. La disponibilidad de
citas actual continúa usando solamente `horarios_taller`. En una fase posterior,
una cita deberá estar dentro del horario general, contar con un mecánico
disponible y no entrar en conflicto con otra cita asignada. Para esta versión se
adoptó formalmente la política de un solo taller por mecánico: evita horarios
ambiguos, simplifica la autorización y coincide con que `horarios` depende solo
de `mecanico_id`.

La migración `002_modelo_mecanicos_y_confirmacion.sql` fue validada primero en
QA y después aplicada correctamente a la base real `taller_mecanico`, con el
respaldo previo
`backups/fix_go_mysql_pre_migracion_002_20260929_135726_UTC.sql`. Protege
`mecanicos_taller` contra asociaciones duplicadas y contra múltiples talleres
por mecánico, normaliza los días e intervalos de `horarios`, incorpora los
campos de confirmación adicional en `citas` y activa el índice compuesto para
sus futuras consultas. `backend/base_de_datos.sql` fue sincronizado y su
creación desde cero produjo un esquema equivalente al real en tablas, columnas,
tipos, nullabilidad, defaults, claves, índices, `UNIQUE`, FK y `CHECK`.

La regresión autenticada posterior validó registro, login, consulta y registro
de talleres, talleres propios, GET/PUT de horarios generales, disponibilidad y
creación/listado de citas. La primera fase funcional de mecánicos permite listar
los asociados a un taller propio, buscar exclusivamente por correo exacto y
asociar cuentas activas con rol `mecanico`. La API valida propiedad mediante el
JWT, no expone cuentas de otros roles ni el taller de una asociación ajena y
convierte las colisiones de la restricción `UNIQUE` en HTTP 409. El frontend
permite seleccionar exclusivamente talleres devueltos por `GET /api/talleres/mios`.

La segunda fase funcional permite que el propietario registre una cuenta nueva
desde `/taller/mecanicos`. `POST /api/talleres/:id/mecanicos/nuevo` valida el
taller mediante el JWT, normaliza los datos permitidos, fuerza el rol
`mecanico`, cifra una única contraseña temporal y crea usuario y asociación en
una sola transacción. Los identificadores, el rol y el estado enviados de forma
adicional no controlan la operación. Se validaron login, duplicados, concurrencia
y rollback sin cuentas huérfanas con datos QA eliminados al finalizar. La
interacción visual y F5 quedan pendientes de comprobación manual porque el
entorno de automatización no expuso un navegador.

La tercera fase funcional incorpora `GET` y `PUT` de horarios individuales para
un mecánico asociado a un taller propio. El reemplazo completo es transaccional,
acepta un arreglo vacío, rechaza duplicados, solapamientos e intervalos inválidos
y exige que cada bloque quede completamente contenido en un bloque del horario
general del taller. La interfaz protegida
`/taller/:tallerId/mecanicos/:mecanicoId/horarios` muestra los siete días, el
horario general como referencia y permite agregar, editar y eliminar bloques.
La persistencia y el aislamiento se validaron en API y MySQL con datos QA
eliminados al finalizar; la interacción visual y F5 quedan pendientes porque el
entorno de automatización no expuso un navegador.

La cuarta fase funcional incorpora la desvinculación transaccional mediante
`DELETE /api/talleres/:tallerId/mecanicos/:mecanicoId`. La operación bloquea el
taller propio, la asociación y las citas activas en ese orden; rechaza con 409
si existen citas `pendiente` o `aceptada`, elimina los horarios individuales y
la asociación, y conserva la cuenta y todas las citas históricas. Las citas
`cancelada` y `finalizada` mantienen `mecanico_id`, confirmación y fecha de
confirmación. Se validaron login posterior, reasociación a otro taller y horario
vacío tras reasociar. La confirmación visual queda pendiente porque el entorno
de automatización no expuso un navegador.

El bloque de citas del taller incorpora listado por propiedad, candidatos
asociados cuya jornada cubre completamente la cita y que no tienen otra cita
activa solapada, y asignación o reasignación transaccional. El cambio de
mecánico reinicia la confirmación; repetir el mismo mecánico es idempotente y
conserva su confirmación. Los bloqueos siguen el orden taller, asociación y cita,
serializando asignaciones concurrentes al mismo mecánico. La prueba simultánea
produjo una asignación 200 y un conflicto 409, sin solapamientos persistidos; la
carrera con desvinculación también terminó en un estado consistente. La interfaz
protegida `/taller/citas` quedó integrada; su validación visual queda pendiente
porque el entorno no expuso un navegador.

El panel del mecánico consulta exclusivamente las citas cuyo `mecanico_id`
coincide con `req.usuario.id` y muestra próximas e históricas. La confirmación
es adicional al estado general, idempotente, conserva su fecha original y exige
que el usuario siga activo, asociado al taller y asignado a una cita activa. La
prueba concurrente entre confirmación y reasignación terminó con el nuevo
mecánico y confirmación reiniciada, sin atribuirle la confirmación anterior. El
listado del taller refleja la confirmación. La validación visual y F5 quedan
pendientes de ejecución manual en navegador.

El cierre del flujo principal incorpora `PATCH /api/citas/:id/estado`, protegido
para el rol `taller` y aislado por la propiedad obtenida del JWT. Sólo permite
`pendiente -> aceptada`, `pendiente -> cancelada`, `aceptada -> cancelada` y
`aceptada -> finalizada`. Los estados `cancelada` y `finalizada` son terminales;
para finalizar se exige estado aceptado, mecánico asignado y
`confirmada_mecanico = 1`. La confirmación continúa siendo un dato separado y
el mecánico sólo puede confirmarla cuando el estado general es `aceptada`.

La vista del cliente ahora recibe `confirmada_mecanico` y presenta: Pendiente,
Aceptada - pendiente de confirmación, Confirmada, Cancelada o Finalizada. Los
estados terminales tienen prioridad visual aunque exista una confirmación
previa. La reasignación conserva el estado general y reinicia únicamente la
confirmación y su fecha.

La regresión HTTP de cierre creó y eliminó datos QA identificables y completó
22 verificaciones: registro y login, talleres, horarios generales, registro y
login de mecánicos, horarios individuales, disponibilidad, citas de cliente y
taller, asignación, panel del mecánico, confirmación, reasignación A -> B,
finalización, cancelación desde pendiente y aceptada, transiciones inválidas,
aislamiento por propietario, desvinculación y reasociación. También pasaron
`node --check`, ESLint, `npm run lint`, `npm run build` y `git diff --check`.
Queda pendiente una comprobación visual manual en navegador (incluido F5 y
consola) de las etiquetas y botones del flujo.

El flujo implementado es: cliente crea la cita, taller la acepta y asigna un
mecánico, el mecánico visualiza y confirma, taller y cliente ven la confirmación
y finalmente el taller marca la cita como finalizada. La confirmación es
información adicional y no sustituye el estado general; al cambiar el mecánico
asignado se reinician la confirmación y su fecha.

Los talleres incorporan una categoría principal validada mediante una lista
cerrada en backend y un `ENUM` equivalente en MySQL. La migración
`003_categoria_taller.sql` conserva las filas existentes mediante el valor
predeterminado `mecanica_general`. El formulario de registro usa un selector con
nombres amigables y envía el identificador interno; `POST`, `PUT`, el listado
público, el detalle y el listado de talleres propios incluyen la categoría.
Antes de aplicar la migración se creó el respaldo
`backups/fix_go_mysql_pre_migracion_003_20261008.sql`. Los tres talleres
existentes permanecieron intactos y recibieron la categoría predeterminada. La
regresión autenticada validó persistencia, consulta, actualización, HTTP 400
para una categoría inválida y HTTP 403 para un cliente que intentó registrar un
taller; los datos QA fueron eliminados al terminar.

## Mecánico

- [x] Dashboard del mecánico
- [x] Servicios asignados
- [x] Consultar citas
- [x] Actualizar el progreso del vehículo por cita
- [x] Registrar avances y comentarios
- [x] Registrar evidencias
- [x] Historial de reparaciones por cita

## Administrador

- [ ] Dashboard administrador
- [ ] Gestión de usuarios
- [ ] Gestión de clientes
- [ ] Gestión de talleres
- [ ] Gestión de mecánicos
- [x] Gestión de categorías
- [ ] Administración general

## Base de datos

Estado:

🟢 FUNCIONAL

Script:

```text
backend/base_de_datos.sql
```

El script fue corregido para reflejar el esquema real inspeccionado en MySQL.
Se eliminó `DROP DATABASE` y no se ejecutó el archivo corregido sobre la base
actual. El respaldo previo permanece disponible. Queda pendiente definir un
sistema de migraciones para futuros cambios de esquema.

`backend/base_de_datos.sql` fue sincronizado con el esquema posterior a la
migración 001; las instalaciones nuevas ya crean directamente el modelo actualizado.

El estado confirmado de la migración 008 se registra más adelante; el esquema de
una instalación concreta debe verificarse directamente antes de operaciones DB.

### Estado del esquema y siguientes prioridades

- `backend/base_de_datos.sql` describe el esquema para instalaciones nuevas. En la base habitual se verificaron las columnas de perfil/logo y las migraciones 008, 009 y 010; se aplicaron 009 y 010 con respaldos previos registrados en la revisión de seguridad.
- No existe aún un gestor automatizado de migraciones ni un registro de ejecución por entorno. Las migraciones se han mantenido como scripts SQL independientes.
- El esquema habitual contiene `usuarios.foto_perfil` y `talleres.logo`; la columna `talleres.imagen` permanece disponible para portada. No se consultó aquí el estado del registro histórico de migraciones 006/007.

### Próximos requerimientos candidatos

1. Seguridad y preparación para producción: revisar dependencias, secretos, configuración CORS, límites y manejo de errores con datos actuales.
2. Capacidad de citas por disponibilidad de mecánicos; hoy las reservas usan horarios generales del taller y limitan a una cita simultánea por taller.
3. Validar visualmente usuarios, talleres y mecánicos en el panel administrativo.
4. Recuperación de contraseña e invitación segura de cuentas de mecánico; el cambio autenticado de contraseña ya existe.
5. Definir un proceso repetible de migraciones, registro por entorno y sincronización verificable entre SQL inicial y base instalada.

Pendientes visuales prioritarios: validar en navegador el último cambio del panel de citas del taller y reproducir en navegador el progreso del cliente después de recargar y actualizar. También queda pendiente revisar los flujos de horarios y perfiles que no tienen comprobación visual registrada.
## Categorias dinamicas de talleres - migracion 004

Estado: implementado y validado localmente el 2026-10-08.

- La fuente oficial de categorias de un taller es la relacion N:M `categorias` + `taller_categoria`.
- `talleres.categoria` se conserva temporalmente como campo legado y recibe el slug de la primera categoria seleccionada.
- La migracion `004_categorias_dinamicas.sql` agrega slug unico, estado activo, orden y timestamps al catalogo; tambien agrega unicidad a `(taller_id, categoria_id)`.
- El catalogo inicial contiene 10 categorias activas, ordenadas e insertadas idempotentemente.
- Los talleres existentes 1, 2 y 27 quedaron asociados con `mecanica_general`; el taller 49 con `autoelectrico`.
- `GET /api/categorias` es publico; POST, PUT y PATCH de estado requieren JWT y rol `administrador`.
- POST y PUT de talleres validan categorias activas y actualizan taller y asociaciones dentro de una transaccion.
- Los GET de talleres devuelven el arreglo `categorias` y el listado admite filtro por slug mediante `?categoria=`.
- Registro de taller, filtros del cliente, tarjetas y perfil consumen nombres y categorias dinamicas desde la API.
- QA automatizado: 16 verificaciones aprobadas, incluida la categoria temporal `Motos`, su filtro, desactivacion, preservacion historica y limpieza final.
- Respaldo previo: `fix_go_mysql_pre_migracion_004_20261008_203147.sql`, 23,115 bytes, SHA-256 `E18361886FF51DAA917F757B878C81A674715564EEE1ADCC6B2777FCC5FC7C09`.

Pendiente de una fase posterior: retirar el campo legado `talleres.categoria` cuando todos los consumidores dependan exclusivamente de la relacion N:M.

## Panel de administrador y gestion de categorias (estado historico al 2026-10-09)

Estado: implementado y validado localmente el 2026-10-09.

- En ese corte historico, el dashboard tenia accesos limitados. El estado vigente se describe en el resumen actual: usuarios, talleres y mecanicos ya tienen secciones administrativas, pendientes de validacion visual.
- `/admin/categorias` permite listar categorias activas e inactivas, crear, editar, activar y desactivar sin borrado fisico.
- Se agrego `GET /api/categorias/admin`, protegido por JWT y rol `administrador`; el GET publico conserva su comportamiento.
- El formulario propone un slug desde el nombre, permite editarlo y muestra los errores devueltos por el backend.
- La desactivacion requiere confirmacion y explica que se conservan las asociaciones historicas.
- La navegacion y ambas rutas React estan protegidas para el rol `administrador`.
- QA de API aprobado para alta, edicion, desactivacion, visibilidad publica, persistencia interna, token invalido y rechazo de cliente, taller y mecanico.
- La categoria QA `Motos` fue eliminada al finalizar.
- En ese corte historico, Talleres y Usuarios no tenian soporte administrativo backend. El estado vigente se describe en el resumen actual; la administracion ya esta implementada y su validacion visual sigue pendiente.

Pendiente: inspeccion visual manual en navegador para 390x844, 768x1024, 1280x720 y 1600x900.

## Seguimiento del vehículo por cita — 2026-10-13

Estado: backend, migración e integración HTTP/MySQL probados. Frontend implementado,
con lint y build aprobados. La validación visual manual del seguimiento y sus
evidencias fue realizada, incluida la persistencia después de recargar con F5.
Este apartado actualiza las descripciones anteriores del flujo de finalización.

El progreso del vehículo es independiente de `citas.estado` y de
`confirmada_mecanico`. Cada avance crea una fila nueva. No se impone un orden
obligatorio entre estados ni se alteran registros anteriores. Para finalizar,
además de las condiciones anteriores, debe existir en esa misma cita al menos
un registro cuyo estado se llame `Listo para entrega`; no basta el historial de
otra cita del mismo vehículo. Si falta, la API devuelve 409.

### Archivos creados y modificados

- Nuevo `backend/controllers/historialController.js`: catálogo, registro transaccional
  de avances y consulta exclusiva del cliente propietario.
- Nueva `backend/migrations/005_seguimiento_vehiculo_por_cita.sql`.
- Nuevo `backend/tests/historial.integration.cjs`: regresión HTTP con MySQL real,
  datos QA identificables y limpieza limitada a los datos de cada ejecución.
- `backend/base_de_datos.sql`: estructura para instalaciones nuevas y catálogo inicial.
- `backend/controllers/citaController.js`: requisito de entrega al finalizar;
  orden de bloqueo taller/cita compatible con los avances; último progreso y
  permiso de actualización en el listado del mecánico.
- `backend/routes/citaRoutes.js` y `backend/routes/mecanicoRoutes.js`: rutas protegidas
  con los middleware existentes, sin nuevos roles.
- `frontend/src/pages/MecanicoDashboard.jsx` y `frontend/src/styles/MecanicoDashboard.css`:
  selector con IDs reales, comentario opcional, mensajes por cita y último avance;
  formulario únicamente para cita aceptada, confirmada y con asociación vigente.
  Se conserva el botón de confirmación.
- `frontend/src/pages/Citas.jsx` y `frontend/src/styles/Citas.css`: Ver progreso,
  consulta actualizable y línea de tiempo con estados, comentarios y fechas,
  manteniendo el estado general de la cita.
- `PROJECT_STATUS.md`: resultados, alcance y pendientes de esta fase.

No se modificaron los middleware, `tallerController.js`, `api.js`, rutas React,
dependencias, credenciales ni la configuración de Docker.

### Migración aplicada

- Aplicada y reejecutada correctamente en `taller_mecanico` el 2026-10-13.
- Agrega `historial_vehiculo.cita_id INT NULL`, FK `fk_historial_cita` a `citas(id)`
  con `NO ACTION`, e índices `idx_historial_cita_fecha (cita_id, fecha, id)` y
  `idx_historial_cita_estado (cita_id, estado_id)`.
- Inserta por nombre, sin asumir IDs: Recibido, En diagnóstico, En reparación,
  En pruebas y Listo para entrega. Las ejecuciones secuenciales no duplican el catálogo.
- Las filas antiguas conservan `cita_id = NULL`; no se asignan automáticamente a citas.
  La API sólo crea registros vinculados a una cita validada. No borra estados legados.
- La migración debe ejecutarse con la base seleccionada, después de la 004 y
  antes de iniciar el backend actualizado. No ejecutar migraciones en paralelo.
  MySQL hace commit implícito del DDL: conservar respaldo; no revertir borrando columnas.
- Respaldo local no versionado: `backups/fix_go_mysql_pre_migracion_005_20261013.sql`,
  24,898 bytes; SHA-256 `dbe7660236a50701fc0c2d2392363288e904053dc7825c1cef283b3c03877259`.
- QA de migración en `fix_go_qa_migracion005_20261013`: dos ejecuciones, un historial
  legado preservado, IDs 30/40 conservados, catálogo sin duplicados y rechazo de FK inválida.
- QA de instalación en `fix_go_qa_instalacion005_20261013`: ejecución y repetición
  del esquema inicial, 16 tablas, cinco estados, FK e índices comprobados.
  Ambas bases QA se conservan; no se eliminaron bases ni volúmenes.

### Endpoints

| Método y ruta | Rol | Resultado |
| --- | --- | --- |
| `POST /api/mecanicos/citas/:id/historial` | mecanico | 201, mensaje y registro con estado, fecha e IDs obtenidos del servidor |
| `GET /api/citas/:id/historial` | cliente | Cita/vehículo, estado_actual e historial ordenado por fecha e ID ascendentes |
| `GET /api/mecanicos/estados-vehiculo` | mecanico | Los cinco estados con IDs reales, en orden del proceso |

`estado_id` debe ser un entero positivo existente. Si se envía `comentario`, debe
ser string de hasta 1000 caracteres; vacío o ausente se guarda como NULL.
Los IDs de mecánico, vehículo, cliente, taller o cita enviados en el body no
determinan la propiedad. El POST revalida asignación, asociación vigente al
taller, usuario mecánico activo, aceptación y confirmación bajo bloqueo.
Se mantienen 401 sin JWT válido, 403 por rol, 404 para recursos ajenos y 409
por conflictos de estado. Una cita propia sin avances devuelve vehículo,
`estado_actual: null` e `historial: []`.

### Pruebas ejecutadas y límites

`node tests/historial.integration.cjs` desde `backend/`, con API iniciada y
migración aplicada: **116 respuestas HTTP verificadas**, más aserciones de
contenido, concurrencia y MySQL. Las cuentas y datos QA de esta regresión se
retiraron; se compararon las citas e historiales anteriores y posteriores y
permanecieron intactos.

| Caso solicitado | Evidencia ejecutada |
| --- | --- |
| 1. Mecánico asignado registra avance | HTTP 201; IDs y comentario persistidos |
| 2. Otro mecánico no modifica | HTTP 404; también tras reasignación |
| 3. Sin confirmación no registra | HTTP 409, tanto pendiente como aceptada sin confirmar |
| 4. Cancelada/finalizada no registra | HTTP 409 en ambos casos |
| 5. Cliente propietario consulta | HTTP 200 con historial y vehículo correctos |
| 6. Otro cliente no consulta | HTTP 404; rol incorrecto 403; JWT ausente/inválido 401 |
| 7. Cada avance agrega un registro | IDs diferentes, contenido previo intacto y conteo directo en MySQL |
| 8. Persistencia al recargar frontend | Persistencia comprobada por nuevas consultas API/MySQL, listado del mecánico y recarga manual con F5 |
| 9. Sin Listo para entrega no finaliza | HTTP 409; listo en otra cita tampoco habilita el cierre |
| 10. Con Listo para entrega finaliza | HTTP 200 con las validaciones anteriores satisfechas |
| 11. Regresión de funciones existentes | HTTP probado para registro/login, CRUD de vehículo sin citas, talleres, horarios, disponibilidad, creación, aceptación, cancelación, asignación, confirmación, reasignación, desvinculación y reasociación |

También se probaron asociación obsoleta a otro taller (404), ocultación del
permiso de actualización en el listado, comentarios inválidos y límites de
1000/1001 caracteres, estados inexistentes/tipos inválidos, body con identidades
ajenas, historial vacío y separación de citas del mismo vehículo. Dos avances
concurrentes se conservaron y el cierre simultáneo con otro avance terminó sin
errores 500; después del cierre todo nuevo avance fue rechazado.

Comprobaciones técnicas aprobadas: `node --check` de controladores, rutas y
prueba nuevos/modificados; `npm run lint`; `npm run build`; `git diff --check`.
Backend iniciado en 3000 con conexión MySQL y sin errores en su consola durante
la regresión. Vite iniciado en 127.0.0.1:5173; ambas URLs frontend respondieron
200. Esto verifica disponibilidad del servidor, no renderizado ni interacción.

La validación manual posterior confirmó el registro y la visualización del progreso
desde ambos paneles, incluida la separación entre el estado general de la cita y el
progreso del vehículo. No se observaron problemas visuales durante la comprobación.
La persistencia está cubierta por consultas automatizadas HTTP/MySQL y también fue
confirmada manualmente después de recargar la interfaz con F5.

## Evidencias fotográficas del seguimiento — 2026-10-30

Estado: implementación backend/frontend, regresión HTTP/MySQL aislada y validación
visual manual aprobadas, incluida la persistencia tras recargar con F5.
Se auditó el estado local antes de editar, incluidos archivos sin seguimiento en Git.
Se conservó el módulo de seguimiento descrito arriba, sus permisos, la separación
entre estado de cita y progreso y la condición de Listo para entrega para finalizar.

### Esquema y contratos

Se reutiliza `evidencias(id, historial_id, imagen)`: PK `id`, índice `historial_id`
y FK `evidencias_ibfk_1` a `historial_vehiculo(id)`, con `NO ACTION` al actualizar
o eliminar. El esquema local y la migración 005 ya permiten 0..N fotografías por
avance. No se creó una tabla ni migración nueva, ni se modificó el SQL existente.
No se consultó ni modificó la base habitual durante esta tarea.

| Método y ruta | Cambio |
| --- | --- |
| `POST /api/mecanicos/citas/:id/historial` | Conserva JSON sin imágenes; también acepta multipart con `estado_id`, `comentario` y 0..5 archivos `imagenes`. Devuelve 201 con `historial.evidencias`. |
| `GET /api/citas/:id/historial` | Cada avance incluye `evidencias: [{id, imagen}]`, o `[]`. Una consulta adicional agrupada obtiene todas las evidencias; no hay consulta por avance. |
| `GET /api/citas/:id/historial/:historialId/evidencias/:evidenciaId` | Nueva descarga privada; JWT y rol cliente obligatorios, propiedad de la cita y correspondencia cita/historial/evidencia verificadas. |

En la respuesta, `imagen` es la ruta de descarga relativa a la base Axios `/api`,
por ejemplo `/citas/25/historial/10/evidencias/4`. MySQL almacena solamente el nombre
generado del archivo. No se utiliza una URL estática pública ni un token en la URL.
`app.js` ya monta ambas rutas API y permite CORS; no necesitó cambios.

La subida crea el historial y todas sus evidencias en una sola operación: conserva
el contrato JSON anterior y evita un segundo paso que pudiera duplicar avances al
reintentar una subida rechazada. No hay endpoint para adjuntar a historiales legados
o ajenos: el historial se genera dentro de la transacción con la cita, vehículo y
mecánico obtenidos del servidor. Los IDs o rutas adicionales del formulario no
determinan esas relaciones.

### Almacenamiento y seguridad

- Directorio predeterminado: `backend/uploads/evidencias/`, creado al guardar la
  primera imagen y excluido de Git. `EVIDENCIAS_DIR` permite configurar desde el
  servidor otra ubicación; las pruebas usan exclusivamente un directorio temporal.
- JPEG, PNG y WebP; máximo **5 imágenes por avance y 5 MiB (5,242,880 bytes) por
  imagen**. Multer 2.5.0 se agregó sólo a backend, con su lockfile y dependencias
  transitivas. Recibe el lote en memoria con límites de archivos, campos y partes.
- Filtro MIME síncrono y comprobación de firmas/estructura básica del formato.
  No se usa el nombre original: UUID del servidor, extensión derivada del MIME y
  apertura exclusiva `wx` para impedir sobrescrituras. La comprobación de firma
  no equivale a una decodificación completa, recodificación ni análisis antivirus.
- JWT y rol se comprueban antes del parser. La subida multipart comprueba también
  asignación, asociación vigente, usuario activo, aceptación y confirmación antes
  de recibir archivos; el controlador revalida esos permisos bajo bloqueo antes
  de insertar, conservando el orden taller → asociación → cita.
- Formato/cantidad/formulario inválidos: 400; tamaño excesivo: 413; sin token o
  token inválido: 401; rol incorrecto: 403; recurso ajeno/inexistente: 404;
  cita que no permite seguimiento: 409. Los fallos internos dan un mensaje
  genérico sin rutas absolutas y se registran en la consola del backend.
- Lote atómico ante fallos manejados: rollback de historial/evidencias y retirada
  sólo de los archivos creados por esa solicitud, incluido un archivo cuya
  escritura haya fallado. Una caída abrupta del proceso o un fallo de limpieza
  del sistema de archivos no dispone de reconciliación automática; no se promete
  atomicidad distribuida entre disco y MySQL ante esos escenarios.
- Descargas con nombre validado, raíz fija, `nosniff` y `Cache-Control: private,
  no-store`. Una ruta directa `/uploads/evidencias/...` no expone archivos.
  Para desplegar, conservar y respaldar juntos la base y el directorio de imágenes.

### Frontend

Se amplió el formulario existente de `MecanicoDashboard`: selección múltiple,
nombres/tamaños, límites visibles, quitar antes de enviar, carga y mensajes.
Sin imágenes sigue enviando JSON; con imágenes usa FormData y deja que Axios
genere el boundary. `Citas` incorpora `EvidenciasHistorial` dentro de cada avance:
descarga mediante Axios con Bearer, miniaturas y un diálogo de ampliación sencillo.
Los object URLs se liberan al desmontar. Se conservan `services/api.js`, App.jsx,
los enlaces, los estados generales y el resto de los componentes existentes.

### Pruebas realmente ejecutadas

- `node backend/tests/citas.horarios.integration.cjs --run --historial`: **170
  respuestas HTTP verificadas**, salida 0. Reutiliza el runner MySQL efímero de
  horarios y amplía `historial.integration.cjs`; esta suite ya no carga `.env`
  ni se puede lanzar directamente contra la API/base habitual.
- Incluye registro/login, citas, permisos, avances sin fotografías, Listo para
  entrega, concurrencia y regresión anterior; subidas JPEG/PNG/WebP y lote de
  cinco; rechazo de seis, más de 5 MiB, archivos vacíos, MIME prohibido/falso y
  lote con un archivo inválido; nombres hostiles e identidades manipuladas.
- Incluye mecánico ajeno/inactivo/desasociado, cita pendiente/sin confirmar/
  cancelada/finalizada, roles cliente/taller, token ausente/inválido; descarga
  del propietario con bytes y MIME correctos, denegación a otro cliente y roles,
  historial/cita incorrectos, ruta manipulada en DB y acceso estático denegado.
- Persistencia comprobada por consultas HTTP nuevas y filas/archivos del entorno
  temporal. La asignación de evidencias a cada historial fue verificada.
- Fallos deliberados de FK SQL en la segunda inserción y de escritura en el
  segundo archivo devolvieron 500 controlado; se verificó que el lote no dejó
  filas ni archivos nuevos. Esos dos errores esperados aparecen en consola;
  no se presentan como una ejecución sin errores registrados.
- `node --check` de controlador, middleware, almacenamiento y ambos runners:
  aprobado. `npm run lint` y `npm run build` del frontend: aprobados.
  El build requirió salir del sandbox tras `spawn EPERM`. `git diff --check`
  aprobó con avisos de conversión LF/CRLF.
- Dos intentos previos no completaron la suite: preparación QA sin horarios tras
  desvincular/reasociar al mecánico, y trigger de prueba que requería SUPER.
  Se corrigió la preparación y se sustituyó el trigger por una FK inválida
  deliberada dentro de la transacción, sin ampliar privilegios de MySQL.

La ejecución aprobada usó `fix-go-citas-test-6ae892ff8b74`, ID
`49d53e4d71c9edcb47f0be046475b76ac7c8dbcbe10ec5cabcaa5ea933a76d80`, MySQL en
`127.0.0.1:51917`, base `fix_go_citas_test`. Antes de escribir se comprobaron
base vacía, identidad del servidor/pool, ausencia de montajes persistentes y
`/var/lib/mysql` en tmpfs. El runner cerró HTTP y pool y retiró directorio y
contenedor. La comprobación final no encontró los tres contenedores QA de esta
tarea, listeners en sus puertos `64895`, `54374`, `51917` ni directorios
`fix-go-evidencias-test-*`; los otros diez contenedores se conservaron.

### Validación visual manual

La comprobación manual realizada después de las pruebas automatizadas confirmó:

- El mecánico puede seleccionar imágenes antes de registrar el avance.
- Puede eliminar imágenes seleccionadas antes del envío.
- Las previsualizaciones se muestran correctamente.
- La actualización del progreso se muestra correctamente.
- Las evidencias quedan asociadas al avance correspondiente.
- El cliente puede visualizar las miniaturas.
- El cliente puede ampliar las evidencias.
- La interfaz mantiene separado el estado general de la cita del progreso del vehículo.
- No se observaron problemas visuales durante la comprobación manual.

La persistencia de filas y archivos fue comprobada por las consultas automatizadas
HTTP/MySQL ya documentadas. La persistencia visual también fue confirmada manualmente
después de recargar con F5. Las suites independientes de 55 y 37 casos de horarios
no se reejecutaron aquí; su evidencia histórica y sus capturas se conservaron.

El `npm audit` en línea del 2026-10-13 reportó cinco paquetes con vulnerabilidades:
`body-parser` y `brace-expansion` (altas), `mysql2` y `qs` (moderadas), y
`proxy-addr` (crítica). Es un resultado histórico: la auditoría del 2026-11-26
registrada en «Revisión de seguridad» encontró cero vulnerabilidades en el
lockfile actual. No se ejecutó `npm audit fix`.

Archivos de esta ampliación: `.gitignore`, manifests de backend,
`historialController.js`, rutas de citas/mecánicos, nuevo middleware
`evidenciasMiddleware.js` y servicio `services/evidencias.js`, los dos runners
citados y tres imágenes QA en `tests/fixtures/evidencias/`, `MecanicoDashboard.jsx`
y su CSS, `Citas.jsx`, nuevo componente/CSS `EvidenciasHistorial`, y este documento.
Se conservaron sin cambios de esta tarea el controlador de citas, SQL/migraciones,
pruebas/capturas/documentación de horarios y la auditoría previa. Sin commit ni push.

## Historial de servicios por vehículo — 2026-10-30

Estado: implementación backend/frontend, regresión HTTP/MySQL aislada, validación
visual manual y persistencia tras F5 aprobadas. Este módulo reutiliza el seguimiento
y las evidencias privadas existentes; no agrega tablas, migraciones ni endpoints de
archivos y conserva las operaciones anteriores de Mis vehículos.

### Endpoint y seguridad

- Nuevo `GET /api/vehiculos/:id/historial`, protegido con JWT y rol `cliente`.
- La propiedad se obtiene exclusivamente de `req.usuario.id`; no se confía en un
  `cliente_id` enviado por el frontend.
- El vehículo se consulta por su ID y por el ID del cliente autenticado. Un vehículo
  ajeno, inexistente o un ID inválido responde 404 para no revelar su existencia.
- Una petición sin autenticación responde 401. Taller, mecánico y otros roles no
  permitidos reciben 403 mediante el middleware de roles existente.
- Las citas se restringen al vehículo y al cliente autenticado. La respuesta incluye
  taller, mecánico opcional, estado de cita, confirmación, seguimiento, estado actual
  del vehículo y evidencias agrupadas en el avance correspondiente.
- Se usan consultas agrupadas para citas, avances y evidencias; no se consulta cada
  cita o avance individualmente. Los servicios se ordenan del más reciente al más
  antiguo y un vehículo sin citas devuelve `servicios: []`.
- Las evidencias conservan las rutas privadas existentes por cita, historial y
  evidencia. La descarga continúa validando JWT, rol, propiedad y correspondencia
  entre cita, avance y archivo; no se exponen directorios estáticos públicos.

### Frontend

- Mis vehículos incorpora `Ver historial` sin retirar ni alterar crear, editar o
  eliminar vehículo.
- Nueva ruta protegida `/cliente/vehiculos/:id/historial` y nueva pantalla de historial.
- La pantalla muestra datos del vehículo, total de servicios y tarjetas ordenadas por
  fecha descendente con taller, tipo, duración, mecánico, problema reportado, estado
  de cita y estado/progreso del vehículo como conceptos separados.
- Cada servicio ofrece un detalle expandible con fecha, estado, comentario y evidencias
  de cada avance. Se reutiliza `EvidenciasHistorial`; no se duplicó la carga privada,
  presentación de miniaturas ni ampliación de fotografías.

### Pruebas realmente ejecutadas

- `node backend/tests/citas.horarios.integration.cjs --run --historial`: **182
  respuestas HTTP verificadas**, salida 0, sobre un MySQL efímero exclusivo con
  `/var/lib/mysql` en tmpfs, sin bind mounts ni volúmenes persistentes.
- Se verificaron cliente propietario, otro cliente con 404, ausencia de token con 401,
  taller y mecánico con 403, vehículo inexistente, vehículo sin citas, una cita,
  múltiples citas en orden descendente, taller, mecánico presente o ausente,
  seguimiento, estado actual y evidencias asociadas al avance correcto.
- La suite conservó las comprobaciones previas de descarga privada: el propietario
  obtuvo las evidencias y otros clientes o roles no autorizados fueron rechazados.
- Los fallos deliberados de FK y escritura continuaron comprobando rollback y limpieza.
  El runner retiró los datos QA, el directorio exclusivo y el contenedor; la base real
  y los datos previos permanecieron intactos.
- `node --check` de los archivos backend y runners nuevos/modificados: aprobado.
- `npm run lint` del frontend: aprobado.
- `npm run build` del frontend: aprobado; el primer intento fue bloqueado por
  `spawn EPERM` del sandbox y la repetición autorizada finalizó correctamente.
- No se presentan como reejecutadas las suites independientes de 55 pruebas sin MySQL
  ni 37 casos HTTP/MySQL de horarios; se conserva su evidencia histórica anterior.

### Validación visual manual y F5

La validación manual confirmó:

- La navegación desde Mis vehículos mediante `Ver historial` funciona.
- Se muestran correctamente el vehículo, sus servicios y el orden más reciente primero.
- El estado de la cita y el progreso del vehículo permanecen separados.
- El detalle expandible y los comentarios se muestran correctamente.
- Las evidencias aparecen en el avance correspondiente y pueden ampliarse.
- Mis vehículos conserva sus operaciones existentes.

La persistencia visual después de F5 también fue aprobada: la ruta se conserva, vuelve
a cargar el vehículo correcto y sus servicios, el detalle puede expandirse nuevamente
y las evidencias permanecen visibles y accesibles.

## Detalle completo de cita/servicio — 2026-10-30

Estado: implementación backend/frontend, regresión HTTP/MySQL aislada, validación
visual manual y persistencia tras F5 aprobadas. La pantalla reutiliza el seguimiento,
el historial y las evidencias privadas existentes; no agrega tablas, migraciones ni
rutas nuevas de descarga.

### Endpoint y seguridad

- Se reutiliza `GET /api/citas/:id/historial`. El contrato anterior se conserva y
  ahora agrega el objeto `cita` con el detalle completo; los consumidores anteriores
  de `cita_id`, `estado_cita`, `fecha_cita`, `vehiculo`, `estado_actual` e `historial`
  continúan siendo compatibles.
- La ruta mantiene JWT y rol `cliente`. La consulta usa `req.usuario.id` para validar
  ownership y no confía en `cliente_id`, `vehiculo_id`, `taller_id` ni `mecanico_id`
  enviados desde el frontend.
- Una cita inexistente o perteneciente a otro cliente responde 404 sin revelar su
  existencia. Una petición sin token responde 401 y taller, mecánico o administrador
  reciben 403.
- El objeto `cita` incluye fecha, tipo, duración, descripción de falla, estado general,
  confirmación del mecánico, vehículo, taller, mecánico opcional, `estado_actual` e
  `historial` completo con comentarios y evidencias.
- Si no existe mecánico se devuelve `mecanico: null`; sin avances se devuelven
  `estado_actual: null` e `historial: []`.

### Frontend y reutilización

- Nueva ruta cliente protegida `/cliente/citas/:id`.
- Mis citas incorpora `Ver detalle` en cada tarjeta sin retirar el progreso expandible
  existente ni cambiar sus estados visuales.
- Historial del vehículo conserva su detalle expandible y agrega `Ver detalle completo`;
  ambas navegaciones llegan a la misma pantalla.
- La pantalla muestra cita, vehículo, taller, mecánico cuando existe, fecha, tipo,
  duración, descripción, estado general de la cita y estado actual del vehículo como
  conceptos separados, además del historial de avances y sus comentarios.
- Se reutilizan el historial y `estado_actual` del endpoint existente, el componente
  `EvidenciasHistorial` y las rutas privadas autorizadas por cita, avance y evidencia.
  No se duplicó la descarga, presentación ni ampliación de fotografías.
- Se contemplan carga, error, 404, mecánico ausente, historial vacío, evidencias
  ausentes, comentarios ausentes y citas pendientes o canceladas.

### Pruebas realmente ejecutadas

- `node backend/tests/citas.horarios.integration.cjs --run --historial`: **188
  respuestas HTTP verificadas**, salida 0, sobre un MySQL efímero exclusivo con
  `/var/lib/mysql` en tmpfs, sin bind mounts ni volúmenes persistentes.
- Se verificaron cliente propietario, otro cliente con 404, ausencia de token con 401,
  taller, mecánico y administrador con 403, cita pendiente, aceptada, finalizada y
  cancelada, mecánico presente o ausente, historial vacío o con avances, comentarios,
  último estado y evidencias asociadas al avance correcto.
- La regresión conservó las comprobaciones de Mis citas, historial por vehículo y
  descarga privada de evidencias. Los fallos deliberados de FK y escritura siguieron
  validando rollback y limpieza.
- El runner retiró datos QA, directorio de evidencias y contenedor. La base real y los
  datos previos permanecieron intactos; no se usaron volúmenes persistentes.
- `node --check` de los archivos backend y runners modificados: aprobado.
- `npm run lint` del frontend: aprobado.
- `npm run build` del frontend: aprobado; el primer intento fue bloqueado por
  `spawn EPERM` del sandbox y la repetición autorizada finalizó correctamente.
- No se presentan como reejecutadas las suites independientes de 55 pruebas sin MySQL
  ni 37 casos HTTP/MySQL de horarios; se conserva su evidencia histórica anterior.

### Validación visual manual y F5

La validación manual confirmó:

- Desde Mis citas, `Ver detalle` abre correctamente `/cliente/citas/:id`.
- Se muestran correctamente cita, vehículo, taller, mecánico cuando existe, fecha,
  tipo, duración, descripción de falla, estado general, progreso, historial,
  comentarios y evidencias.
- El estado general de la cita y el progreso del vehículo permanecen separados.
- Las evidencias privadas se visualizan, permanecen asociadas al avance correcto y
  pueden ampliarse.
- Los estados vacíos no rompen la pantalla.
- `Ver detalle completo` desde Historial del vehículo llega a la misma pantalla.
- La navegación de regreso a Mis citas funciona.

La persistencia visual después de F5 también fue aprobada: permanece la ruta de la
misma cita, vuelven a cargar sus datos e historial y las evidencias reaparecen,
continúan accesibles y pueden ampliarse.


## Corrección de codificación de textos en español - 2026-11-27

- Causa: había secuencias de mojibake escritas literalmente en `PerfilCliente.jsx` y `PerfilTaller.jsx`, y en dos mensajes JSON de validación de `backend/controllers/authController.js`. No era un problema de decodificación de Axios.
- Se corrigieron solo esas cadenas; también se restauraron los símbolos de estrellas y comillas afectados en `PerfilTaller.jsx`.
- Se revisaron las etiquetas de `/admin/usuarios`, `/admin/talleres` y `/admin/mecanicos`; sus textos ya estaban correctos y no se modificaron.
- `frontend/index.html` ya contiene `<meta charset="UTF-8" />`. Express responde con JSON y Axios lo interpreta mediante el comportamiento estándar del navegador; no se requirieron cambios en el transporte de API.
- Validación: búsqueda de secuencias de mojibake sin coincidencias en el frontend ni en controladores/rutas backend; archivos afectados válidos como UTF-8; `npm run lint` y `npm run build` aprobados.
- Pendiente: comprobación visual manual en navegador de los textos corregidos.


## Alta administrativa y restablecimiento de contrasenas - 2026-11-27

**Implementado en codigo:**

- La seccion existente `/admin/usuarios` permite crear clientes, propietarios con su taller/categorias y mecanicos afiliados a un taller activo. El backend valida roles/campos, contrasenas de 12 caracteres minimos y 72 bytes UTF-8 maximos, correo unico y relaciones; cada alta se ejecuta en una transaccion. No se admiten administradores.
- Desde usuarios y directorio de mecanicos se puede restablecer la clave de cuentas no administrativas. El backend genera una clave temporal aleatoria, guarda solo el hash bcrypt, aumenta `auth_version`, fuerza el cambio y devuelve el texto temporal unicamente en la respuesta de esa operacion.
- La sesion temporal solo puede llamar a `PATCH /api/auth/password`; el middleware rechaza otras rutas privadas. Al completar el cambio se limpia el indicador, aumenta la version y se emite una sesion normal. Login, guard de rutas y pantalla `/cambiar-password` cubren la navegacion obligatoria.
- `backend/utils/passwordChangeSchema.js` permite que las cuentas existentes sigan autenticandose antes de instalar la columna; el endpoint de reset responde 503 hasta que la migracion este aplicada.

**Migracion:**

- Creada `backend/migrations/011_cambio_obligatorio_password.sql`, que agrega `usuarios.debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0`; las cuentas existentes conservan el acceso normal. El esquema de instalaciones nuevas se actualizo en `backend/base_de_datos.sql`.
- La migracion se ejecuto dos veces en MySQL QA efimero y fue verificada. La actualizacion mas reciente sobre su aplicacion en `taller_mecanico` aparece al final de este documento.

**Validaciones automatizadas:**

- `node backend/tests/perfil.integration.cjs`: 186 verificaciones aprobadas en MySQL tmpfs aislado. Incluye las migraciones 009/010/011 repetibles, altas, correo duplicado, validaciones, rechazo de rol administrador, relaciones de taller/mecanico, reset, hash, revocacion, bloqueo de APIs, cambio forzado y login posterior.
- `node backend/tests/citas.horarios.integration.cjs --run --historial`: 196 respuestas HTTP aprobadas en QA aislado.
- `node --check` de los archivos backend modificados, `npm run lint` y `npm run build` del frontend: aprobados.

**Pendiente:**

- Validacion visual manual de alta por tipo de cuenta, copia de clave temporal, login forzado, rechazo de navegacion/API antes del cambio y acceso posterior.

### Actualizacion: migracion 011 aplicada en la base habitual - 2026-11-27

- Previa a la ejecucion, se verifico `taller_mecanico` en MySQL 8.0.43: 16 tablas, `usuarios.auth_version INT UNSIGNED NOT NULL DEFAULT 0` presente y `usuarios.debe_cambiar_password` ausente. El volumen Docker activo fue `tallermecanico_mysql_data`; no se recreo ni retiro.
- Respaldo completo: `backups/fix_go_mysql_pre_011_2026-11-27T19-32-50-642Z.sql`, 27,079 bytes, 16 tablas y 13 sentencias `INSERT`. SHA-256: `D99D40250A45CCD654792411C94807E40321769DD0BEEC10BCE53514B09C4440`.
- Se aplico unicamente `backend/migrations/011_cambio_obligatorio_password.sql` en una sesion MySQL. La columna final es `debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0`.
- Las 20 cuentas existentes conservan el indicador en 0; ninguna requiere cambio obligatorio. Los conteos de las 16 tablas coinciden con la referencia previa. La huella SHA-256 de los campos existentes de usuarios (incluidos hashes, sin exponerlos) y la huella de relaciones entre talleres, mecanicos, categorias, citas y vehiculos coinciden con el estado previo. `CHECK TABLE usuarios` devolvio `OK`.
- La deteccion de esquema usada por el backend devuelve `true`; el endpoint ya no debe responder que falta la migracion. La migracion no genera contrasenas ni modifica claves existentes.
- No se probaron contrasenas reales ni se consulto una sesion administrativa autenticada. El login de QA, las rutas administrativas, el bloqueo por cambio obligatorio y el flujo de reset ya aprobaron en `backend/tests/perfil.integration.cjs` (186 verificaciones aisladas); las cuentas reales deben validarse manualmente con sus credenciales.
- No se genero contrasena temporal ni se restablecio una cuenta real durante esta aplicacion.

## Reprogramacion y cancelacion de citas - 2026-11-27

**Implementado:**

- Cliente y propietario de taller pueden reprogramar y cancelar citas propias/de
  su establecimiento mediante `PATCH /api/citas/:id/reprogramar` y
  `PATCH /api/citas/:id/cancelar`. La disponibilidad de edición reutiliza
  `GET /api/citas/disponibilidad` con `cita_id`; backend valida propiedad para
  ambos roles y excluye la cita editada de los slots ocupados.
- Solo se permite modificar citas `pendiente` o `aceptada` sin avances asociados.
  Reprogramar exige fecha futura dentro del horario de atención, comprueba
  solapamiento del taller y vehículo, ignora la propia cita y ejecuta la
  actualización en transacción. Mantiene el mecánico y reinicia
  `confirmada_mecanico` y `fecha_confirmacion_mecanico`.
- Cancelar cambia únicamente `citas.estado` a `cancelada`; los registros de
  historial permanecen intactos. Las citas canceladas dejan de ocupar slots.
  También se bloqueó la ruta anterior de cambio de estado del taller si existen
  avances, evitando eludir la regla desde una llamada directa a la API.
- La interfaz cliente y taller ofrece selector de fecha/horario, mensajes de
  resultado y confirmación antes de cancelar. Oculta las acciones para estados
  terminales y citas con avances; la API vuelve a validar todas las restricciones.
- No se crearon migraciones, tablas ni columnas. No se modificó la base habitual.

**Archivos relacionados modificados:**

- Backend: `backend/controllers/citaController.js`,
  `backend/controllers/tallerController.js`, `backend/routes/citaRoutes.js`.
- Frontend: `frontend/src/components/AccionesCita.jsx`,
  `frontend/src/pages/Citas.jsx`, `frontend/src/pages/CitasTaller.jsx`,
  `frontend/src/styles/Citas.css`, `frontend/src/styles/CitasTaller.css`.
- QA: `backend/tests/citas.modificacion.integration.cjs`,
  `backend/tests/citas.horarios.integration.cjs`,
  `backend/tests/citas.horarios.test.cjs`, `backend/tests/historial.integration.cjs`.

**Validación automatizada en QA aislado:**

- `node backend/tests/citas.horarios.integration.cjs --run --modificaciones`:
  16 verificaciones nuevas y 37 casos HTTP/MySQL existentes aprobados. El runner
  verificó contenedor exclusivo MySQL 8, base QA vacía, puerto local aleatorio,
  `/var/lib/mysql` en tmpfs, cero montajes persistentes y no carga de `.env`.
- `node backend/tests/citas.horarios.integration.cjs --run --historial`:
  201 respuestas HTTP verificadas; incluye regresión de historial, evidencias,
  permisos, citas terminales y rechazo de cancelación con avances.
- `node --test backend/tests/citas.horarios.test.cjs`: 55/55 pruebas aprobadas.
- `node --check` de controladores y runners modificados: aprobado.
- `npm run lint` y `npm run build` del frontend: aprobados.
- La regresión precisó actualizar una expectativa antigua que permitía cancelar
  una cita con avances. Ahora verifica que la API la rechaza y que el historial
  sigue accesible. Un fixture unitario se actualizó para incluir el campo `activo`
  y la identidad usados por la implementación actual.

**Pendiente:** validación manual visual de los formularios y acciones en navegador
para cliente y taller. No se afirma una comprobación visual en esta tarea.

## PWA instalable — 2026-11-27

**Implementado:**

- `vite-plugin-pwa` genera el manifest y Service Worker con modo `standalone`, nombre FixGo, metadatos en español, colores de marca y orientación adaptable. La compilación precachea el shell, JS, CSS e imágenes estáticas; usa fallback SPA a `index.html` y excluye rutas `/api/`.
- No se definieron rutas de caché en tiempo de ejecución ni colas offline. El interceptor Axios notifica fallos de transporte; la interfaz indica desconexión y que operaciones sin confirmación del servidor no se guardaron. Al recuperar una respuesta de API o conexión, el indicador se limpia.
- La interfaz detecta `beforeinstallprompt`, estado instalado y modo standalone. Si no hay evento de instalación, ofrece instrucciones manuales; incluye guía específica para iOS Safari. Las actualizaciones del Service Worker se consultan periódicamente, se anuncian y requieren acción del usuario antes de recargar.
- Identidad PWA basada en el logo FixGo actualizado: PNG de 192x192, 512x512, maskable 512x512, favicon y Apple Touch Icon. `sharp` los genera desde `frontend/src/assets/fixgo-logo-master.png`; `npm run generate:pwa-icons` repite la exportación.
- El logo `backend/uploads/talleres/316c42ac-60b5-4e20-8921-e10d223daa06.png` se rediseñó conservando el emblema mecánico, con formas planas y la paleta azul/turquesa/naranja. Se guardó el original en `backups/fixgo-logo-original-2026-11-27.png` antes de reemplazar el archivo.
- `VITE_API_URL` permite configurar el endpoint HTTPS de producción sin cambiar la API local predeterminada. El host del frontend debe tener fallback SPA y HTTPS; CORS debe aceptar su origen cuando API y frontend usen dominios distintos.

**Validaciones automatizadas:** `npm run lint`, `npm run build` y `npm run verify:pwa-build` aprobados. El verificador comprobó manifest, modos y colores, los tres PNG y sus dimensiones, precache de 16 recursos, fallback SPA y ausencia de rutas dinámicas/API en el Service Worker. Por HTTP, `vite preview` devolvió 200 para `/`, `/cliente/citas`, `/admin/usuarios`, `/taller/citas`, `/mecanico`, manifest, Service Worker y los iconos.

**Pendiente de validación manual:** instalación real y actualización en Chrome de escritorio/Android, Safari iOS y otros navegadores; prueba de modo offline y restauración de red en DevTools y en dispositivos. El desarrollo Vite no registra el Service Worker; se usa `vite preview` en localhost para validar la compilación PWA. iOS no expone `beforeinstallprompt` y requiere el flujo manual de Safari.

**Observación de dependencias:** la instalación de las herramientas PWA informó 17 vulnerabilidades en el árbol npm (7 moderadas y 10 altas); no se ejecutó una auditoría detallada ni se aplicaron actualizaciones automáticas.

## Preparación para despliegue en Render — 2026-11-27

**Preparado en código (sin desplegar):**

- `render.yaml` define `fixgo-api` como Node Web Service y `fixgo-frontend` como Static Site, con raíces, comandos, health check y rewrite `/*` → `/index.html`.
- Express lee `PORT`, escucha en `0.0.0.0`, valida configuración obligatoria de producción y limita CORS a los orígenes HTTPS declarados. `GET /api/health` comprueba MySQL mediante `SELECT 1` y responde 503 sin detalles de conexión cuando falla.
- La configuración actual de Render apunta a TiDB Cloud Starter: `DB_PORT=4000`, TLS requerido, validación del certificado y archivo CA vía `DB_SSL_CA_PATH`. No hay contraseñas ni JWT secrets en `render.yaml`; Render genera `JWT_SECRET`. Los paquetes declaran Node `>=22.12.0 <25`.
- `VITE_API_URL` es obligatorio en build de producción y debe ser HTTPS. El valor puede ser el host de la API o la URL terminada en `/api`; el cliente normaliza el prefijo. El fallback `http://localhost:3000/api` solo se usa en desarrollo. El precache PWA no incorpora respuestas API privadas.

**Base de datos:** no se ejecutaron consultas ni migraciones. `backend/base_de_datos.sql` declara 17 tablas y el esquema final con los cambios de 001–012. Para una instalación nueva, importa ese archivo una sola vez en MySQL 8 vacío y no vuelvas a ejecutar las migraciones encima. No hay runner automático de migraciones. Para producción nueva se debe crear una base MySQL externa vacía llamada `taller_mecanico`; no usar la base de desarrollo ni importar respaldos. Las bases heredadas requieren diagnóstico y migración individual con respaldo.

**Limitación que bloquea cargas persistentes:** perfiles, imágenes de talleres y evidencias se almacenan en disco local (`PERFILES_DIR`, `TALLERES_DIR`, `EVIDENCIAS_DIR`). Render requiere un disco persistente antes de habilitar esas cargas. El Blueprint no crea ni presupuesta dicho disco; el procedimiento documentado en README indica montar `/var/data` y configurar los tres directorios. Hasta entonces, el despliegue puede servir la aplicación pero los archivos podrían perderse al reiniciar o desplegar.

**Validación ejecutada:** `npm run lint` aprobado; `npm run build` aprobado con `VITE_API_URL=https://fixgo-api.onrender.com/api`; `npm run verify:pwa-build` aprobado (13 recursos precacheados, sin caché dinámica de API); `node --check app.js` y `node --check config/db.js` aprobados; `git diff --check` sin errores. `vite preview` sirvió por HTTP con 200 la raíz, `/admin/usuarios`, `/cliente/citas`, manifest, Service Worker e icono. Se comprobó que `render.yaml` y el bundle de producción no contienen hosts locales ni la URL local de API. El primer intento de build/preview en sandbox encontró `spawn EPERM`; ambos se completaron fuera del sandbox. No se ejecutaron consultas ni migraciones. Render aún debe validar el Blueprint al crearse; no se probaron HTTPS, conexiones a servicios reales ni despliegue.

**Pasos manuales pendientes:** comprobar que los dominios onrender.com estén disponibles; actualizar `CORS_ORIGINS` y `VITE_API_URL` si Render asigna otros dominios o se añade dominio propio; cargar `isrgrootx1.pem` como Secret File de la API y confirmar que esté en `/etc/secrets/isrgrootx1.pem`; proporcionar credenciales de TiDB; permitir conexiones salientes desde Render; adjuntar disco persistente; importar esquema en la base vacía; crear el primer administrador; desplegar y verificar `/api/health`, login, rutas React, PWA e instalación. No se desplegó nada ni se cambió Docker o la base de desarrollo.

### Ajuste TiDB Cloud Starter — 2026-11-27

- `render.yaml` usa `DB_PORT=4000`, `DB_SSL=true` y `DB_SSL_CA_PATH=/etc/secrets/isrgrootx1.pem`.
- `backend/config/db.js` lee el PEM desde el path configurado (o acepta contenido PEM por `DB_SSL_CA`), requiere `rejectUnauthorized: true` y limita TLS a 1.2 o superior. `backend/app.js` rechaza el arranque de producción si `DB_SSL` no está habilitado.
- Se inspeccionó el certificado local con `X509Certificate`: sujeto e issuer `ISRG Root X1`, vigente del 2015-06-04 al 2035-06-04. Es un certificado raíz público; no es una contraseña ni clave privada. El PEM no se incorporó al Blueprint ni se modificó/eliminó. En Render se debe cargar manualmente como Secret File `isrgrootx1.pem`.
- `npm run lint`, build, health check conectado a TiDB y handshake TLS aún no se han probado con el servicio real. No hubo conexión, importación, migración ni cambio en ninguna base.
