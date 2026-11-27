const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2');

const dbName = process.env.QA_DB_NAME;
if (!dbName?.startsWith('fix_go_resenas_qa')) throw new Error('Base QA no vÃ¡lida');

const db = mysql.createPool({
    host: process.env.QA_DB_HOST || '127.0.0.1',
    port: Number(process.env.QA_DB_PORT),
    user: process.env.QA_DB_USER || 'root',
    password: process.env.QA_DB_PASSWORD,
    database: dbName,
    waitForConnections: true,
    connectionLimit: 8
});
const dbPath = require.resolve('../config/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db };
process.env.JWT_SECRET = 'qa-resenas-secret-no-productivo';

const app = express();
app.use(express.json());
app.use('/api/citas', require('../routes/citaRoutes'));
app.use('/api/talleres', require('../routes/tallerRoutes'));

const token = (id, rol) => jwt.sign({ id, rol, av: 0 }, process.env.JWT_SECRET, { expiresIn: '10m' });
const credenciales = {
    clienteA: token(1, 'cliente'), clienteB: token(2, 'cliente'),
    taller: token(3, 'taller'), mecanico: token(4, 'mecanico'), admin: token(5, 'administrador')
};
let servidor;
let base;

async function peticion(metodo, ruta, auth, body) {
    const headers = {};
    if (auth) headers.Authorization = `Bearer ${auth}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const respuesta = await fetch(`${base}${ruta}`, {
        method: metodo, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    const texto = await respuesta.text();
    return { status: respuesta.status, body: texto ? JSON.parse(texto) : null };
}

async function main() {
    await db.promise().query(`INSERT INTO usuarios (id,nombre,correo,password,rol,activo) VALUES
        (1,'Cliente Uno','cliente1@qa.test','x','cliente',1),
        (2,'Cliente Dos','cliente2@qa.test','x','cliente',1),
        (3,'Taller QA','taller@qa.test','x','taller',1),
        (4,'MecÃ¡nico QA','mecanico@qa.test','x','mecanico',1),
        (5,'Admin QA','admin@qa.test','x','administrador',1)`);
    await db.promise().query(`INSERT INTO talleres (id,usuario_id,nombre) VALUES
        (10,3,'Taller con reseÃ±as'),(11,3,'Taller vacÃ­o')`);
    await db.promise().query("INSERT INTO vehiculos (id,cliente_id,marca) VALUES (20,1,'QA'),(21,2,'QA')");
    await db.promise().query(`INSERT INTO citas (id,cliente_id,vehiculo_id,taller_id,fecha,estado) VALUES
        (30,1,20,10,'2026-11-01 10:00:00','finalizada'),
        (31,1,20,10,'2026-11-02 10:00:00','finalizada'),
        (32,1,20,10,'2026-11-03 10:00:00','pendiente'),
        (33,1,20,10,'2026-11-04 10:00:00','aceptada'),
        (34,1,20,10,'2026-11-05 10:00:00','cancelada'),
        (35,2,21,10,'2026-11-06 10:00:00','finalizada'),
        (36,1,20,10,'2026-11-07 10:00:00','finalizada')`);

    servidor = app.listen(0);
    await new Promise((resolve) => servidor.once('listening', resolve));
    base = `http://127.0.0.1:${servidor.address().port}/api`;

    assert.equal((await peticion('POST', '/citas/30/resena', null, { calificacion: 5 })).status, 401);
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.taller, { calificacion: 5 })).status, 403);
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.mecanico, { calificacion: 5 })).status, 403);
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.admin, { calificacion: 5 })).status, 403);
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.clienteB, { calificacion: 5 })).status, 404);
    for (const citaId of [32, 33, 34]) {
        assert.equal((await peticion('POST', `/citas/${citaId}/resena`, credenciales.clienteA, { calificacion: 5 })).status, 409);
    }
    for (const valor of [0, 6, 2.5, '5']) {
        assert.equal((await peticion('POST', '/citas/30/resena', credenciales.clienteA, { calificacion: valor })).status, 400);
    }
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.clienteA, { calificacion: 5, comentario: 'x'.repeat(1001) })).status, 400);

    const primera = await peticion('POST', '/citas/30/resena', credenciales.clienteA, { calificacion: 1, comentario: '  Servicio bÃ¡sico.  ', cliente_id: 2, taller_id: 11 });
    assert.equal(primera.status, 201);
    assert.equal(primera.body.resena.calificacion, 1);
    assert.equal(primera.body.resena.comentario, 'Servicio bÃ¡sico.');
    assert.equal((await peticion('POST', '/citas/30/resena', credenciales.clienteA, { calificacion: 5 })).status, 409);

    const segunda = await peticion('POST', '/citas/31/resena', credenciales.clienteA, { calificacion: 5 });
    assert.equal(segunda.status, 201);
    assert.equal(segunda.body.resena.comentario, null);

    const simultaneas = await Promise.all([
        peticion('POST', '/citas/36/resena', credenciales.clienteA, { calificacion: 4 }),
        peticion('POST', '/citas/36/resena', credenciales.clienteA, { calificacion: 4 })
    ]);
    assert.deepEqual(simultaneas.map((r) => r.status).sort(), [201, 409]);

    const detalle = await peticion('GET', '/citas/30/historial', credenciales.clienteA);
    assert.equal(detalle.status, 200);
    assert.equal(detalle.body.cita.resena.cita_id, 30);
    assert.equal(detalle.body.cita.resena.calificacion, 1);
    assert.equal((await peticion('GET', '/citas/30/historial', credenciales.clienteB)).status, 404);

    const listado = await peticion('GET', '/talleres/10/resenas');
    assert.equal(listado.status, 200);
    assert.equal(listado.body.total, 3);
    assert.equal(listado.body.promedio, 3.33);
    assert.equal(listado.body.resenas.some((r) => 'correo' in r || 'telefono' in r), false);
    assert.equal(listado.body.resenas.every((r) => r.cliente_nombre === 'Cliente Uno'), true);
    const vacio = await peticion('GET', '/talleres/11/resenas');
    assert.deepEqual(vacio.body, { promedio: null, total: 0, resenas: [] });

    const [[guardada]] = await db.promise().query('SELECT cliente_id,taller_id,cita_id FROM resenas WHERE cita_id=30');
    assert.deepEqual(guardada, { cliente_id: 1, taller_id: 10, cita_id: 30 });
    console.log('RESEÃ‘AS_QA_OK: 26 comprobaciones HTTP/DB');
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
}).finally(async () => {
    if (servidor) await new Promise((resolve) => servidor.close(resolve));
    await db.promise().end();
});
