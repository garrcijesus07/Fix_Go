const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

module.exports = async ({ db, request, tokens, secretoPruebas, dia, body, horarios }) => {
    let verificaciones = 0;
    const caso = async (nombre, ejecutar) => {
        await limpiar();
        await horarios([['09:00:00', '18:00:00']]);
        await ejecutar();
        verificaciones += 1;
        console.log(`OK ${nombre}`);
    };
    const limpiar = async () => {
        const [[evidencias]] = await db.query(
            `SELECT COUNT(*) AS total FROM evidencias e
             INNER JOIN historial_vehiculo h ON h.id = e.historial_id
             INNER JOIN citas c ON c.id = h.cita_id`
        );
        assert.equal(evidencias.total, 0, 'El runner no debe dejar evidencias QA previas');
        await db.query('DELETE FROM historial_vehiculo');
        await db.query('DELETE FROM notificaciones');
        await db.query('DELETE FROM citas');
    };
    const crear = async (hora = '10:00', extra = {}) => {
        const resultado = await request('POST', '/citas', body(hora, extra), tokens.cliente);
        assert.equal(resultado.status, 201, JSON.stringify(resultado.body));
        return resultado.body.id;
    };
    const patch = (id, endpoint, payload, token = tokens.cliente) =>
        request('PATCH', `/citas/${id}/${endpoint}`, payload, token);

    await limpiar();
    await horarios([['09:00:00', '18:00:00']]);
    const [otroPropietario] = await db.query(
        "INSERT INTO usuarios (nombre, correo, password, rol) VALUES ('QA otro taller', ?, 'hash-qa', 'taller')",
        [`otro-taller-${Date.now()}@example.test`]
    );
    const [tallerNuevo] = await db.query(
        "INSERT INTO talleres (usuario_id, nombre) VALUES (?, 'Taller QA ajeno')", [otroPropietario.insertId]
    );
    const tokenOtroTaller = jwt.sign({ id: otroPropietario.insertId, rol: 'taller', av: 0 }, secretoPruebas, { expiresIn: '10m' });
    const [bloques] = await db.query(
        'SELECT dia_semana FROM horarios_taller WHERE taller_id = 1 GROUP BY dia_semana'
    );
    for (const { dia_semana } of bloques) {
        await db.query(
            'INSERT INTO horarios_taller (taller_id, dia_semana, hora_inicio, hora_fin) VALUES (?, ?, ?, ?)',
            [tallerNuevo.insertId, dia_semana, '09:00:00', '18:00:00']
        );
    }

    await caso('cliente reprograma su propia cita', async () => {
        const id = await crear();
        const response = await patch(id, 'reprogramar', { fecha: `${dia}T11:00:00` });
        assert.equal(response.status, 200);
        const [[row]] = await db.query('SELECT fecha FROM citas WHERE id = ?', [id]);
        assert.match(String(row.fecha), /11:00:00/);
    });

    await caso('el taller reprograma una cita de su establecimiento', async () => {
        const id = await crear();
        const response = await patch(id, 'reprogramar', { fecha: `${dia}T12:00:00` }, tokens.taller);
        assert.equal(response.status, 200);
    });

    await caso('disponibilidad de edición autoriza cliente/taller y excluye la cita propia', async () => {
        const id = await crear();
        const query = `/citas/disponibilidad?taller_id=1&fecha=${dia}&tipo_cita=diagnostico&cita_id=${id}`;
        for (const token of [tokens.cliente, tokens.taller]) {
            const response = await request('GET', query, undefined, token);
            assert.equal(response.status, 200);
            assert.ok(response.body.slots.some((item) => item.inicio === `${dia}T10:00`));
        }
        assert.equal((await request('GET', query, undefined, tokens.ajeno)).status, 404);
        assert.equal((await request('GET', '/citas/disponibilidad?taller_id=1&fecha=' + dia + '&tipo_cita=diagnostico', undefined, tokens.taller)).status, 400);
    });

    await caso('cliente ajeno y taller ajeno reciben 404', async () => {
        const id = await crear();
        assert.equal((await patch(id, 'reprogramar', { fecha: `${dia}T11:00:00` }, tokens.ajeno)).status, 404);
        assert.equal((await patch(id, 'cancelar', undefined, tokenOtroTaller)).status, 404);
    });

    await caso('rechaza roles mecánico y administrador', async () => {
        const id = await crear();
        assert.equal((await patch(id, 'cancelar', undefined, tokens.mecanico)).status, 403);
        assert.equal((await patch(id, 'cancelar', undefined, tokens.administrador)).status, 403);
    });

    await caso('rechaza fecha pasada y fuera del horario', async () => {
        const id = await crear();
        assert.equal((await patch(id, 'reprogramar', { fecha: '2000-01-01T10:00:00' })).status, 400);
        assert.equal((await patch(id, 'reprogramar', { fecha: `${dia}T20:00:00` })).status, 409);
    });

    await caso('excluye la cita editada de su propio conflicto', async () => {
        const id = await crear();
        assert.equal((await patch(id, 'reprogramar', { fecha: `${dia}T10:00:00` })).status, 200);
    });

    await caso('rechaza horario ocupado por otra cita activa', async () => {
        const primera = await crear('10:00');
        await crear('12:00');
        assert.equal((await patch(primera, 'reprogramar', { fecha: `${dia}T12:30:00` })).status, 409);
    });

    await caso('reprogramación respeta el conflicto del vehículo en otro taller', async () => {
        const primera = await crear('10:00');
        const segunda = await crear('12:00', { taller_id: tallerNuevo.insertId });
        assert.equal((await patch(primera, 'reprogramar', { fecha: `${dia}T12:30:00` })).status, 409);
        assert.ok(segunda);
    });

    await caso('dos reprogramaciones simultáneas no reservan el mismo horario', async () => {
        const primera = await crear('10:00');
        const segunda = await crear('11:00');
        const respuestas = await Promise.all([
            patch(primera, 'reprogramar', { fecha: `${dia}T13:00:00` }),
            patch(segunda, 'reprogramar', { fecha: `${dia}T13:00:00` }),
        ]);
        assert.deepEqual(respuestas.map((item) => item.status).sort(), [200, 409]);
    });

    await caso('conserva mecánico y reinicia su confirmación al reprogramar', async () => {
        const id = await crear();
        await db.query(
            'UPDATE citas SET mecanico_id = 4, confirmada_mecanico = 1, fecha_confirmacion_mecanico = CURRENT_TIMESTAMP WHERE id = ?', [id]
        );
        const response = await patch(id, 'reprogramar', { fecha: `${dia}T11:00:00` }, tokens.taller);
        assert.equal(response.status, 200);
        const [[row]] = await db.query('SELECT mecanico_id, confirmada_mecanico, fecha_confirmacion_mecanico FROM citas WHERE id = ?', [id]);
        assert.equal(row.mecanico_id, 4);
        assert.equal(row.confirmada_mecanico, 0);
        assert.equal(row.fecha_confirmacion_mecanico, null);
    });

    await caso('no modifica cita con avances y conserva el historial', async () => {
        const id = await crear();
        await db.query('INSERT INTO historial_vehiculo (cita_id, vehiculo_id, mecanico_id, estado_id, comentario) VALUES (?, 1, 4, 1, ?)', [id, 'avance QA']);
        assert.equal((await patch(id, 'reprogramar', { fecha: `${dia}T11:00:00` })).status, 409);
        assert.equal((await patch(id, 'cancelar')).status, 409);
        const [[row]] = await db.query('SELECT estado, COUNT(*) OVER () AS avances FROM citas c INNER JOIN historial_vehiculo h ON h.cita_id = c.id WHERE c.id = ?', [id]);
        assert.equal(row.estado, 'pendiente');
        assert.equal(row.avances, 1);
    });

    await caso('cliente cancela su cita y libera el horario', async () => {
        const id = await crear('10:00');
        assert.equal((await patch(id, 'cancelar')).status, 200);
        const reemplazo = await crear('10:00');
        const [[estado]] = await db.query('SELECT estado FROM citas WHERE id = ?', [reemplazo]);
        assert.equal(estado.estado, 'pendiente');
    });

    await caso('el taller cancela una cita de su establecimiento', async () => {
        const id = await crear();
        assert.equal((await patch(id, 'cancelar', undefined, tokens.taller)).status, 200);
        const [[row]] = await db.query('SELECT estado FROM citas WHERE id = ?', [id]);
        assert.equal(row.estado, 'cancelada');
    });

    await caso('citas canceladas y finalizadas no admiten cambios', async () => {
        for (const estado of ['cancelada', 'finalizada']) {
            const id = await crear();
            await db.query('UPDATE citas SET estado = ? WHERE id = ?', [estado, id]);
            assert.equal((await patch(id, 'reprogramar', { fecha: `${dia}T11:00:00` })).status, 409);
            assert.equal((await patch(id, 'cancelar')).status, 409);
        }
    });

    await caso('la API antigua del taller también impide cancelar con avances', async () => {
        const id = await crear();
        await db.query('INSERT INTO historial_vehiculo (cita_id, vehiculo_id, mecanico_id, estado_id) VALUES (?, 1, 4, 1)', [id]);
        const response = await request('PATCH', `/citas/${id}/estado`, { estado: 'cancelada' }, tokens.taller);
        assert.equal(response.status, 409);
    });

    await limpiar();
    await db.query('DELETE FROM horarios_taller WHERE taller_id = ?', [tallerNuevo.insertId]);
    await db.query('DELETE FROM talleres WHERE id = ?', [tallerNuevo.insertId]);
    await db.query('DELETE FROM usuarios WHERE id = ?', [otroPropietario.insertId]);
    console.log(`${verificaciones} verificaciones de modificación/cancelación aprobadas en QA.`);
};
