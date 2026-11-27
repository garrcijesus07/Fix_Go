// node tests/citas.horarios.integration.cjs --inspect-first (desde backend/).
// Revisar el informe de aislamiento y escribir EJECUTAR para iniciar las escrituras.
// --run permite la ejecucion automatica con las mismas comprobaciones obligatorias.
// Requiere Docker y la imagen local mysql:8.0; no descarga imagenes ni lee .env.
// Crea su propio MySQL efimero, sin volumen, y lo detiene al terminar.
// No admite una URL de API ni credenciales/base externas.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const readline = require('node:readline/promises');
const { setTimeout: esperar } = require('node:timers/promises');
const mysql = require('mysql2');
const mysqlPromise = require('mysql2/promise');
const express = require('express');
const jwt = require('jsonwebtoken');

// --historial --resenas-legadas reproduce el esquema sin resenas.cita_id.
// --resenas ejecuta la suite existente en un contenedor verificado y vacÃ­o.
const basePruebas = process.argv.includes('--resenas') ? 'fix_go_resenas_qa_aislada' : 'fix_go_citas_test';
const nombre = `fix-go-citas-test-${randomBytes(6).toString('hex')}`;
const secretoPruebas = randomBytes(32).toString('hex');
const claveMysql = randomBytes(32).toString('hex');
const jwtAnterior = process.env.JWT_SECRET;
const evidenciasAnterior = process.env.EVIDENCIAS_DIR;
let directorioEvidencias;
let contenedor;
let pool;
let servidor;
let comprobaciones = 0;
const docker = (args, opciones = {}) => execFileSync('docker', args, {
    encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], ...opciones
}).trim();

async function main() {
    try {
        assert.ok(process.argv.includes('--inspect-first') || process.argv.includes('--run'),
            'Usar --inspect-first para revisar aislamiento antes de escribir, o --run para QA automatizado');
        assert.ok(!process.argv.includes('--resenas-legadas') ||
            (process.argv.includes('--historial') && !process.argv.includes('--resenas')));
        contenedor = docker([
            'run', '--detach', '--rm', '--pull=never', '--name', nombre,
            '--label', 'fix-go.test=citas-horarios', '--tmpfs', '/var/lib/mysql:rw',
            '--publish', '127.0.0.1::3306',
            '--env', 'MYSQL_ROOT_PASSWORD', '--env', 'MYSQL_PASSWORD',
            '--env', `MYSQL_DATABASE=${basePruebas}`, '--env', 'MYSQL_USER=fix_go_test',
            'mysql:8.0'
        ], { env: { ...process.env, MYSQL_ROOT_PASSWORD: randomBytes(32).toString('hex'), MYSQL_PASSWORD: claveMysql } });
        assert.match(contenedor, /^[a-f0-9]{64}$/);
        const [info] = JSON.parse(docker(['inspect', contenedor]));
        assert.equal(info.Id, contenedor);
        assert.equal(info.Name, `/${nombre}`);
        assert.equal(info.Config.Labels['fix-go.test'], 'citas-horarios');
        assert.ok(info.HostConfig.Tmpfs['/var/lib/mysql']);
        assert.ok(info.Mounts.every(m => m.Type === 'tmpfs'), 'No permitir volumenes ni directorios del host');
        const puerto = info.NetworkSettings.Ports['3306/tcp'][0];
        assert.equal(puerto.HostIp, '127.0.0.1');
        assert.ok(Number(puerto.HostPort) > 0 && Number(puerto.HostPort) !== 3306);
        const config = Object.freeze({
            host: '127.0.0.1', port: Number(puerto.HostPort),
            user: 'fix_go_test', password: claveMysql, database: basePruebas,
            connectTimeout: 2000
        });
        console.log(`Contenedor exclusivo ${nombre}; MySQL en 127.0.0.1:${puerto.HostPort}, datos en tmpfs.`);

        let inicial;
        for (let intento = 0; intento < 90; intento++) {
            try {
                inicial = await mysqlPromise.createConnection({ ...config, multipleStatements: true });
                break;
            } catch (error) {
                if (!['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ETIMEDOUT', 'ER_ACCESS_DENIED_ERROR'].includes(error.code)) throw error;
                if (intento % 10 === 0) console.log('Esperando inicializacion del MySQL exclusivo...');
                await esperar(1000);
            }
        }
        assert.ok(inicial, 'MySQL no inicio a tiempo');
        try {
            const [[identidad]] = await inicial.query(
                'SELECT DATABASE() AS nombre, @@hostname AS host, @@server_uuid AS uuid, CURRENT_USER() AS usuario'
            );
            assert.equal(identidad.nombre, basePruebas);
            assert.equal(identidad.host, info.Config.Hostname, 'El servidor conectado debe ser el contenedor creado');
            assert.equal(identidad.usuario.split('@')[0], 'fix_go_test');
            const [[tablas]] = await inicial.query(
                'SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = ?', [basePruebas]
            );
            assert.equal(tablas.total, 0, 'Solo ejecutar en una base nueva y vacia');
            pool = mysql.createPool({ ...config, connectionLimit: 5 });
            const efectiva = pool.config.connectionConfig;
            for (const clave of ['host', 'port', 'user', 'password', 'database']) {
                assert.equal(efectiva[clave], config[clave], `Configuracion efectiva inesperada: ${clave}`);
            }
            assert.ok(!efectiva.socketPath, 'No permitir redireccion a un socket');
            const [[servidorPool]] = await pool.promise().query(
                'SELECT DATABASE() AS nombre, @@hostname AS host, @@server_uuid AS uuid, CURRENT_USER() AS usuario'
            );
            assert.deepEqual(servidorPool, identidad, 'El backend debe usar exactamente el servidor verificado');
            const moduloDb = require.resolve('../config/db');
            assert.equal(require.cache[moduloDb], undefined, 'La configuracion habitual no debe haberse cargado');
            require.cache[moduloDb] = { id: moduloDb, filename: moduloDb, loaded: true, exports: pool };
            process.env.JWT_SECRET = secretoPruebas;
            if (process.argv.includes('--historial') || process.argv.includes('--browser')) {
                directorioEvidencias = fs.mkdtempSync(path.join(os.tmpdir(), 'fix-go-evidencias-test-'));
                process.env.EVIDENCIAS_DIR = directorioEvidencias;
            }
            // Cargar antes de escribir para verificar que todas las rutas usan el pool exclusivo.
            require('../routes/citaRoutes');
            require('../routes/tallerRoutes');
            assert.equal(require('../config/db'), pool);
            assert.equal(require.cache[require.resolve('dotenv')], undefined, 'No cargar archivos .env');
            console.log(JSON.stringify({
                aislamiento: 'VERIFICADO; sin escrituras de pruebas todavia',
                contenedor: { id: info.Id, nombre: info.Name, hostname: info.Config.Hostname, imagen: info.Config.Image },
                puertos: info.NetworkSettings.Ports, montajes: info.Mounts, tmpfs: info.HostConfig.Tmpfs,
                conexionBackend: { host: efectiva.host, port: efectiva.port, user: efectiva.user, database: efectiva.database,
                    password: '[generada para esta ejecucion; no se muestra]', socketPath: efectiva.socketPath || null },
                servidorConfirmado: identidad, tablasExistentes: tablas.total,
                configuracionHabitualEjecutada: false, dotenvCargado: false,
                variablesDBHeredadasUtilizadas: false
            }, null, 2));
            if (process.argv.includes('--inspect-first')) {
                const entrada = readline.createInterface({ input: process.stdin, output: process.stdout });
                try {
                    const respuesta = await entrada.question('PAUSA ANTES DE ESCRITURAS. Escribir EJECUTAR tras revisar el aislamiento: ');
                    assert.equal(respuesta.trim(), 'EJECUTAR', 'Pruebas canceladas antes de escribir');
                } finally {
                    entrada.close();
                }
            }
            // Usar el esquema real, sustituyendo solo sus dos instrucciones de seleccion de base.
            if (process.argv.includes('--restauracion-008')) {
                await require('./resenas.migracion008.integration.cjs')({ db: inicial, pool });
                return;
            }
            let esquema = fs.readFileSync(path.join(__dirname, '../base_de_datos.sql'), 'utf8')
                .replace(/CREATE DATABASE IF NOT EXISTS `taller_mecanico`[\s\S]*?;/, '')
                .replace(/USE `taller_mecanico`;/, '');
            assert.ok(!/\b(?:CREATE\s+DATABASE|USE\s+`)/i.test(esquema));
            if (process.argv.includes('--notificaciones')) {
                esquema = esquema.replace(/CREATE TABLE IF NOT EXISTS `notificaciones`[\s\S]*?;\r?\n/, '');
            }
            if (process.argv.includes('--resenas-legadas')) {
                // SÃ³lo cambia el CREATE de la base QA vacÃ­a; no ejecuta ALTER ni migraciones.
                esquema = esquema.replace(/CREATE TABLE IF NOT EXISTS `resenas`[\s\S]*?;/, (tabla) => {
                    const legada = tabla
                        .replace(/    `cita_id` INT (?:NOT )?NULL,\r?\n/, '')
                        .replace(/    UNIQUE KEY `uq_resenas_cita` \(`cita_id`\),\r?\n/, '')
                        .replace(/    CONSTRAINT `fk_resenas_cita`[^\n]*\r?\n        ON UPDATE NO ACTION ON DELETE NO ACTION,\r?\n/, '');
                    assert.ok(!legada.includes('cita_id'));
                    return legada;
                });
            }
            await inicial.query(esquema);
            if (process.argv.includes('--notificaciones')) {
                const [[antesMigracion]] = await inicial.query(
                    "SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'notificaciones'"
                );
                assert.equal(antesMigracion.total, 0, 'La tabla QA debe existir solo por la migracion 012');
                const migracion = fs.readFileSync(path.join(__dirname, '../migrations/012_notificaciones_internas.sql'), 'utf8');
                await inicial.query(migracion);
                await inicial.query(migracion);
                const [columnasNotificacion] = await inicial.query('SHOW COLUMNS FROM notificaciones');
                assert.deepEqual(columnasNotificacion.map((columna) => columna.Field), [
                    'id', 'usuario_id', 'titulo', 'mensaje', 'tipo', 'cita_id', 'leida', 'created_at'
                ]);
                console.log('Migracion 012 aplicada dos veces en QA; estructura e idempotencia verificadas.');
            }
            const [columnas] = await inicial.query("SHOW COLUMNS FROM resenas LIKE 'cita_id'");
            assert.equal(columnas.length, process.argv.includes('--resenas-legadas') ? 0 : 1);
            console.log(`Esquema QA: resenas.cita_id ${columnas.length ? 'presente' : 'ausente'}.`);
            if (process.argv.includes('--resenas')) {
                console.log(execFileSync(process.execPath, [path.join(__dirname, 'resenas.integration.cjs')], {
                    encoding: 'utf8', timeout: 60000,
                    env: { ...process.env, QA_DB_HOST: config.host, QA_DB_PORT: String(config.port),
                        QA_DB_USER: config.user, QA_DB_PASSWORD: config.password, QA_DB_NAME: config.database }
                }));
                return;
            }
        } finally {
            await inicial.end();
        }

        const db = pool.promise();
        const app = express();
        if (process.argv.includes('--browser')) {
            app.use((req, res, next) => {
                res.on('finish', () => { if (req.originalUrl.startsWith('/api/')) console.log(`HTTP ${req.method} ${req.originalUrl} ${res.statusCode}`); });
                next();
            });
        }
        app.use(express.json());
        app.use('/api/citas', require('../routes/citaRoutes'));
        app.use('/api/talleres', require('../routes/tallerRoutes'));
        app.use('/api/notificaciones', require('../routes/notificacionRoutes'));
        if (process.argv.includes('--notificaciones')) app.use('/api/mecanicos', require('../routes/mecanicoRoutes'));
        if (process.argv.includes('--foro')) app.use('/api/foro', require('../routes/foroRoutes'));
        servidor = app.listen(0, '127.0.0.1');
        await once(servidor, 'listening');
        const url = `http://127.0.0.1:${servidor.address().port}/api`;
        if (process.argv.includes('--historial')) {
            for (const [ruta, modulo] of [['auth', 'authRoutes'], ['vehiculos', 'vehiculoRoutes'], ['categorias', 'categoriaRoutes'], ['mecanicos', 'mecanicoRoutes']]) {
                app.use(`/api/${ruta}`, require(`../routes/${modulo}`));
            }
            await db.query("INSERT INTO categorias (nombre, slug) VALUES ('MecÃ¡nica QA', 'mecanica_qa')");
            const conexionQA = await db.getConnection();
            try { await require('./historial.integration.cjs')({ db: conexionQA, url }); }
            finally { conexionQA.release(); }
            return;
        }
        if (process.argv.includes('--browser')) {
            await require('./citas.horarios.browser.cjs')({ app, db, url });
            return;
        }
        const tokens = {};
        for (const [id, rol] of [[1, 'cliente'], [2, 'taller'], [3, 'cliente'], [4, 'mecanico'], [5, 'administrador']]) {
            await db.query('INSERT INTO usuarios (id, nombre, correo, password, rol) VALUES (?, ?, ?, ?, ?)',
                [id, `QA ${rol}`, `qa-${id}@example.test`, randomBytes(32).toString('hex'), rol]);
            tokens[rol === 'cliente' && id === 3 ? 'ajeno' : rol] = jwt.sign({ id, rol, av: 0 }, secretoPruebas, { expiresIn: '10m' });
        }
        await db.query("INSERT INTO talleres (id, usuario_id, nombre) VALUES (1, 2, 'QA A'), (2, 2, 'QA B')");
        await db.query("INSERT INTO vehiculos (id, cliente_id, marca) VALUES (1, 1, 'QA'), (2, 3, 'QA ajeno')");
        const futura = new Date(); futura.setDate(futura.getDate() + 14);
        const dia = `${futura.getFullYear()}-${String(futura.getMonth() + 1).padStart(2, '0')}-${String(futura.getDate()).padStart(2, '0')}`;
        const semana = (bloques = [['09:00:00', '18:00:00']]) => Array.from({ length: 7 }, (_, dia_semana) =>
            bloques.map(([hora_inicio, hora_fin]) => ({ dia_semana, hora_inicio, hora_fin }))).flat();
        const request = async (method, ruta, body, token = tokens.cliente) => {
            const response = await fetch(`${url}${ruta}`, {
                method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000)
            });
            return { status: response.status, body: await response.json() };
        };
        const horarios = async (bloques, taller = 1) => {
            const r = await request('PUT', `/talleres/${taller}/horarios`, { horarios: semana(bloques) }, tokens.taller);
            assert.equal(r.status, 200, JSON.stringify(r.body));
        };
        const body = (hora = '10:00', extra = {}) => ({
            vehiculo_id: 1, taller_id: 1, tipo_cita: 'diagnostico', fecha: `${dia}T${hora}`, ...extra
        });
        const contar = async () => (await db.query('SELECT COUNT(*) AS total FROM citas'))[0][0].total;
        const caso = async (nombreCaso, accion) => {
            await db.query('DELETE FROM notificaciones');
            await db.query('DELETE FROM citas');
            await horarios();
            await accion();
            comprobaciones++;
            console.log(`OK ${nombreCaso}`);
        };
        const verificarReserva = async (datos, esperado, token) => {
            const antes = await contar();
            const r = await request('POST', '/citas', datos, token);
            assert.equal(r.status, esperado, `HTTP ${r.status}; esperado ${esperado}; ${JSON.stringify(r.body)}`);
            assert.equal(await contar(), antes + (esperado === 201 ? 1 : 0), 'Persistencia incorrecta');
            if (esperado === 201) {
                const [[fila]] = await db.query('SELECT * FROM citas WHERE id = ?', [r.body.id]);
                assert.equal(fila.cliente_id, 1);
                assert.equal(fila.duracion_minutos, datos.tipo_cita === 'reparacion' ? 120 : 60);
                assert.equal(fila.estado, 'pendiente');
                assert.equal(fila.mecanico_id, null);
            }
            return r;
        };
        for (const [titulo, hora, extra, status] of [
            ['cita valida', '10:00', {}, 201],
            ['apertura exacta', '09:00', {}, 201],
            ['cierre exacto', '17:00', {}, 201],
            ['antes de apertura', '08:30', {}, 400],
            ['despues del cierre', '18:30', {}, 400],
            ['termina despues del cierre', '17:30', {}, 400],
            ['excede cierre un segundo', '17:00:01', {}, 400],
            ['reparacion valida', '16:00', { tipo_cita: 'reparacion', descripcion_falla: 'Frenos' }, 201],
            ['reparacion demasiado tarde', '17:00', { tipo_cita: 'reparacion', descripcion_falla: 'Frenos' }, 400],
            ['reparacion sin descripcion', '10:00', { tipo_cita: 'reparacion' }, 400],
            ['vehiculo ajeno', '10:00', { vehiculo_id: 2 }, 404],
            ['taller inexistente', '10:00', { taller_id: 999 }, 404],
            ['ignora duracion e identidad manipuladas', '10:00', { duracion_minutos: 1, cliente_id: 3, mecanico_id: 4, estado: 'aceptada' }, 201],
            ['fecha imposible', '10:00', { fecha: '2030-02-30T10:00' }, 400],
            ['fecha pasada', '10:00', { fecha: '2000-01-01T10:00' }, 400],
            ['tipo heredado rechazado', '10:00', { tipo_cita: 'constructor' }, 400],
            ['inicio fuera de cuadricula conservado', '10:10', {}, 201]
        ]) await caso(titulo, () => verificarReserva(body(hora, extra), status));

        await caso('taller sin horario configurado', async () => {
            await verificarReserva(body('10:00', { taller_id: 2 }), 400);
        });
        await caso('dia cerrado', async () => {
            const r = await request('PUT', '/talleres/1/horarios', {
                horarios: semana().filter(h => h.dia_semana !== futura.getDay())
            }, tokens.taller);
            assert.equal(r.status, 200);
            const disponibilidad = await request('GET', `/citas/disponibilidad?taller_id=1&fecha=${dia}&tipo_cita=diagnostico`);
            assert.equal(disponibilidad.status, 200);
            assert.deepEqual(disponibilidad.body.slots, []);
            await verificarReserva(body(), 400);
        });
        for (const hora of ['14:00', '12:30', '15:00']) await caso(`pausa o segundo bloque ${hora}`, async () => {
            await horarios([['09:00:00', '13:00:00'], ['15:00:00', '18:00:00']]);
            await verificarReserva(body(hora), hora === '15:00' ? 201 : 400);
        });
        await caso('no permite cruzar medianoche', async () => {
            await horarios([['22:00:00', '23:59:59']]);
            await verificarReserva(body('23:30'), 400);
        });
        await caso('GET y POST coherentes con segundos', async () => {
            await horarios([['09:00:30', '10:00:30']]);
            const r = await request('GET', `/citas/disponibilidad?taller_id=1&fecha=${dia}&tipo_cita=diagnostico`);
            assert.equal(r.status, 200);
            assert.deepEqual(r.body.slots, [{ inicio: `${dia}T09:00:30`, fin: `${dia}T10:00:30` }]);
            await verificarReserva(body('09:00:29'), 400);
            await verificarReserva(body('09:00:30'), 201);
        });
        for (const [actor, status] of [[null, 401], ['invalido', 401], ['taller', 403], ['mecanico', 403], ['administrador', 403]]) {
            await caso(`autenticacion/rol ${actor}`, () => verificarReserva(body(), status, actor === null ? null : tokens[actor] || actor));
        }
        await caso('solapamiento taller y adyacencia', async () => {
            await verificarReserva(body(), 201);
            await verificarReserva(body('10:30'), 409);
            await verificarReserva(body('11:00'), 201);
        });
        await caso('solapamiento vehiculo en otro taller', async () => {
            await horarios(undefined, 2);
            await verificarReserva(body(), 201);
            await verificarReserva(body('10:30', { taller_id: 2 }), 409);
        });
        for (const estado of ['aceptada', 'cancelada', 'finalizada']) await caso(`estado existente ${estado}`, async () => {
            const r = await verificarReserva(body(), 201);
            await db.query('UPDATE citas SET estado = ? WHERE id = ?', [estado, r.body.id]);
            await verificarReserva(body('10:30'), estado === 'aceptada' ? 409 : 201);
        });
        await caso('revalida horario cambiado despues del GET', async () => {
            const r = await request('GET', `/citas/disponibilidad?taller_id=1&fecha=${dia}&tipo_cita=diagnostico`);
            assert.equal(r.status, 200);
            assert.ok(r.body.slots.some(s => s.inicio === `${dia}T10:00`));
            await horarios([['15:00:00', '18:00:00']]);
            await verificarReserva(body(), 400);
        });
        await caso('reservas simultaneas: una creacion y un conflicto', async () => {
            const respuestas = await Promise.all([request('POST', '/citas', body()), request('POST', '/citas', body())]);
            assert.deepEqual(respuestas.map(r => r.status).sort(), [201, 409]);
            assert.equal(await contar(), 1);
        });
        await caso('lee el horario confirmado tras esperar el bloqueo del taller', async () => {
            const editor = await db.getConnection();
            try {
                await editor.beginTransaction();
                await editor.query('SELECT id FROM talleres WHERE id = 1 FOR UPDATE');
                await editor.query("UPDATE horarios_taller SET hora_inicio = '15:00:00' WHERE taller_id = 1");
                let termino = false;
                const reserva = request('POST', '/citas', body()).then(r => { termino = true; return r; });
                await esperar(150);
                assert.equal(termino, false, 'La reserva debe esperar el bloqueo');
                await editor.commit();
                assert.equal((await reserva).status, 400);
                assert.equal(await contar(), 0);
            } finally {
                await editor.rollback();
                editor.release();
            }
        });
        if (process.argv.includes('--modificaciones')) {
            await require('./citas.modificacion.integration.cjs')({
                db, request, tokens, secretoPruebas, dia, body, horarios
            });
        }
        if (process.argv.includes('--notificaciones')) {
            await require('./notificaciones.integration.cjs')({ db, request, tokens, dia, body, base: url });
        }
        if (process.argv.includes('--foro')) {
            await require('./foro.integration.cjs')({ db, request, tokens });
        }
        console.log(`${comprobaciones} casos HTTP/MySQL aprobados; rechazos sin nuevas filas y reservas persistidas.`);
    } finally {
        if (servidor) {
            servidor.closeAllConnections();
            await new Promise(resolve => servidor.close(resolve));
        }
        if (pool) await pool.promise().end();
        if (directorioEvidencias) {
            const destino = path.resolve(directorioEvidencias);
            assert.equal(path.dirname(destino), path.resolve(os.tmpdir()));
            assert.ok(path.basename(destino).startsWith('fix-go-evidencias-test-'));
            fs.rmSync(destino, { recursive: true, force: true });
            console.log('Directorio exclusivo de evidencias retirado.');
        }
        if (evidenciasAnterior === undefined) delete process.env.EVIDENCIAS_DIR;
        else process.env.EVIDENCIAS_DIR = evidenciasAnterior;
        if (jwtAnterior === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = jwtAnterior;
        // Solo el ID creado por esta ejecucion; --rm retira su almacenamiento temporal.
        if (contenedor && /^[a-f0-9]{64}$/.test(contenedor)) {
            docker(['stop', '--time', '5', contenedor]);
            console.log('Contenedor exclusivo detenido; ningun volumen ni base del proyecto utilizados.');
        }
    }
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
