const assert = require('node:assert/strict');

module.exports = async ({ db, request, tokens, dia, body, base }) => {
    let comprobaciones = 0;
    const caso = async (nombre, ejecutar) => {
        await ejecutar();
        comprobaciones += 1;
        console.log(`OK notificaciones: ${nombre}`);
    };
    const notifs = (token, suffix = '') => request('GET', `/notificaciones${suffix}`, undefined, token);
    const conteo = async (usuarioId) => {
        const [[fila]] = await db.query('SELECT COUNT(*) AS total FROM notificaciones WHERE usuario_id = ?', [usuarioId]);
        return Number(fila.total);
    };
    const crearCita = async (hora = '10:00', extra = {}) => {
        const response = await request('POST', '/citas', body(hora, extra), tokens.cliente);
        assert.equal(response.status, 201, JSON.stringify(response.body));
        return response.body.id;
    };
    const estado = (id, valor) => request('PATCH', `/citas/${id}/estado`, { estado: valor }, tokens.taller);
    const avanzar = async (id, estadoId) => {
        const form = new FormData();
        form.append('estado_id', String(estadoId));
        form.append('comentario', 'Avance de prueba QA');
        const response = await fetch(`${base}/mecanicos/citas/${id}/historial`, {
            method: 'POST', headers: { Authorization: `Bearer ${tokens.mecanico}` }, body: form
        });
        return { status: response.status, body: await response.json() };
    };

    await db.query('DELETE FROM notificaciones');
    await db.query('DELETE FROM historial_vehiculo');
    await db.query('DELETE FROM citas');
    await db.query('DELETE FROM horarios WHERE mecanico_id = 4');
    await db.query('DELETE FROM mecanicos_taller WHERE mecanico_id = 4');
    await db.query('INSERT INTO mecanicos_taller (mecanico_id, taller_id) VALUES (4, 1)');
    const respuestaHorarios = await request('PUT', '/talleres/1/horarios', {
        horarios: Array.from({ length: 7 }, (_, dia_semana) => ({
            dia_semana, hora_inicio: '09:00:00', hora_fin: '18:00:00'
        }))
    }, tokens.taller);
    assert.equal(respuestaHorarios.status, 200, JSON.stringify(respuestaHorarios.body));
    const [[diaCita]] = await db.query('SELECT DAYOFWEEK(?) - 1 AS dia', [`${dia} 10:00:00`]);
    await db.query('INSERT INTO horarios (mecanico_id, dia_semana, hora_inicio, hora_fin) VALUES (4, ?, ?, ?)', [diaCita.dia, '09:00:00', '18:00:00']);

    await caso('cita nueva notifica al taller y las notificaciones persisten en MySQL', async () => {
        await crearCita();
        assert.equal(await conteo(2), 1);
        const response = await notifs(tokens.taller);
        assert.equal(response.status, 200);
        assert.equal(response.body[0].tipo, 'cita_nueva');
        assert.equal(response.body[0].cita_id !== null, true);
        assert.equal(await conteo(2), 1);
    });

    await caso('asignar, aceptar y confirmar generan los destinatarios esperados sin duplicar confirmación', async () => {
        const id = (await db.query('SELECT id FROM citas ORDER BY id LIMIT 1'))[0][0].id;
        assert.equal((await request('PATCH', `/citas/${id}/mecanico`, { mecanico_id: 4 }, tokens.taller)).status, 200);
        assert.equal((await estado(id, 'aceptada')).status, 200);
        assert.equal((await request('PATCH', `/citas/${id}/confirmar-mecanico`, {}, tokens.mecanico)).status, 200);
        const antes = await conteo(1) + await conteo(2);
        assert.equal((await request('PATCH', `/citas/${id}/confirmar-mecanico`, {}, tokens.mecanico)).status, 200);
        assert.equal(await conteo(1) + await conteo(2), antes);
        assert.equal((await notifs(tokens.mecanico)).body[0].tipo, 'cita_asignada');
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'cita_aceptada'));
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'cita_confirmada_mecanico'));
        assert.ok((await notifs(tokens.taller)).body.some((item) => item.tipo === 'cita_confirmada_taller'));
    });

    let citaEnProceso;
    await caso('avances notifican cliente y taller, y finalizar notifica al cliente', async () => {
        citaEnProceso = (await db.query('SELECT id FROM citas ORDER BY id LIMIT 1'))[0][0].id;
        const [[recibido]] = await db.query("SELECT id FROM estados_vehiculo WHERE nombre = 'Recibido' ORDER BY id LIMIT 1");
        const [[listo]] = await db.query("SELECT id FROM estados_vehiculo WHERE nombre = 'Listo para entrega' ORDER BY id LIMIT 1");
        assert.equal((await avanzar(citaEnProceso, recibido.id)).status, 201);
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'progreso_vehiculo_cliente'));
        assert.ok((await notifs(tokens.taller)).body.some((item) => item.tipo === 'progreso_vehiculo_taller'));
        assert.equal((await avanzar(citaEnProceso, listo.id)).status, 201);
        assert.equal((await estado(citaEnProceso, 'finalizada')).status, 200);
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'cita_finalizada'));
    });

    await caso('cliente reprograma/cancela y taller reprograma/cancela con avisos por rol', async () => {
        const reprogramadaCliente = await crearCita('10:00');
        assert.equal((await request('PATCH', `/citas/${reprogramadaCliente}/reprogramar`, { fecha: `${dia}T12:00:00` }, tokens.cliente)).status, 200);
        assert.ok((await notifs(tokens.taller)).body.some((item) => item.tipo === 'cita_reprogramada_cliente'));

        const reprogramadaTaller = await crearCita('13:00');
        assert.equal((await request('PATCH', `/citas/${reprogramadaTaller}/mecanico`, { mecanico_id: 4 }, tokens.taller)).status, 200);
        assert.equal((await request('PATCH', `/citas/${reprogramadaTaller}/reprogramar`, { fecha: `${dia}T15:00:00` }, tokens.taller)).status, 200);
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'cita_reprogramada_taller'));
        assert.ok((await notifs(tokens.mecanico)).body.some((item) => item.tipo === 'cita_reprogramada_mecanico'));

        const canceladaCliente = await crearCita('10:00', { fecha: `${dia}T10:00:00` });
        assert.equal((await request('PATCH', `/citas/${canceladaCliente}/cancelar`, undefined, tokens.cliente)).status, 200);
        assert.ok((await notifs(tokens.taller)).body.some((item) => item.tipo === 'cita_cancelada_cliente'));

        const canceladaTaller = await crearCita('16:00');
        await request('PATCH', `/citas/${canceladaTaller}/mecanico`, { mecanico_id: 4 }, tokens.taller);
        assert.equal((await request('PATCH', `/citas/${canceladaTaller}/cancelar`, undefined, tokens.taller)).status, 200);
        assert.ok((await notifs(tokens.cliente)).body.some((item) => item.tipo === 'cita_cancelada_taller'));
        assert.ok((await notifs(tokens.mecanico)).body.some((item) => item.tipo === 'cita_cancelada_mecanico'));
    });

    await caso('acceso propio, rechazo de ajenos, contador y marcado individual/masivo', async () => {
        const taller = await notifs(tokens.taller);
        assert.equal(taller.status, 200);
        assert.ok(taller.body.every((item) => item.tipo !== 'cita_aceptada'));
        const idAjeno = taller.body[0].id;
        assert.equal((await notifs(tokens.cliente, '?usuario_id=2')).body.every((item) => item.tipo !== 'cita_nueva'), true);
        assert.equal((await request('PATCH', `/notificaciones/${idAjeno}/leida`, undefined, tokens.cliente)).status, 404);
        const contador = await request('GET', '/notificaciones/no-leidas', undefined, tokens.taller);
        assert.equal(contador.status, 200);
        assert.ok(contador.body.no_leidas > 0);
        assert.equal((await request('PATCH', `/notificaciones/${taller.body[0].id}/leida`, undefined, tokens.taller)).status, 200);
        assert.equal((await request('PATCH', '/notificaciones/leidas', undefined, tokens.taller)).status, 200);
        assert.equal((await request('GET', '/notificaciones/no-leidas', undefined, tokens.taller)).body.no_leidas, 0);
        assert.equal((await request('GET', '/notificaciones', undefined, tokens.administrador)).status, 403);
        assert.equal((await request('GET', '/notificaciones', undefined, null)).status, 401);
    });

    await caso('una operación fallida no crea una notificación', async () => {
        const id = (await db.query('SELECT id FROM citas WHERE estado = \'pendiente\' ORDER BY id LIMIT 1'))[0][0].id;
        const antes = await conteo(2);
        assert.equal((await request('PATCH', `/citas/${id}/reprogramar`, { fecha: '2000-01-01T10:00:00' }, tokens.cliente)).status, 400);
        assert.equal(await conteo(2), antes);
    });

    await db.query('DELETE FROM notificaciones');
    await db.query('DELETE FROM historial_vehiculo');
    await db.query('DELETE FROM citas');
    await db.query('DELETE FROM horarios WHERE mecanico_id = 4');
    await db.query('DELETE FROM mecanicos_taller WHERE mecanico_id = 4');
    console.log(`${comprobaciones} grupos de verificaciones de notificaciones aprobados.`);
};
