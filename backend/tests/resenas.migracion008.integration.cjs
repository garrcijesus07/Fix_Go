// Ejecutar mediante citas.horarios.integration.cjs --run --restauracion-008.
// El runner verifica contenedor nuevo, tmpfs, puerto exclusivo y pool; no carga .env.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const jwt = require('jsonwebtoken');

module.exports = async ({ db, pool }) => {
    assert.equal(require('../config/db'), pool);
    const [[identity]] = await db.query('SELECT DATABASE() AS nombre');
    assert.equal(identity.nombre, 'fix_go_citas_test');
    const backup = fs.readFileSync(path.join(__dirname, '../../backups/fix_go_pre_008_2026-11-26T19-50-46-089Z.sql'));
    assert.equal(createHash('sha256').update(backup).digest('hex'),
        '84da207d7146cc6aa358776cee3069484c59f6f79db51a84769051b29965625e');
    const sql = backup.toString('utf8');
    assert.ok(!/\b(?:USE\s|CREATE\s+DATABASE)/i.test(sql));
    const expectedTables = [...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m => m[1]).sort();
    assert.equal(expectedTables.length, 16);
    // Este respaldo no contiene vistas, triggers, rutinas ni eventos.
    assert.ok(!/\b(?:TRIGGER|PROCEDURE|FUNCTION|EVENT|VIEW)\s+`/i.test(sql));
    await db.query(sql);
    console.log('Advertencias al finalizar restauraciÃ³n:', JSON.stringify((await db.query('SHOW WARNINGS'))[0]));
    const [tables] = await db.query('SHOW TABLES');
    assert.deepEqual(tables.map(t => Object.values(t)[0]).sort(), expectedTables);
    for (const [catalog, filter] of [
        ['TRIGGERS', 'TRIGGER_SCHEMA'], ['ROUTINES', 'ROUTINE_SCHEMA'],
        ['EVENTS', 'EVENT_SCHEMA'], ['VIEWS', 'TABLE_SCHEMA']
    ]) {
        const [[result]] = await db.query(`SELECT COUNT(*) n FROM information_schema.${catalog} WHERE ${filter}=DATABASE()`);
        assert.equal(result.n, 0);
    }
    const snapshot = async () => {
        const result = {};
        for (const table of expectedTables) result[table] = (await db.query(`SELECT * FROM \`${table}\` ORDER BY id`))[0];
        return result;
    };
    const restored = await snapshot();
    const ddl = async table => (await db.query(`SHOW CREATE TABLE \`${table}\``))[0][0]['Create Table'];
    // MySQL debe recuperar exactamente las definiciones serializadas en el dump.
    const normalize = text => text.replace(/\s+/g, ' ').trim().replace(/;$/, '');
    for (const table of expectedTables) {
        const definition = sql.match(new RegExp('CREATE TABLE `' + table + '`[\\s\\S]*?;'))[0];
        assert.equal(normalize(await ddl(table)), normalize(definition), `DefiniciÃ³n restaurada: ${table}`);
    }
    assert.equal((await db.query("SHOW COLUMNS FROM resenas LIKE 'cita_id'"))[0].length, 0);
    assert.equal(restored.resenas.length, 0);
    console.log('RestauraciÃ³n OK: 16 definiciones coincidentes; filas por tabla:',
        JSON.stringify(Object.fromEntries(Object.entries(restored).map(([k,v]) => [k,v.length]))));
    console.log('Objetos adicionales en respaldo/restauraciÃ³n: 0 vistas, 0 triggers, 0 rutinas, 0 eventos.');

    const [user] = await db.query("INSERT INTO usuarios(nombre,correo,password,rol) VALUES ('QA migracion 008','migracion008@example.test','no-login','cliente')");
    const [owner] = await db.query("INSERT INTO usuarios(nombre,correo,password,rol) VALUES ('QA taller 008','migracion008-taller@example.test','no-login','taller')");
    const [workshop] = await db.query("INSERT INTO talleres(usuario_id,nombre) VALUES (?,'QA migracion 008')", [owner.insertId]);
    await db.query("INSERT INTO resenas(cliente_id,taller_id,calificacion,comentario) VALUES (?,?,2,'Legada A'),(?,?,4,'Legada B')",
        [user.insertId, workshop.insertId, user.insertId, workshop.insertId]);
    const before = await snapshot();
    const migration = fs.readFileSync(path.join(__dirname, '../migrations/008_resenas_por_cita.sql'), 'utf8');
    const verify = async () => {
        const [[column]] = await db.query("SHOW COLUMNS FROM resenas LIKE 'cita_id'");
        assert.equal(column.Type, 'int'); assert.equal(column.Null, 'YES'); assert.equal(column.Default, null);
        const [indexes] = await db.query("SHOW INDEX FROM resenas WHERE Key_name='uq_resenas_cita'");
        assert.equal(indexes.length, 1); assert.equal(indexes[0].Non_unique, 0);
        assert.equal(indexes[0].Column_name, 'cita_id'); assert.equal(indexes[0].Seq_in_index, 1);
        const [foreign] = await db.query(`SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.UPDATE_RULE,r.DELETE_RULE
            FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r
              ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME
            WHERE k.CONSTRAINT_SCHEMA=DATABASE() AND k.TABLE_NAME='resenas' AND k.CONSTRAINT_NAME='fk_resenas_cita'`);
        assert.equal(foreign.length, 1);
        assert.deepEqual(foreign[0], { COLUMN_NAME:'cita_id', REFERENCED_TABLE_NAME:'citas',
            REFERENCED_COLUMN_NAME:'id', UPDATE_RULE:'NO ACTION', DELETE_RULE:'NO ACTION' });
        return { column, unique: { name:indexes[0].Key_name, column:indexes[0].Column_name, nonUnique:indexes[0].Non_unique }, foreign:foreign[0] };
    };
    await db.query(migration);
    console.log('Primera ejecuciÃ³n, definiciones:', JSON.stringify(await verify()));
    const after = await snapshot();
    assert.ok(after.resenas.every(r => r.cita_id === null));
    assert.deepEqual({ ...after, resenas:after.resenas.map(({cita_id, ...r}) => r) }, before);
    const schemaFirst = {};
    for (const t of expectedTables) schemaFirst[t] = await ddl(t);
    await db.query(migration);
    await verify();
    assert.deepEqual(await snapshot(), after);
    for (const t of expectedTables) assert.equal(await ddl(t), schemaFirst[t]);
    console.log('Segunda ejecuciÃ³n OK: datos y las 16 definiciones sin cambios; dos reseÃ±as legadas conservadas.');

    const [vehicle] = await db.query("INSERT INTO vehiculos(cliente_id,marca) VALUES (?,'QA')", [user.insertId]);
    const [appointment] = await db.query("INSERT INTO citas(cliente_id,vehiculo_id,taller_id,fecha,estado) VALUES (?,?,?,'2026-11-01 10:00:00','finalizada')", [user.insertId,vehicle.insertId,workshop.insertId]);
    const token = jwt.sign({id:user.insertId,rol:'cliente',av:0},process.env.JWT_SECRET,{expiresIn:'5m'});
    const app = express(); app.use(express.json());
    app.use('/api/citas',require('../routes/citaRoutes'));
    app.use('/api/talleres',require('../routes/tallerRoutes'));
    app.use('/api/vehiculos',require('../routes/vehiculoRoutes'));
    const server = app.listen(0,'127.0.0.1'); await once(server,'listening');
    let checked = 0;
    const request = async (method,route,status,body,auth=token) => {
        const response=await fetch(`http://127.0.0.1:${server.address().port}/api${route}`,{
            method,headers:{'Content-Type':'application/json',...(auth?{Authorization:`Bearer ${auth}`}:{})},
            ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
        const data=await response.json(); assert.equal(response.status,status,JSON.stringify(data)); checked++; return data;
    };
    try {
        const route=`/citas/${appointment.insertId}`;
        const empty=await request('GET',`${route}/historial`,200);
        assert.equal(empty.cita.resena,null); assert.equal(empty.estado_actual,null); assert.deepEqual(empty.historial,[]);
        await request('POST',`${route}/resena`,201,{calificacion:5,comentario:'x'.repeat(1000)});
        await request('POST',`${route}/resena`,409,{calificacion:3});
        const detail=await request('GET',`${route}/historial`,200);
        assert.equal(detail.cita.resena.calificacion,5); assert.equal(detail.cita.resena.comentario.length,1000);
        assert.equal(detail.cita.id,appointment.insertId); assert.deepEqual(detail.cita.historial,detail.historial);
        const pub=await request('GET',`/talleres/${workshop.insertId}/resenas`,200,undefined,null);
        assert.equal(pub.total,3); assert.equal(pub.promedio,3.67); assert.equal(pub.resenas.length,3);
        await request('GET',`${route}/historial`,401,undefined,null);
        await request('GET',`${route}/historial`,404,undefined,jwt.sign({id:owner.insertId,rol:'cliente',av:0},process.env.JWT_SECRET));
        const history=await request('GET',`/vehiculos/${vehicle.insertId}/historial`,200);
        assert.equal(history.servicios[0].cita_id,appointment.insertId);
        await assert.rejects(db.query('INSERT INTO resenas(cita_id,cliente_id,taller_id,calificacion) VALUES (2147483647,?,?,5)',[user.insertId,workshop.insertId]),{code:'ER_NO_REFERENCED_ROW_2'});
        console.log(`OK: ${checked} respuestas HTTP despuÃ©s de migrar; UNIQUE, FK, reseÃ±as pÃºblicas, promedio, comentario de 1000 caracteres y contratos de detalle/progreso.`);
    } finally { server.closeAllConnections(); await new Promise(resolve=>server.close(resolve)); }
};
