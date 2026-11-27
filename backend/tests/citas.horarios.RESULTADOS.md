# Validación de horarios de citas

Ejecución: 2026-10-25. Alcance: creación y disponibilidad de citas, permisos,
persistencia y concurrencia del backend. La validación integral en navegador
permanece pendiente.

## Cambio

`controllers/citaController.js` consulta los bloques del día dentro de la
transacción de creación, usando la misma conexión y `FOR UPDATE`. La cita
completa debe caber en un bloque. Conserva propiedad, duración del servidor,
conflictos, commit, rollback y liberación de conexión. Comparte consulta y
regla de contención con disponibilidad, incluyendo segundos, y revalida la
fecha futura después de esperar bloqueos.

El README presenta citas/horarios como pendientes; PROJECT_STATUS contiene
una afirmación de revalidación del POST que no correspondía al código previo.
La implementación actual y el primer hallazgo de la auditoría fueron la
referencia para esta corrección. No se reescribieron esos documentos.

## Aislamiento comprobado antes de las escrituras

La ejecución se pausó después de consultas de identidad y antes de cargar el
esquema o ejecutar peticiones HTTP. Una inspección independiente de Docker
confirmó los mismos datos:

| Elemento | Valor observado |
| --- | --- |
| Contenedor | `fix-go-citas-test-aa90c5e2be49` |
| ID completo | `f03589fc79b8311ebb90e61bd694e0cd394865769c13a6f382c9d25e56506d60` |
| Imagen | `mysql:8.0`, disponible localmente; sin descarga |
| Puerto publicado | `127.0.0.1:52047` → `3306/tcp` |
| Mounts | `[]`, sin bind mounts ni volúmenes persistentes |
| Tmpfs | `/var/lib/mysql: rw` |
| Eliminación automática | `AutoRemove=true` |
| Host del backend | `127.0.0.1`, puerto `52047`, sin socket alternativo |
| Base y usuario | `fix_go_citas_test`, `fix_go_test` |
| Hostname MySQL | `f03589fc79b8`, coincide con el contenedor |
| UUID MySQL | `f485cc38-d0f2-11f1-803d-c229edcfd146` |
| Tablas antes del esquema | `0` |

La conexión inicial y el pool del backend devolvieron la misma identidad de
servidor, base y usuario. Se comprobaron las opciones efectivas del pool,
incluidos host, puerto, base, usuario y contraseña generada para esa ejecución.
Las contraseñas no se registraron.

El runner no lee `.env` ni utiliza variables `DB_*` o `QA_API_URL`. Inyecta el
pool verificado en la caché del módulo `config/db.js` antes de cargar las rutas
reales de citas y talleres; comprueba que la configuración habitual no se
ejecutó y que `dotenv` no se cargó. El servidor Express usa un puerto local
asignado por el sistema y las peticiones usan exclusivamente esa dirección.
El esquema se carga en la base temporal retirando sus instrucciones originales
`CREATE DATABASE` y `USE`; no se modifica el archivo SQL del proyecto.

## Resultados reales

Comandos desde la raíz, salvo el lint:

| Comprobación | Resultado |
| --- | --- |
| `node --test backend/tests/citas.horarios.test.cjs` | 55 pruebas aprobadas, 0 fallidas |
| `node backend/tests/citas.horarios.integration.cjs --inspect-first` | 37 casos HTTP/MySQL aprobados, salida 0 |
| `node --check` del controlador y de ambos archivos de pruebas | Aprobado |
| `npm run lint` desde `frontend/` | Aprobado |
| `git diff --check` | Aprobado; avisos de conversión LF/CRLF |

La primera ejecución de `node --test` fue bloqueada por `spawn EPERM` del
sandbox; se repitió con permiso de ejecución y aprobó. El intento HTTP anterior
fue interrumpido antes de ejecutarse; se comprobó que no dejó proceso ni
contenedor de estas pruebas. No se cuenta ese intento como validación.

Cobertura HTTP/MySQL: citas válidas; límites exactos; antes de apertura;
después de cierre; final fuera del bloque; segundos; reparación de 120 minutos;
descripción requerida; vehículo ajeno; taller inexistente; duración e identidad
manipuladas; fecha inválida/pasada; tipo inválido; inicio fuera de la cuadrícula;
día cerrado/sin horarios; pausas; medianoche; coherencia GET/POST; 401 y 403;
solapamientos de taller y vehículo; adyacencia; estados activos y terminales;
cambio de horario posterior al GET; reservas simultáneas y espera por bloqueo
del taller. Cada rechazo comprueba que no se insertan nuevas citas.

Las pruebas sin MySQL cubren además los siete días semanales, fallos de conexión,
inicio de transacción, consulta, inserción, commit y rollback, liberación de
conexión y vencimiento de la hora solicitada mientras se esperan bloqueos.

## Limpieza y límites

El runner cerró el servidor HTTP y el pool, detuvo únicamente el ID que creó y
Docker retiró el contenedor y su tmpfs. Las consultas posteriores por ID completo
y etiqueta `fix-go.test=citas-horarios` devolvieron cero contenedores. No se usó
el volumen `mysql_data` ni la base habitual del proyecto.

Se compararon hashes con el estado local anterior: el único archivo preexistente
modificado por esta tarea es `controllers/citaController.js`. Sus funciones desde
`asignarMecanico` en adelante permanecen idénticas al estado inicial, incluidos
los cambios locales de seguimiento. Se agregaron las dos suites y este registro.

Pendiente: interacción real desde AgendarCita, consola/red del navegador y
recarga F5. No se ejecutó la regresión `historial.integration.cjs` porque carga
la configuración habitual y no garantiza aislamiento. No se validó ni modificó
el esquema de la instancia habitual ni se ejecutó un build del frontend.

## Validación visual en navegador - 30 de octubre de 2026

Este apartado registra la validación del formulario real de AgendarCita en el
navegador integrado y completa el pendiente visual indicado en la evidencia del
25 de octubre. Se conserva íntegro el registro histórico anterior. Los resultados
visuales siguientes proceden de la sesión realizada antes de este cierre documental;
no se repitieron las interacciones durante el cierre.

### Comprobaciones realizadas

- Login correcto con una cuenta temporal.
- Día sin horario: se mostró "No hay horarios disponibles para esta fecha".
- Reparación: duración de 120 minutos y descripción obligatoria.
- Los horarios ofrecidos respetaron los bloques del taller y la pausa entre bloques.
- Creación válida desde el formulario, confirmación y navegación a "Mis citas".
- La cita persistió después de recargar la página con F5.
- La persistencia también se comprobó directamente en MySQL temporal.
- Al cerrar el taller después de seleccionar una hora, el backend rechazó la
  creación y no insertó otra cita.
- Al ocupar el horario después de seleccionarlo, se mostró "Ese horario ya no está
  disponible. Selecciona otro". Tras el 409 se refrescó la disponibilidad y el
  botón quedó deshabilitado hasta seleccionar otra hora.
- Las consultas de consola del navegador no mostraron errores ni advertencias
  durante las comprobaciones.

### Respuestas HTTP observadas

| Operación | Código observado |
| --- | --- |
| Login temporal | 200 |
| Consultas | 200 y 304 |
| Creación válida | 201 |
| Reserva solapada | 409; seguido de actualización de disponibilidad |

El rechazo por cierre del taller fue comprobado visualmente, pero la línea HTTP
exacta no quedó recuperada. Al intentar leer la sesión de terminal `76607`, la
herramienta respondió `Unknown process id 76607`. No se atribuye a esta observación
un código deducido del controlador ni de las suites anteriores.

### Entorno aislado y revisión del soporte de pruebas

La ejecución visual utilizó `node backend/tests/citas.horarios.integration.cjs
--run --browser`, con datos temporales, Express y el frontend real servido por Vite.
Antes de las escrituras se verificaron base vacía, identidad coincidente del
servidor, ausencia de montajes persistentes y `/var/lib/mysql` en tmpfs. No se usó
la base real, el `.env` habitual ni la configuración habitual de conexión.

La revisión estática de los dos runners confirmó que `--browser` es opcional;
sin esa opción continúa la rama de pruebas HTTP/MySQL. El registro HTTP usa
`req.originalUrl`. Las claves MySQL, JWT y de la cuenta visual se generan para
cada ejecución; no se incorporan credenciales reales. La transformación Vite
sustituye `http://localhost:3000/api` por `/api` únicamente en memoria, con
`configFile:false` y `envFile:false`; `frontend/src/services/api.js` conserva su
URL original y no fue modificado. El comando `salir` alcanza el cierre de Vite
y, después, el bloque `finally` del runner para cerrar Express, el pool y el
contenedor exclusivo.

Ambos archivos siguen sin seguimiento en Git; por ello se revisaron como adiciones
completas con `git diff --no-index`, sin disponer de una versión anterior en Git
para comparar sólo los cambios de esta etapa. La continuidad de la rama sin
`--browser` se revisó en código, sin volver a ejecutar su suite.

### Capturas y límites de la evidencia

- [backend/tests/citas.browser.persistencia.jpg](citas.browser.persistencia.jpg)
- [backend/tests/citas.browser.rechazo.jpg](citas.browser.rechazo.jpg)

Estas capturas son evidencia visual complementaria y no sustituyen las suites
automatizadas previas. Las **55 pruebas sin MySQL y los 37 casos HTTP/MySQL NO
fueron reejecutados durante esta validación visual ni durante su cierre documental**.
Sus resultados se conservan como evidencia histórica del 25 de octubre.

### Cierre y comprobaciones finales

Al iniciar el cierre seguían activos el runner PID `1680`, el servidor temporal
`127.0.0.1:50270` y MySQL temporal `127.0.0.1:59564`, en la base
`fix_go_citas_test` y el contenedor `fix-go-citas-test-0077cf7b484b`, ID completo
`0999668a63411eb707f1e06ff71892c05d86297e19db0b0eef63391411416da5`.
Se revalidaron nombre, ID, etiqueta, puerto, ausencia de montajes persistentes,
tmpfs y `AutoRemove=true` antes de detenerlo.

La sesión anterior no permitía enviar `salir`. Se detuvo exclusivamente el PID
`1680`, identificado por su comando exacto y por el puerto `50270`, sin procesos
hijos encontrados. Después se detuvo el contenedor por su ID completo; Docker
lo eliminó automáticamente. No se presenta este cierre externo como una ejecución
observada de los bloques `finally` del runner.

La comprobación posterior confirmó: PID ausente, contenedor ausente, ningún
listener en `50270` ni `59564`, y los otros diez contenedores conservados por ID.
`taller_mysql` permaneció activo en `3306`; no se accedió a su base de datos.
No se eliminaron otros contenedores ni volúmenes y no se ejecutó
`docker compose down -v`.

`node --check backend/tests/citas.horarios.integration.cjs` y
`node --check backend/tests/citas.horarios.browser.cjs` aprobaron con salida 0.
Durante este cierre sólo se añadió esta sección al documento; no se modificaron
los runners, el controlador ni el frontend, ni los cambios locales de otras
funcionalidades. No se hizo commit ni push.
