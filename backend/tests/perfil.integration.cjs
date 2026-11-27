// Prueba aislada: MySQL efimero en tmpfs, sin .env, volumen ni base real.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: esperar } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const express = require('express');
const mysql = require('mysql2');
const mysqlPromise = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const nombreContenedor = `fix-go-perfil-test-${randomBytes(6).toString('hex')}`;
const basePruebas = 'fix_go_perfil_test';
const passwordMysql = randomBytes(32).toString('hex');
const jwtSecret = randomBytes(32).toString('hex');
const MAX_IMAGEN_QA = 5 * 1024 * 1024 + 1;
const modoNavegador = process.argv.includes('--browser');
const docker = (args, options = {}) => execFileSync('docker', args, {
    encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], ...options
}).trim();
let contenedor;
let pool;
let servidor;
let verificaciones = 0;
let directorioPerfiles;
let directorioTalleres;

const comprobar = (condicion, mensaje) => {
    assert.ok(condicion, mensaje);
    verificaciones++;
};

async function main() {
    try {
        contenedor = docker([
            'run', '--detach', '--rm', '--pull=never', '--name', nombreContenedor,
            '--label', 'fix-go.test=perfil', '--tmpfs', '/var/lib/mysql:rw',
            '--publish', '127.0.0.1::3306', '--env', 'MYSQL_ROOT_PASSWORD',
            '--env', 'MYSQL_PASSWORD', '--env', `MYSQL_DATABASE=${basePruebas}`,
            '--env', 'MYSQL_USER=fix_go_test', 'mysql:8.0'
        ], { env: { ...process.env, MYSQL_ROOT_PASSWORD: randomBytes(32).toString('hex'), MYSQL_PASSWORD: passwordMysql } });
        assert.match(contenedor, /^[a-f0-9]{64}$/);
        const [info] = JSON.parse(docker(['inspect', contenedor]));
        assert.ok(info.HostConfig.Tmpfs['/var/lib/mysql']);
        assert.ok(info.Mounts.every((mount) => mount.Type === 'tmpfs'));
        const puerto = Number(info.NetworkSettings.Ports['3306/tcp'][0].HostPort);
        const config = { host: '127.0.0.1', port: puerto, user: 'fix_go_test', password: passwordMysql, database: basePruebas };

        let inicial;
        for (let intento = 0; intento < 90; intento++) {
            try {
                inicial = await mysqlPromise.createConnection({ ...config, multipleStatements: true });
                break;
            } catch (error) {
                if (!['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ETIMEDOUT', 'ER_ACCESS_DENIED_ERROR'].includes(error.code)) throw error;
                await esperar(1000);
            }
        }
        assert.ok(inicial, 'MySQL efimero no inicio');
        const esquema = fs.readFileSync(path.join(__dirname, '../base_de_datos.sql'), 'utf8')
            .replace(/CREATE DATABASE IF NOT EXISTS `taller_mecanico`[\s\S]*?;/, '')
            .replace(/USE `taller_mecanico`;/, '');
        await inicial.query(esquema);
        await inicial.query('ALTER TABLE usuarios DROP COLUMN auth_version');
        const migracionAuth = fs.readFileSync(path.join(__dirname, '../migrations/009_version_sesion_usuario.sql'), 'utf8');
        await inicial.query(migracionAuth);
        await inicial.query(migracionAuth);
        const [[columnaAuth]] = await inicial.query("SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'auth_version'");
        comprobar(columnaAuth.COLUMN_TYPE === 'int unsigned' && columnaAuth.IS_NULLABLE === 'NO' && Number(columnaAuth.COLUMN_DEFAULT) === 0, 'Migración 009 crea columna de versión segura y repetible');
        await inicial.query('ALTER TABLE talleres DROP COLUMN activo');
        const migracionTaller = fs.readFileSync(path.join(__dirname, '../migrations/010_estado_taller.sql'), 'utf8');
        await inicial.query(migracionTaller);
        await inicial.query(migracionTaller);
        const [[columnaTaller]] = await inicial.query("SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='talleres' AND column_name='activo'");
        comprobar(columnaTaller.COLUMN_TYPE === 'tinyint(1)' && columnaTaller.IS_NULLABLE === 'NO' && Number(columnaTaller.COLUMN_DEFAULT) === 1, 'Migración 010 conserva talleres existentes como activos y se puede repetir');
        await inicial.query('ALTER TABLE usuarios DROP COLUMN debe_cambiar_password');
        const migracionPasswordObligatorio = fs.readFileSync(path.join(__dirname, '../migrations/011_cambio_obligatorio_password.sql'), 'utf8');
        await inicial.query(migracionPasswordObligatorio);
        await inicial.query(migracionPasswordObligatorio);
        const [[columnaPasswordObligatorio]] = await inicial.query("SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='usuarios' AND column_name='debe_cambiar_password'");
        comprobar(columnaPasswordObligatorio.COLUMN_TYPE === 'tinyint(1)' && columnaPasswordObligatorio.IS_NULLABLE === 'NO' && Number(columnaPasswordObligatorio.COLUMN_DEFAULT) === 0, 'Migracion 011 crea columna repetible con valor inicial seguro');
        const migracion = fs.readFileSync(path.join(__dirname, '../migrations/006_foto_perfil_usuario.sql'), 'utf8');
        await inicial.query(migracion);
        await inicial.query(migracion);
        const migracionLogo = fs.readFileSync(path.join(__dirname, '../migrations/007_logo_taller.sql'), 'utf8');
        await inicial.query(migracionLogo);
        await inicial.query(migracionLogo);
        await inicial.end();

        pool = mysql.createPool({ ...config, connectionLimit: 4 });
        const moduloDb = require.resolve('../config/db');
        require.cache[moduloDb] = { id: moduloDb, filename: moduloDb, loaded: true, exports: pool };
        process.env.JWT_SECRET = jwtSecret;
        directorioPerfiles = fs.mkdtempSync(path.join(os.tmpdir(), 'fix-go-perfiles-test-'));
        process.env.PERFILES_DIR = directorioPerfiles;
        directorioTalleres = fs.mkdtempSync(path.join(os.tmpdir(), 'fix-go-talleres-test-'));
        process.env.TALLERES_DIR = directorioTalleres;

        const app = express();
        app.use(express.json());
        app.use('/api/auth', require('../routes/authRoutes'));
        app.use('/api/admin', require('../routes/adminRoutes'));
        app.use('/api/talleres', require('../routes/tallerRoutes'));
        app.use('/api/categorias', require('../routes/categoriaRoutes'));
        app.use('/api/citas', require('../routes/citaRoutes'));
        servidor = app.listen(modoNavegador ? 3000 : 0, '127.0.0.1');
        await once(servidor, 'listening');
        const url = `http://127.0.0.1:${servidor.address().port}/api`;
        const db = pool.promise();
        const passwordOriginal = 'PerfilQA!2026';
        const passwordNueva = 'PerfilQA!2026-Nueva';
        const hashOriginal = await bcrypt.hash(passwordOriginal, 10);
        await db.query(
            `INSERT INTO usuarios (id, nombre, correo, password, rol, telefono, activo)
             VALUES (1, 'Cliente QA', 'perfil.qa@example.test', ?, 'cliente', '3300000000', 1),
                    (2, 'Otro QA', 'perfil.otro@example.test', ?, 'cliente', NULL, 1),
                    (3, 'Taller QA', 'taller.qa@example.test', ?, 'taller', '3311111111', 1),
                    (4, 'Taller Ajeno QA', 'taller.ajeno@example.test', ?, 'taller', NULL, 1),
                    (5, 'Taller Sin Registro QA', 'taller.vacio@example.test', ?, 'taller', NULL, 1),
                    (6, 'Mecanico Admin QA', 'mecanico.admin@example.test', ?, 'mecanico', NULL, 1),
                    (7, 'Administrador QA', 'admin.qa@example.test', ?, 'administrador', NULL, 1),
                    (8, 'Cuenta Objetivo QA', 'objetivo.admin@example.test', ?, 'cliente', NULL, 1)`,
            [hashOriginal, await bcrypt.hash('OtroQA!2026', 10), await bcrypt.hash('TallerQA!2026', 10), await bcrypt.hash('TallerAjeno!2026', 10), await bcrypt.hash('TallerVacio!2026', 10), await bcrypt.hash('MecanicoQA!2026', 10), await bcrypt.hash('AdminQA!2026', 10), await bcrypt.hash('ObjetivoQA!2026', 10)]
        );
        await db.query(`INSERT INTO categorias (id,nombre,slug,activo,orden) VALUES
            (10,'Mecanica QA','mecanica_qa',1,1),(11,'Frenos QA','frenos_qa',1,2),(12,'Inactiva QA','inactiva_qa',0,3)`);
        await db.query(`INSERT INTO talleres (id,usuario_id,nombre,categoria,descripcion,direccion,telefono)
            VALUES (20,3,'Taller Propio QA','mecanica_qa','Inicial','Direccion QA','3311111111'),
                   (21,4,'Taller Ajeno QA','mecanica_qa','Ajeno','Otra direccion',NULL)`);
        await db.query('INSERT INTO taller_categoria (taller_id,categoria_id) VALUES (20,10),(21,10)');
        await db.query('INSERT INTO mecanicos_taller (mecanico_id,taller_id) VALUES (6,20)');
        await db.query("INSERT INTO vehiculos (id,cliente_id,marca,modelo,anio,placas) VALUES (30,1,'QA','Admin',2022,'ADM030')");
        await db.query("INSERT INTO citas (id,cliente_id,vehiculo_id,taller_id,mecanico_id,fecha,estado,tipo_cita,duracion_minutos,confirmada_mecanico) VALUES (30,1,30,20,6,'2035-01-15 10:00:00','finalizada','diagnostico',60,0)");
        const [[estadoHistorial]] = await db.query("SELECT id FROM estados_vehiculo WHERE nombre='Recibido' LIMIT 1");
        await db.query('INSERT INTO historial_vehiculo (id,cita_id,vehiculo_id,mecanico_id,estado_id,comentario) VALUES (30,30,30,6,?,?)', [estadoHistorial.id, 'Avance de conservación QA']);
        await db.query("INSERT INTO evidencias (id,historial_id,imagen) VALUES (30,30,'qa-admin-evidencia.jpg')");
        await db.query("INSERT INTO resenas (id,cita_id,cliente_id,taller_id,calificacion,comentario) VALUES (30,30,1,20,5,'Reseña de conservación QA')");
        let token = jwt.sign({ id: 1, rol: 'cliente', av: 0 }, jwtSecret, { expiresIn: '10m' });
        const tokenAjeno = jwt.sign({ id: 2, rol: 'cliente', av: 0 }, jwtSecret, { expiresIn: '10m' });
        let tokenTaller = jwt.sign({ id: 3, rol: 'taller', av: 0 }, jwtSecret, { expiresIn: '10m' });
        const tokenTallerAjeno = jwt.sign({ id: 4, rol: 'taller', av: 0 }, jwtSecret, { expiresIn: '10m' });
        const tokenTallerVacio = jwt.sign({ id: 5, rol: 'taller', av: 0 }, jwtSecret, { expiresIn: '10m' });
        const tokenMecanicoAdmin = jwt.sign({ id: 6, rol: 'mecanico', av: 0 }, jwtSecret, { expiresIn: '10m' });
        const tokenAdmin = jwt.sign({ id: 7, rol: 'administrador', av: 0 }, jwtSecret, { expiresIn: '10m' });
        let tokenObjetivo = jwt.sign({ id: 8, rol: 'cliente', av: 0 }, jwtSecret, { expiresIn: '10m' });

        if (modoNavegador) {
            console.log(JSON.stringify({
                entorno: 'QA aislado para navegador',
                api: url,
                correo: 'perfil.qa@example.test',
                password: passwordOriginal
            }));
            await once(process, 'SIGINT');
            return;
        }

        const request = async (method, ruta, body, authToken = token) => {
            const response = await fetch(`${url}${ruta}`, {
                method,
                headers: { 'Content-Type': 'application/json', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            });
            return { status: response.status, headers: response.headers, body: await response.json() };
        };
        const limitadorLogin = require('../middleware/loginRateLimit');
        let respuesta;
        limitadorLogin._resetForTests();
        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test' }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/auth/login', { password: passwordOriginal }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'correo-invalido', password: passwordOriginal }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: '😀'.repeat(19) }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        const loginInexistente = await request('POST', '/auth/login', { correo: 'ausente@example.test', password: passwordOriginal }, null);
        const loginIncorrecto = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: 'IncorrectaQA!2026' }, null);
        comprobar(loginInexistente.status === 401 && loginIncorrecto.status === 401 && loginInexistente.body.mensaje === loginIncorrecto.body.mensaje, 'Login oculta si el correo existe');
        respuesta = await request('POST', '/auth/register', { nombre: 'QA corto', correo: 'corto@example.test', password: 'corta', rol: 'cliente' }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/auth/register', { nombre: 'QA bytes', correo: 'bytes@example.test', password: '😀'.repeat(19), rol: 'cliente' }, null);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/auth/register', { nombre: 'QA válido', correo: 'valido@example.test', password: 'ValidaQA!2026', rol: 'cliente' }, null);
        assert.equal(respuesta.status, 201); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'valido@example.test', password: 'ValidaQA!2026' }, null);
        comprobar(respuesta.status === 200, 'Registro y login válidos cumplen política');
        limitadorLogin._resetForTests();
        for (let intento = 0; intento < 20; intento++) {
            respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: 'IncorrectaQA!2026' }, null);
            assert.equal(respuesta.status, 401);
        }
        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: 'IncorrectaQA!2026' }, null);
        comprobar(respuesta.status === 429 && Number(respuesta.headers.get('retry-after')) > 0, 'Limitador bloquea temporalmente tras 20 intentos');
        limitadorLogin._resetForTests();
        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: passwordOriginal }, null);
        comprobar(respuesta.status === 200, 'Login válido recupera acceso tras ventana de pruebas reiniciada');
        const subirFoto = async (bytes, type, nombre = 'foto.bin', authToken = token, campos = {}) => {
            const form = new FormData();
            form.append('foto', new Blob([bytes], { type }), nombre);
            for (const [clave, valor] of Object.entries(campos)) form.append(clave, String(valor));
            const response = await fetch(`${url}/auth/perfil/foto`, {
                method: 'PUT', headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}, body: form
            });
            return { status: response.status, body: await response.json() };
        };
        const descargarFoto = async (authToken = token) => fetch(`${url}/auth/perfil/foto`, {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
        });

        respuesta = await request('GET', '/auth/perfil');
        assert.equal(respuesta.status, 200);
        comprobar(respuesta.body.usuario.nombre === 'Cliente QA', 'Consulta nombre');
        comprobar(!('password' in respuesta.body.usuario), 'Perfil sin password');
        comprobar(!('activo' in respuesta.body.usuario), 'Perfil sin activo');
        comprobar(respuesta.body.usuario.foto_perfil === null, 'Perfil inicial sin foto');

        respuesta = await request('GET', '/auth/perfil', undefined, null);
        assert.equal(respuesta.status, 401); verificaciones++;

        respuesta = await request('PUT', '/auth/perfil', {
            id: 2, nombre: 'Cliente QA Editado', telefono: '3312345678', correo: 'ataque@example.test', rol: 'administrador', activo: 0
        });
        assert.equal(respuesta.status, 200);
        comprobar(respuesta.body.usuario.nombre === 'Cliente QA Editado', 'Actualiza nombre');
        comprobar(respuesta.body.usuario.telefono === '3312345678', 'Actualiza telefono');
        comprobar(!('password' in respuesta.body.usuario), 'Update sin hash');
        const [[propio]] = await db.query('SELECT * FROM usuarios WHERE id = 1');
        comprobar(propio.correo === 'perfil.qa@example.test', 'Correo protegido');
        comprobar(propio.rol === 'cliente', 'Rol protegido');
        comprobar(propio.activo === 1, 'Activo protegido');
        const [[ajenoAntes]] = await db.query('SELECT * FROM usuarios WHERE id = 2');
        comprobar(ajenoAntes.nombre === 'Otro QA', 'ID ajeno no modificado');

        respuesta = await request('PUT', '/auth/perfil', { nombre: '   ', telefono: '' });
        assert.equal(respuesta.status, 400); verificaciones++;

        respuesta = await request('PUT', '/auth/perfil', { id: 1, nombre: 'Otro QA Editado', telefono: '3399999999' }, tokenAjeno);
        assert.equal(respuesta.status, 200);
        const [[propioTrasAjeno]] = await db.query('SELECT nombre, telefono FROM usuarios WHERE id = 1');
        comprobar(propioTrasAjeno.nombre === 'Cliente QA Editado' && propioTrasAjeno.telefono === '3312345678', 'Token ajeno solo modifica su cuenta');

        const fixtures = path.join(__dirname, 'fixtures/evidencias');
        const jpg = fs.readFileSync(path.join(fixtures, 'muestra.jpg'));
        const png = fs.readFileSync(path.join(fixtures, 'muestra.png'));
        const webp = fs.readFileSync(path.join(fixtures, 'muestra.webp'));

        let subida = await subirFoto(jpg, 'image/jpeg', '../../hostil.html', token, { usuario_id: 2 });
        assert.equal(subida.status, 200); verificaciones++;
        comprobar(subida.body.foto_perfil === '/auth/perfil/foto' && !JSON.stringify(subida.body).includes(directorioPerfiles), 'Respuesta sin ruta fisica');
        let [[fotoDb]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        const fotoJpg = fotoDb.foto_perfil;
        comprobar(/^[a-f0-9-]+\.jpg$/.test(fotoJpg) && fs.existsSync(path.join(directorioPerfiles, fotoJpg)), 'JPEG guardado con nombre servidor');
        const [[otroSinCambios]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 2');
        comprobar(otroSinCambios.foto_perfil === null, 'usuario_id enviado no modifica otra cuenta');
        let descarga = await descargarFoto();
        comprobar(descarga.status === 200 && descarga.headers.get('content-type') === 'image/jpeg' && Buffer.from(await descarga.arrayBuffer()).equals(jpg), 'JPEG privado descargable');
        descarga = await descargarFoto(null);
        assert.equal(descarga.status, 401); verificaciones++;

        subida = await subirFoto(png, 'image/png', 'muestra.png');
        assert.equal(subida.status, 200); verificaciones++;
        [[fotoDb]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        const fotoPng = fotoDb.foto_perfil;
        comprobar(fotoPng.endsWith('.png') && !fs.existsSync(path.join(directorioPerfiles, fotoJpg)), 'PNG reemplaza y retira JPEG anterior');

        subida = await subirFoto(webp, 'image/webp', 'muestra.webp');
        assert.equal(subida.status, 200); verificaciones++;
        [[fotoDb]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        comprobar(fotoDb.foto_perfil.endsWith('.webp') && !fs.existsSync(path.join(directorioPerfiles, fotoPng)), 'WebP reemplaza y retira PNG anterior');

        for (const [bytes, type, status] of [
            [Buffer.from('<html>falso</html>'), 'image/jpeg', 400],
            [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml', 400],
            [Buffer.alloc(5 * 1024 * 1024 + 1), 'image/jpeg', 413]
        ]) {
            subida = await subirFoto(bytes, type, 'invalida');
            assert.equal(subida.status, status); verificaciones++;
        }
        subida = await subirFoto(jpg, 'image/jpeg', 'sin-token.jpg', null);
        assert.equal(subida.status, 401); verificaciones++;

        subida = await subirFoto(jpg, 'image/jpeg', 'segundo.jpg', tokenAjeno);
        assert.equal(subida.status, 200); verificaciones++;
        const [[fotoSegundo]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 2');
        comprobar(fs.existsSync(path.join(directorioPerfiles, fotoSegundo.foto_perfil)), 'Segundo usuario conserva su archivo');

        const [[fotoAntesFallo]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        const archivosAntesFallo = fs.readdirSync(directorioPerfiles).sort();
        const promiseOriginal = pool.promise.bind(pool);
        pool.promise = () => {
            const conexion = promiseOriginal();
            const queryOriginal = conexion.query.bind(conexion);
            conexion.query = (sql, valores) => /^UPDATE usuarios SET foto_perfil = \?/i.test(sql)
                ? Promise.reject(new Error('QA fallo DB'))
                : queryOriginal(sql, valores);
            return conexion;
        };
        subida = await subirFoto(jpg, 'image/jpeg', 'fallo-db.jpg');
        assert.equal(subida.status, 500); verificaciones++;
        pool.promise = promiseOriginal;
        const [[fotoTrasFallo]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        comprobar(fotoTrasFallo.foto_perfil === fotoAntesFallo.foto_perfil && JSON.stringify(fs.readdirSync(directorioPerfiles).sort()) === JSON.stringify(archivosAntesFallo), 'Fallo DB limpia archivo nuevo');

        respuesta = await request('GET', '/auth/perfil');
        comprobar(respuesta.body.usuario.foto_perfil === '/auth/perfil/foto' && !JSON.stringify(respuesta.body).includes(directorioPerfiles), 'GET perfil refleja foto sin ruta fisica');
        const fotoFinalUsuario1 = fotoTrasFallo.foto_perfil;
        respuesta = await request('DELETE', '/auth/perfil/foto');
        assert.equal(respuesta.status, 200); verificaciones++;
        const [[sinFoto]] = await db.query('SELECT foto_perfil FROM usuarios WHERE id = 1');
        comprobar(sinFoto.foto_perfil === null && !fs.existsSync(path.join(directorioPerfiles, fotoFinalUsuario1)), 'DELETE limpia DB y archivo');
        descarga = await descargarFoto();
        assert.equal(descarga.status, 404); verificaciones++;
        descarga = await descargarFoto(tokenAjeno);
        comprobar(descarga.status === 200 && Buffer.from(await descarga.arrayBuffer()).equals(jpg), 'Foto del segundo usuario permanece disponible');
        respuesta = await request('DELETE', '/auth/perfil/foto');
        assert.equal(respuesta.status, 200); verificaciones++;

        const [[hashAntes]] = await db.query('SELECT password FROM usuarios WHERE id = 1');
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordOriginal, password_nueva: 'corta' });
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordOriginal, password_nueva: '😀'.repeat(19) });
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('PATCH', '/auth/password', { password_actual: 'incorrecta', password_nueva: passwordNueva });
        assert.equal(respuesta.status, 400);
        const [[hashTrasError]] = await db.query('SELECT password FROM usuarios WHERE id = 1');
        comprobar(hashTrasError.password === hashAntes.password, 'Password incorrecta no modifica hash');

        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordOriginal, password_nueva: passwordOriginal });
        assert.equal(respuesta.status, 400); verificaciones++;

        const tokenAnteriorPassword = token;
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordOriginal, password_nueva: passwordNueva });
        assert.equal(respuesta.status, 200); verificaciones++;
        comprobar(typeof respuesta.body.token === 'string' && respuesta.body.rol === 'cliente', 'Cambio de contraseña entrega token renovado');
        const tokenRevocado = await request('GET', '/auth/perfil', undefined, tokenAnteriorPassword);
        assert.equal(tokenRevocado.status, 401); verificaciones++;
        token = respuesta.body.token;
        respuesta = await request('GET', '/auth/perfil');
        assert.equal(respuesta.status, 200); verificaciones++;
        comprobar(!('password' in respuesta.body), 'Cambio no devuelve hash');
        const [[hashNuevo]] = await db.query('SELECT password FROM usuarios WHERE id = 1');
        comprobar(hashNuevo.password !== passwordNueva && await bcrypt.compare(passwordNueva, hashNuevo.password), 'Nueva password almacenada con hash');

        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: passwordOriginal }, null);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'perfil.qa@example.test', password: passwordNueva }, null);
        assert.equal(respuesta.status, 200);
        comprobar(typeof respuesta.body.token === 'string' && !('password' in respuesta.body), 'Login nuevo correcto sin hash');

        respuesta = await request('GET', '/auth/perfil', undefined, tokenTaller);
        comprobar(respuesta.status === 200 && respuesta.body.usuario.rol === 'taller', 'Taller consulta cuenta');
        respuesta = await request('PUT', '/auth/perfil', { nombre: 'Cuenta Taller Editada', telefono: '3333333333', rol: 'administrador' }, tokenTaller);
        comprobar(respuesta.status === 200 && respuesta.body.usuario.nombre === 'Cuenta Taller Editada' && respuesta.body.usuario.rol === 'taller', 'Taller actualiza nombre y telefono sin rol');
        const tokenTallerAnterior = tokenTaller;
        respuesta = await request('PATCH', '/auth/password', { password_actual: 'TallerQA!2026', password_nueva: 'TallerQA!2026-Nueva' }, tokenTaller);
        assert.equal(respuesta.status, 200); verificaciones++;
        const tokenTallerRevocado = await request('GET', '/auth/perfil', undefined, tokenTallerAnterior);
        assert.equal(tokenTallerRevocado.status, 401); verificaciones++;
        tokenTaller = respuesta.body.token;
        respuesta = await request('POST', '/auth/login', { correo: 'taller.qa@example.test', password: 'TallerQA!2026' }, null); assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'taller.qa@example.test', password: 'TallerQA!2026-Nueva' }, null); assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/talleres/mios', undefined, tokenTaller);
        comprobar(respuesta.status === 200 && respuesta.body.length === 1 && respuesta.body[0].descripcion === 'Inicial', 'Taller consulta datos propios completos');
        respuesta = await request('PUT', '/talleres/20', { nombre: 'Taller Editado QA', descripcion: 'Editado', direccion: 'Nueva direccion', telefono: '3322222222', categoria_ids: [10, 11], usuario_id: 4, imagen: 'ataque.jpg' }, tokenTaller);
        assert.equal(respuesta.status, 200); verificaciones++;
        const [[tallerEditado]] = await db.query('SELECT * FROM talleres WHERE id=20');
        comprobar(tallerEditado.nombre === 'Taller Editado QA' && tallerEditado.usuario_id === 3 && tallerEditado.imagen === null, 'PUT conserva ownership e imagen separada');
        const [categoriasEditadas] = await db.query('SELECT categoria_id FROM taller_categoria WHERE taller_id=20 ORDER BY categoria_id');
        comprobar(categoriasEditadas.map((c) => c.categoria_id).join(',') === '10,11', 'PUT actualiza categorias');
        respuesta = await request('PUT', '/talleres/20', { nombre: 'Ataque', categoria_ids: [10] }, tokenTallerAjeno);
        assert.equal(respuesta.status, 404); verificaciones++;
        respuesta = await request('PUT', '/talleres/20', { nombre: 'Ataque', categoria_ids: [10] }, token);
        assert.equal(respuesta.status, 403); verificaciones++;
        respuesta = await request('PUT', '/talleres/20', { nombre: 'Invalida', categoria_ids: [12] }, tokenTaller);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('GET', '/talleres/mios', undefined, tokenTallerAjeno);
        comprobar(respuesta.status === 200 && respuesta.body[0].nombre === 'Taller Ajeno QA', 'Segundo taller conserva datos');
        respuesta = await request('GET', '/talleres/mios', undefined, tokenTallerVacio);
        comprobar(respuesta.status === 200 && respuesta.body.length === 0, 'Usuario taller sin registro recibe lista vacia');
        await db.query('UPDATE usuarios SET rol = ? WHERE id = ?', ['taller', 2]);
        respuesta = await request('GET', '/auth/perfil', undefined, tokenAjeno);
        assert.equal(respuesta.status, 401); verificaciones++;
        await db.query('UPDATE usuarios SET activo = 0 WHERE id = 5');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenTallerVacio);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'taller.vacio@example.test', password: 'TallerVacio!2026' }, null);
        assert.equal(respuesta.status, 401); verificaciones++;
        await db.query('UPDATE usuarios SET activo = 1 WHERE id = 5');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenTallerVacio);
        assert.equal(respuesta.status, 401); verificaciones++;
        await db.query("UPDATE talleres SET imagen='https://example.test/portada-legada.jpg' WHERE id=21");
        respuesta = await request('GET', '/talleres', undefined, null);
        const tallerLegado = respuesta.body.find((item) => item.id === 21);
        comprobar(tallerLegado.imagen === 'https://example.test/portada-legada.jpg' && tallerLegado.logo === null, 'Portada URL legada se conserva sin convertirse en logo');

        const subirImagenTaller = async (bytes, type, authToken = tokenTaller, id = 20, recurso = 'imagen') => {
            const form = new FormData(); form.append('imagen', new Blob([bytes], { type }), '../../hostil.html'); form.append('taller_id', '21');
            const response = await fetch(`${url}/talleres/${id}/${recurso}`, { method: 'PUT', headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}, body: form });
            return { status: response.status, body: await response.json() };
        };
        let imagenSubida = await subirImagenTaller(jpg, 'image/jpeg');
        assert.equal(imagenSubida.status, 200); verificaciones++;
        let [[imagenDb]] = await db.query('SELECT imagen FROM talleres WHERE id=20'); const imagenJpg = imagenDb.imagen;
        comprobar(/^[a-f0-9-]+\.jpg$/.test(imagenJpg) && fs.existsSync(path.join(directorioTalleres, imagenJpg)), 'JPEG taller guardado con UUID');
        let imagenDescarga = await fetch(`${url}/talleres/20/imagen`);
        comprobar(imagenDescarga.status === 200 && imagenDescarga.headers.get('content-type') === 'image/jpeg', 'Imagen taller publica controlada');
        imagenSubida = await subirImagenTaller(png, 'image/png'); assert.equal(imagenSubida.status, 200); verificaciones++;
        [[imagenDb]] = await db.query('SELECT imagen FROM talleres WHERE id=20'); const imagenPng = imagenDb.imagen;
        comprobar(imagenPng.endsWith('.png') && !fs.existsSync(path.join(directorioTalleres, imagenJpg)), 'PNG reemplaza JPEG anterior');
        imagenSubida = await subirImagenTaller(webp, 'image/webp'); assert.equal(imagenSubida.status, 200); verificaciones++;
        [[imagenDb]] = await db.query('SELECT imagen FROM talleres WHERE id=20'); comprobar(imagenDb.imagen.endsWith('.webp') && !fs.existsSync(path.join(directorioTalleres, imagenPng)), 'WebP reemplaza PNG anterior');
        imagenSubida = await subirImagenTaller(jpg, 'image/jpeg', tokenTallerAjeno, 21); assert.equal(imagenSubida.status, 200); verificaciones++;
        const [[imagenAjenaAntes]] = await db.query('SELECT imagen FROM talleres WHERE id=21');
        for (const [bytes, type, status] of [[Buffer.from('<svg/>'),'image/svg+xml',400],[Buffer.from('<html/>'),'image/jpeg',400],[Buffer.alloc(MAX_IMAGEN_QA), 'image/jpeg', 413]]) {
            imagenSubida = await subirImagenTaller(bytes, type); assert.equal(imagenSubida.status, status); verificaciones++;
        }
        imagenSubida = await subirImagenTaller(jpg, 'image/jpeg', tokenTallerAjeno); assert.equal(imagenSubida.status, 404); verificaciones++;
        imagenSubida = await subirImagenTaller(jpg, 'image/jpeg', token); assert.equal(imagenSubida.status, 403); verificaciones++;
        imagenSubida = await subirImagenTaller(jpg, 'image/jpeg', null); assert.equal(imagenSubida.status, 401); verificaciones++;
        const [[imagenAjenaDespues]] = await db.query('SELECT imagen FROM talleres WHERE id=21'); comprobar(imagenAjenaDespues.imagen === imagenAjenaAntes.imagen, 'Segundo taller conserva su propia imagen');
        const imagenAntesFallo = imagenDb.imagen, archivosTallerAntes = fs.readdirSync(directorioTalleres).sort();
        const promiseTallerOriginal = pool.promise.bind(pool);
        pool.promise = () => { const conexion = promiseTallerOriginal(); const queryOriginal = conexion.query.bind(conexion); conexion.query = (sql, valores) => /^UPDATE talleres SET imagen = \?/i.test(sql) ? Promise.reject(new Error('QA fallo DB taller')) : queryOriginal(sql, valores); return conexion; };
        imagenSubida = await subirImagenTaller(png, 'image/png'); assert.equal(imagenSubida.status, 500); verificaciones++;
        pool.promise = promiseTallerOriginal;
        const [[imagenTrasFallo]] = await db.query('SELECT imagen FROM talleres WHERE id=20'); comprobar(imagenTrasFallo.imagen === imagenAntesFallo && JSON.stringify(fs.readdirSync(directorioTalleres).sort()) === JSON.stringify(archivosTallerAntes), 'Fallo DB limpia imagen nueva del taller');
        let logoSubido = await subirImagenTaller(jpg, 'image/jpeg', tokenTaller, 20, 'logo');
        assert.equal(logoSubido.status, 200); verificaciones++;
        let [[logoDb]] = await db.query('SELECT logo, imagen FROM talleres WHERE id=20'); const logoJpg = logoDb.logo;
        comprobar(logoJpg.endsWith('.jpg') && logoDb.imagen === imagenAntesFallo, 'Logo y portada se guardan por separado');
        let logoDescarga = await fetch(`${url}/talleres/20/logo`);
        comprobar(logoDescarga.status === 200 && logoDescarga.headers.get('content-type') === 'image/jpeg', 'GET logo publico');
        logoSubido = await subirImagenTaller(png, 'image/png', tokenTaller, 20, 'logo'); assert.equal(logoSubido.status, 200); verificaciones++;
        [[logoDb]] = await db.query('SELECT logo FROM talleres WHERE id=20'); comprobar(logoDb.logo.endsWith('.png') && !fs.existsSync(path.join(directorioTalleres, logoJpg)), 'Reemplazo de logo retira anterior');
        logoSubido = await subirImagenTaller(jpg, 'image/jpeg', tokenTallerAjeno, 20, 'logo'); assert.equal(logoSubido.status, 404); verificaciones++;
        logoSubido = await subirImagenTaller(jpg, 'image/jpeg', token, 20, 'logo'); assert.equal(logoSubido.status, 403); verificaciones++;
        respuesta = await request('DELETE', '/talleres/20/logo', undefined, tokenTaller); assert.equal(respuesta.status, 200); verificaciones++;
        [[logoDb]] = await db.query('SELECT logo, imagen FROM talleres WHERE id=20'); comprobar(logoDb.logo === null && logoDb.imagen === imagenAntesFallo, 'Eliminar logo conserva portada');
        logoDescarga = await fetch(`${url}/talleres/20/logo`); assert.equal(logoDescarga.status, 404); verificaciones++;
        respuesta = await request('DELETE', '/talleres/20/imagen', undefined, tokenTaller);
        assert.equal(respuesta.status, 200); verificaciones++;
        const [[sinImagenTaller]] = await db.query('SELECT imagen FROM talleres WHERE id=20'); comprobar(sinImagenTaller.imagen === null, 'DELETE imagen deja NULL');
        imagenDescarga = await fetch(`${url}/talleres/20/imagen`); assert.equal(imagenDescarga.status, 404); verificaciones++;
        respuesta = await request('DELETE', '/talleres/20/imagen', undefined, tokenTaller); assert.equal(respuesta.status, 200); verificaciones++;

        respuesta = await request('GET', '/admin/usuarios', undefined, null); assert.equal(respuesta.status, 401); verificaciones++;
        for (const tokenNoAdmin of [token, tokenTallerAjeno, tokenMecanicoAdmin]) {
            respuesta = await request('GET', '/admin/usuarios', undefined, tokenNoAdmin);
            assert.equal(respuesta.status, 403); verificaciones++;
            respuesta = await request('POST', '/admin/usuarios', { nombre: 'No permitido', correo: 'no-permitido@example.test', password: 'NoPermitido!2026', rol: 'cliente' }, tokenNoAdmin);
            assert.equal(respuesta.status, 403); verificaciones++;
            respuesta = await request('POST', '/admin/usuarios/8/restablecer-password', undefined, tokenNoAdmin);
            assert.equal(respuesta.status, 403); verificaciones++;
        }
        respuesta = await request('GET', '/admin/usuarios', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.every((u) => !('password' in u) && !('auth_version' in u)), 'Solo admin lista cuentas sin hashes ni versiones');
        respuesta = await request('POST', '/auth/register', { nombre: 'Admin no permitido', correo: 'admin-publico@example.test', password: 'AdminNoPermitido!2026', rol: 'administrador' }, null);
        assert.equal(respuesta.status, 403); verificaciones++;
        const altaCliente = { nombre: 'Nuevo Cliente', correo: 'nuevo.cliente@example.test', telefono: '3312345678', password: 'NuevoCliente!2026', rol: 'cliente' };
        respuesta = await request('POST', '/admin/usuarios', altaCliente, tokenAdmin);
        comprobar(respuesta.status === 201 && respuesta.body.usuario.rol === 'cliente' && !JSON.stringify(respuesta.body).includes(altaCliente.password), 'Admin crea cliente sin incluir contrasena en respuesta');
        const altaTaller = { nombre: 'Nueva Propietaria', correo: 'nueva.propietaria@example.test', password: 'NuevaTaller!2026', rol: 'taller', taller: { nombre: 'Taller Nuevo QA', descripcion: 'Alta QA', direccion: 'Direccion QA', telefono: '3312345000', categoria_ids: [10] } };
        respuesta = await request('POST', '/admin/usuarios', altaTaller, tokenAdmin);
        comprobar(respuesta.status === 201 && Number.isInteger(respuesta.body.taller_id), 'Admin crea propietario y taller relacionado');
        const altaMecanico = { nombre: 'Nuevo Mecanico', correo: 'nuevo.mecanico@example.test', password: 'NuevoMecanico!2026', rol: 'mecanico', taller_id: 20 };
        respuesta = await request('POST', '/admin/usuarios', altaMecanico, tokenAdmin);
        comprobar(respuesta.status === 201 && respuesta.body.taller_id === 20, 'Admin crea mecanico afiliado al taller seleccionado');
        respuesta = await request('POST', '/admin/usuarios', altaCliente, tokenAdmin);
        assert.equal(respuesta.status, 409); verificaciones++;
        respuesta = await request('POST', '/admin/usuarios', { ...altaCliente, correo: 'clave-corta@example.test', password: 'corta' }, tokenAdmin);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/admin/usuarios', { ...altaCliente, correo: 'rol-admin@example.test', rol: 'administrador' }, tokenAdmin);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('POST', '/admin/usuarios', { ...altaTaller, correo: 'categoria-invalida@example.test', taller: { ...altaTaller.taller, categoria_ids: [99999] } }, tokenAdmin);
        assert.equal(respuesta.status, 400); verificaciones++;
        const [[relacionesAltas]] = await db.query(`SELECT
            (SELECT COUNT(*) FROM talleres WHERE usuario_id=(SELECT id FROM usuarios WHERE correo='nueva.propietaria@example.test')) AS talleres,
            (SELECT COUNT(*) FROM taller_categoria WHERE taller_id=(SELECT id FROM talleres WHERE usuario_id=(SELECT id FROM usuarios WHERE correo='nueva.propietaria@example.test'))) AS categorias,
            (SELECT activo FROM usuarios WHERE correo='nueva.propietaria@example.test') AS propietario_activo,
            (SELECT activo FROM talleres WHERE usuario_id=(SELECT id FROM usuarios WHERE correo='nueva.propietaria@example.test')) AS taller_activo,
            (SELECT COUNT(*) FROM mecanicos_taller WHERE mecanico_id=(SELECT id FROM usuarios WHERE correo='nuevo.mecanico@example.test') AND taller_id=20) AS afiliaciones,
            (SELECT activo FROM usuarios WHERE correo='nuevo.mecanico@example.test') AS mecanico_activo,
            (SELECT debe_cambiar_password FROM usuarios WHERE correo='nuevo.cliente@example.test') AS cambio_obligatorio`);
        comprobar(Number(relacionesAltas.talleres) === 1 && Number(relacionesAltas.categorias) === 1
            && Boolean(relacionesAltas.propietario_activo) && Boolean(relacionesAltas.taller_activo)
            && Number(relacionesAltas.afiliaciones) === 1 && Boolean(relacionesAltas.mecanico_activo)
            && Number(relacionesAltas.cambio_obligatorio) === 0, 'Altas conservan relaciones y estados iniciales correctos');
        respuesta = await request('POST', '/admin/usuarios', { ...altaCliente, correo: 'password-larga@example.test', password: '😀'.repeat(19) }, tokenAdmin);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('GET', '/admin/usuarios?rol=cliente&estado=activo&q=Cuenta%20Objetivo', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.length === 1 && respuesta.body[0].id === 8, 'Filtros de usuarios por rol, estado y texto');
        respuesta = await request('GET', '/admin/usuarios/6', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.usuario.rol === 'mecanico' && respuesta.body.afiliaciones[0].id === 20, 'Detalle de mecanico incluye afiliacion');
        respuesta = await request('GET', '/admin/mecanicos?q=Mecanico%20Admin&estado=activo', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.length === 1 && respuesta.body[0].talleres[0].id === 20, 'Directorio de mecanicos relaciona su taller');
        respuesta = await request('GET', '/admin/talleres?q=Editado&categoria_id=10&estado=activo', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.length === 1 && respuesta.body[0].propietario_activo && respuesta.body[0].mecanicos[0]?.id === 6, `Filtros y relaciones de talleres: ${JSON.stringify(respuesta.body)}`);
        respuesta = await request('GET', '/admin/talleres/20', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.categorias.length === 2 && respuesta.body.mecanicos.length === 2 && respuesta.body.mecanicos.some((mecanico) => mecanico.id === 6), 'Detalle administrativo de taller incluye afiliaciones preexistentes y nuevas');

        respuesta = await request('PUT', '/admin/usuarios/7', { nombre: 'Admin QA', correo: 'admin.qa@example.test', telefono: '', rol: 'cliente' }, tokenAdmin);
        assert.equal(respuesta.status, 409); verificaciones++;
        respuesta = await request('PATCH', '/admin/usuarios/7/estado', { activo: false }, tokenAdmin);
        assert.equal(respuesta.status, 409); verificaciones++;
        respuesta = await request('PUT', '/admin/usuarios/8', { nombre: 'Cuenta Objetivo Editada', correo: 'objetivo.admin@example.test', telefono: '3333333333', rol: 'mecanico' }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/auth/perfil', undefined, tokenObjetivo);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('PUT', '/admin/usuarios/8', { nombre: 'Cuenta Objetivo Editada', correo: 'objetivo.admin@example.test', telefono: '3333333333', rol: 'administrador' }, tokenAdmin);
        assert.equal(respuesta.status, 400); verificaciones++;
        const [[sinElevacion]] = await db.query('SELECT rol, auth_version FROM usuarios WHERE id=8');
        comprobar(sinElevacion.rol === 'mecanico' && Number(sinElevacion.auth_version) === 1, 'No se asigna rol administrador y el cambio de rol incrementa version');
        respuesta = await request('PUT', '/admin/usuarios/8', { nombre: 'Cuenta Objetivo Editada', correo: 'objetivo.admin@example.test', telefono: '3333333333', rol: 'cliente' }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'objetivo.admin@example.test', password: 'ObjetivoQA!2026' }, null);
        assert.equal(respuesta.status, 200); tokenObjetivo = respuesta.body.token; verificaciones++;
        const tokenCuentaAntesEstado = tokenObjetivo;
        respuesta = await request('PATCH', '/admin/usuarios/8/estado', { activo: false }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/admin/usuarios?estado=inactivo&q=Cuenta%20Objetivo', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.some((u) => u.id === 8 && !u.activo), 'Filtro de cuentas inactivas');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenCuentaAntesEstado);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('PATCH', '/admin/usuarios/8/estado', { activo: true }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/auth/perfil', undefined, tokenCuentaAntesEstado);
        assert.equal(respuesta.status, 401); verificaciones++;

        respuesta = await request('PUT', '/admin/talleres/20', { nombre: 'Taller QA Editado Admin', descripcion: 'Actualizado', direccion: 'Dirección admin', telefono: '3311111111', categoria_ids: [10, 11] }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/admin/talleres/20', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.nombre === 'Taller QA Editado Admin' && respuesta.body.categorias.length === 2, 'Edicion de taller conserva sus relaciones y categorias');
        respuesta = await request('POST', '/auth/login', { correo: 'objetivo.admin@example.test', password: 'ObjetivoQA!2026' }, null);
        assert.equal(respuesta.status, 200); tokenObjetivo = respuesta.body.token; verificaciones++;
        const tokenAntesRestablecer = tokenObjetivo;
        const [[adminAntesRestablecer]] = await db.query('SELECT password, auth_version, debe_cambiar_password FROM usuarios WHERE id=7');
        respuesta = await request('POST', '/admin/usuarios/7/restablecer-password', undefined, tokenAdmin);
        assert.equal(respuesta.status, 409); verificaciones++;
        const [[adminDespuesRestablecer]] = await db.query('SELECT password, auth_version, debe_cambiar_password FROM usuarios WHERE id=7');
        comprobar(adminAntesRestablecer.password === adminDespuesRestablecer.password && Number(adminAntesRestablecer.auth_version) === Number(adminDespuesRestablecer.auth_version), 'No se puede restablecer clave de administrador');
        respuesta = await request('POST', '/admin/usuarios/8/restablecer-password', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && typeof respuesta.body.contrasena_temporal === 'string' && respuesta.body.contrasena_temporal.length === 32, 'Restablecimiento genera clave temporal aleatoria');
        const passwordTemporal = respuesta.body.contrasena_temporal;
        const [[cuentaRestablecida]] = await db.query('SELECT password, auth_version, debe_cambiar_password FROM usuarios WHERE id=8');
        comprobar(cuentaRestablecida.password !== passwordTemporal && await bcrypt.compare(passwordTemporal, cuentaRestablecida.password)
            && Number(cuentaRestablecida.auth_version) === 5 && Boolean(cuentaRestablecida.debe_cambiar_password), 'Restablecimiento guarda hash, fuerza cambio e invalida sesiones');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenAntesRestablecer);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('GET', '/admin/usuarios/8', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && !JSON.stringify(respuesta.body).includes(passwordTemporal) && !('password' in respuesta.body.usuario), 'Clave temporal no queda disponible en consultas posteriores');
        respuesta = await request('POST', '/auth/login', { correo: 'objetivo.admin@example.test', password: passwordTemporal }, null);
        comprobar(respuesta.status === 200 && respuesta.body.debe_cambiar_password === true, 'Login admite clave temporal e informa cambio requerido');
        const tokenForzado = respuesta.body.token;
        comprobar(jwt.verify(tokenForzado, jwtSecret).debe_cambiar_password === true, 'Token de clave temporal queda firmado para cambio obligatorio');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenForzado);
        comprobar(respuesta.status === 403 && respuesta.body.codigo === 'PASSWORD_CHANGE_REQUIRED', 'Backend bloquea APIs privadas hasta cambiar clave');
        respuesta = await request('GET', '/admin/usuarios', undefined, tokenForzado);
        comprobar(respuesta.status === 403 && respuesta.body.codigo === 'PASSWORD_CHANGE_REQUIRED', 'Sesion temporal no permite otras funciones');
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordTemporal, password_nueva: 'corta' }, tokenForzado);
        assert.equal(respuesta.status, 400); verificaciones++;
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordTemporal, password_nueva: passwordTemporal }, tokenForzado);
        assert.equal(respuesta.status, 400); verificaciones++;
        const passwordRestablecida = 'CuentaRestablecida!2026';
        respuesta = await request('PATCH', '/auth/password', { password_actual: passwordTemporal, password_nueva: passwordRestablecida }, tokenForzado);
        comprobar(respuesta.status === 200 && jwt.verify(respuesta.body.token, jwtSecret).debe_cambiar_password === false, 'Cambio obligatorio devuelve sesion normal');
        tokenObjetivo = respuesta.body.token;
        const [[cuentaTrasCambio]] = await db.query('SELECT password, auth_version, debe_cambiar_password FROM usuarios WHERE id=8');
        comprobar(!Boolean(cuentaTrasCambio.debe_cambiar_password) && Number(cuentaTrasCambio.auth_version) === Number(cuentaRestablecida.auth_version) + 1
            && await bcrypt.compare(passwordRestablecida, cuentaTrasCambio.password), 'Cambio actualiza hash, desactiva requisito e invalida token temporal');
        respuesta = await request('GET', '/auth/perfil', undefined, tokenObjetivo);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/auth/perfil', undefined, tokenForzado);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'objetivo.admin@example.test', password: passwordTemporal }, null);
        assert.equal(respuesta.status, 401); verificaciones++;
        respuesta = await request('POST', '/auth/login', { correo: 'objetivo.admin@example.test', password: passwordRestablecida }, null);
        comprobar(respuesta.status === 200 && respuesta.body.debe_cambiar_password === false, 'Usuario vuelve a iniciar sesion con su nueva clave');
        const [[cuentaPropietaria]] = await db.query('SELECT activo FROM usuarios WHERE id=3');
        const [[conteosAntesDesactivar]] = await db.query(`SELECT
            (SELECT COUNT(*) FROM mecanicos_taller WHERE taller_id=20) mecanicos,
            (SELECT COUNT(*) FROM taller_categoria WHERE taller_id=20) categorias,
            (SELECT COUNT(*) FROM citas WHERE taller_id=20) citas,
            (SELECT COUNT(*) FROM resenas WHERE taller_id=20) resenas,
            (SELECT COUNT(*) FROM historial_vehiculo WHERE cita_id=30) historial,
            (SELECT COUNT(*) FROM evidencias WHERE historial_id=30) evidencias`);
        respuesta = await request('PATCH', '/admin/talleres/20/estado', { activo: false }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;
        respuesta = await request('GET', '/admin/talleres?estado=inactivo&q=Editado', undefined, tokenAdmin);
        comprobar(respuesta.status === 200 && respuesta.body.some((t) => t.id === 20 && !t.activo), 'Filtro de talleres inactivos');
        respuesta = await request('GET', '/talleres', undefined, null);
        comprobar(respuesta.status === 200 && !respuesta.body.some((t) => t.id === 20), 'Taller inactivo no aparece en catalogo publico');
        respuesta = await request('GET', '/talleres/20', undefined, null); assert.equal(respuesta.status, 404); verificaciones++;
        respuesta = await request('GET', '/citas/disponibilidad?taller_id=20&fecha=2035-01-15&tipo_cita=diagnostico', undefined, token);
        assert.equal(respuesta.status, 404); verificaciones++;
        respuesta = await request('POST', '/citas', { vehiculo_id: 30, taller_id: 20, tipo_cita: 'diagnostico', fecha: '2035-01-15T12:00:00' }, token);
        assert.equal(respuesta.status, 404); verificaciones++;
        const [[cuentaPropietariaDespues]] = await db.query('SELECT activo FROM usuarios WHERE id=3');
        const [[conteosDespuesDesactivar]] = await db.query(`SELECT
            (SELECT COUNT(*) FROM mecanicos_taller WHERE taller_id=20) mecanicos,
            (SELECT COUNT(*) FROM taller_categoria WHERE taller_id=20) categorias,
            (SELECT COUNT(*) FROM citas WHERE taller_id=20) citas,
            (SELECT COUNT(*) FROM resenas WHERE taller_id=20) resenas,
            (SELECT COUNT(*) FROM historial_vehiculo WHERE cita_id=30) historial,
            (SELECT COUNT(*) FROM evidencias WHERE historial_id=30) evidencias`);
        comprobar(Boolean(cuentaPropietaria.activo) === Boolean(cuentaPropietariaDespues.activo) && JSON.stringify(conteosAntesDesactivar) === JSON.stringify(conteosDespuesDesactivar), 'Desactivar taller no afecta al propietario, citas, reseñas, evidencias, historial ni afiliaciones');
        respuesta = await request('PATCH', '/admin/talleres/20/estado', { activo: true }, tokenAdmin);
        assert.equal(respuesta.status, 200); verificaciones++;

        const versionMecanico = await request('PATCH', '/admin/usuarios/6/estado', { activo: false }, tokenAdmin);
        assert.equal(versionMecanico.status, 200); verificaciones++;
        respuesta = await request('GET', '/auth/perfil', undefined, tokenMecanicoAdmin);
        assert.equal(respuesta.status, 401); verificaciones++;
        const [[afiliacionPreservada]] = await db.query('SELECT COUNT(*) total FROM mecanicos_taller WHERE mecanico_id=6 AND taller_id=20');
        comprobar(afiliacionPreservada.total === 1, 'Desactivar mecanico conserva afiliacion');
        await request('PATCH', '/admin/usuarios/6/estado', { activo: true }, tokenAdmin);

        console.log(`APROBADO: ${verificaciones} verificaciones de perfil en MySQL efimero aislado.`);
    } finally {
        if (servidor) await new Promise((resolve) => servidor.close(resolve));
        if (pool) await pool.promise().end();
        if (directorioPerfiles) {
            const destino = path.resolve(directorioPerfiles);
            assert.ok(path.basename(destino).startsWith('fix-go-perfiles-test-'));
            fs.rmSync(destino, { recursive: true, force: true });
        }
        if (directorioTalleres) {
            const destino = path.resolve(directorioTalleres);
            assert.ok(path.basename(destino).startsWith('fix-go-talleres-test-'));
            fs.rmSync(destino, { recursive: true, force: true });
        }
        if (contenedor && /^[a-f0-9]{64}$/.test(contenedor)) {
            docker(['stop', '--time', '5', contenedor]);
            console.log('Contenedor efimero detenido; base real y volumenes no utilizados.');
        }
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
