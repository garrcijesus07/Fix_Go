const assert = require('node:assert/strict');

module.exports = async ({ db, request, tokens }) => {
    let comprobaciones = 0;
    const caso = async (nombre, ejecutar) => {
        await ejecutar();
        comprobaciones++;
        console.log(`OK foro: ${nombre}`);
    };
    const crear = (titulo, contenido, token = tokens.cliente) =>
        request('POST', '/foro/publicaciones', { titulo, contenido }, token);
    const tablaConteo = async (tabla) => {
        const [[fila]] = await db.query(`SELECT COUNT(*) AS total FROM ${tabla}`);
        return Number(fila.total);
    };
    const publicaciones = new Set();
    const comentarios = new Set();
    const snapshotModulos = {};
    for (const tabla of ['usuarios', 'talleres', 'vehiculos', 'citas', 'historial_vehiculo', 'resenas', 'notificaciones']) {
        snapshotModulos[tabla] = await tablaConteo(tabla);
    }
    await db.query('DELETE FROM foro_comentarios');
    await db.query('DELETE FROM foro_publicaciones');

    try {
        const respuestaAnonima = await request('GET', '/foro/publicaciones', undefined, null);
        assert.equal(respuestaAnonima.status, 401);

        for (let indice = 1; indice <= 12; indice++) {
            const respuesta = await crear(`Tema QA ${indice}`, `Contenido de prueba ${indice}`);
            assert.equal(respuesta.status, 201, JSON.stringify(respuesta.body));
            publicaciones.add(respuesta.body.id);
        }
        const ids = [...publicaciones];
        const reciente = ids.at(-1);

        await caso('lista publicaciones recientes con paginacion y acceso de los roles autenticados', async () => {
            for (const token of [tokens.cliente, tokens.taller, tokens.mecanico, tokens.administrador]) {
                assert.equal((await request('GET', '/foro/publicaciones', undefined, token)).status, 200);
            }
            const pagina1 = await request('GET', '/foro/publicaciones?pagina=1&limite=5');
            const pagina2 = await request('GET', '/foro/publicaciones?pagina=2&limite=5');
            assert.equal(pagina1.status, 200);
            assert.equal(pagina1.body.total, 12);
            assert.equal(pagina1.body.publicaciones.length, 5);
            assert.equal(pagina1.body.publicaciones[0].id, reciente);
            assert.equal(pagina2.body.pagina, 2);
            assert.equal(pagina2.body.publicaciones.length, 5);
            assert.equal((await request('GET', '/foro/publicaciones?pagina=0')).status, 400);
            assert.equal((await request('GET', '/foro/publicaciones?limite=1000')).status, 400);
        });

        await caso('consulta publicacion y comentarios, y rechaza IDs inexistentes', async () => {
            const detalle = await request('GET', `/foro/publicaciones/${reciente}`);
            assert.equal(detalle.status, 200);
            assert.equal(detalle.body.publicacion.id, reciente);
            assert.deepEqual(detalle.body.comentarios, []);
            assert.equal((await request('GET', '/foro/publicaciones/999999')).status, 404);
            assert.equal((await request('GET', '/foro/publicaciones/no-id')).status, 400);
        });

        await caso('crea y edita publicacion propia, impide modificar publicaciones ajenas y rechaza vacios', async () => {
            const nueva = await crear('Publicacion propia', 'Contenido inicial');
            assert.equal(nueva.status, 201);
            publicaciones.add(nueva.body.id);
            assert.equal((await request('PATCH', `/foro/publicaciones/${nueva.body.id}`, {
                titulo: 'Publicacion editada', contenido: 'Contenido actualizado'
            })).status, 200);
            assert.equal((await request('PATCH', `/foro/publicaciones/${nueva.body.id}`, {
                titulo: 'Publicacion ajena', contenido: 'Cambio indebido'
            }, tokens.ajeno)).status, 404);
            assert.equal((await request('PATCH', `/foro/publicaciones/${nueva.body.id}`, {
                titulo: ' ', contenido: 'Contenido'
            })).status, 400);
            assert.equal((await request('PATCH', `/foro/publicaciones/${nueva.body.id}`, {
                titulo: 'Titulo', contenido: '  '
            })).status, 400);
            const [[fila]] = await db.query('SELECT titulo, contenido FROM foro_publicaciones WHERE id = ?', [nueva.body.id]);
            assert.deepEqual(fila, { titulo: 'Publicacion editada', contenido: 'Contenido actualizado' });
            assert.equal((await crear('', 'Contenido')).status, 400);
            assert.equal((await crear('Titulo', '   ')).status, 400);
            assert.equal((await crear('X'.repeat(256), 'Contenido')).status, 400);
            assert.equal((await crear('Titulo', 'X'.repeat(10001))).status, 400);
            const suplantada = await request('POST', '/foro/publicaciones', {
                titulo: 'Identidad desde token', contenido: 'El autor debe proceder del JWT', usuario_id: 3
            });
            assert.equal(suplantada.status, 201);
            publicaciones.add(suplantada.body.id);
            const [[autorReal]] = await db.query('SELECT usuario_id FROM foro_publicaciones WHERE id = ?', [suplantada.body.id]);
            assert.equal(Number(autorReal.usuario_id), 1);
        });

        await caso('agrega comentarios, edita solo el propio y rechaza vacios o publicacion inexistente', async () => {
            const propio = await request('POST', `/foro/publicaciones/${reciente}/comentarios`, { comentario: 'Comentario propio', usuario_id: 3 });
            assert.equal(propio.status, 201);
            comentarios.add(propio.body.id);
            const [[autorReal]] = await db.query('SELECT usuario_id FROM foro_comentarios WHERE id = ?', [propio.body.id]);
            assert.equal(Number(autorReal.usuario_id), 1);
            const ajeno = await request('POST', `/foro/publicaciones/${reciente}/comentarios`, { comentario: 'Comentario de otra cuenta' }, tokens.ajeno);
            assert.equal(ajeno.status, 201);
            comentarios.add(ajeno.body.id);
            const detalle = await request('GET', `/foro/publicaciones/${reciente}`);
            assert.equal(detalle.body.comentarios.length, 2);
            assert.ok(detalle.body.comentarios.every((item) => item.autor));
            assert.equal((await request('POST', `/foro/publicaciones/${reciente}/comentarios`, { comentario: ' ' })).status, 400);
            assert.equal((await request('POST', '/foro/publicaciones/999999/comentarios', { comentario: 'No debe guardarse' })).status, 404);
            assert.equal((await request('POST', `/foro/publicaciones/${reciente}/comentarios`, { comentario: 'X'.repeat(5001) })).status, 400);
            assert.equal((await request('PATCH', `/foro/comentarios/${propio.body.id}`, { comentario: 'Comentario editado' })).status, 200);
            assert.equal((await request('PATCH', `/foro/comentarios/${propio.body.id}`, { comentario: 'Edicion ajena' }, tokens.ajeno)).status, 404);
            assert.equal((await request('PATCH', `/foro/comentarios/${propio.body.id}`, { comentario: ' ' })).status, 400);
            assert.equal((await request('PATCH', `/foro/comentarios/${propio.body.id}`, { comentario: 'Comentario editado' })).status, 200);
            const [[fila]] = await db.query('SELECT comentario FROM foro_comentarios WHERE id = ?', [propio.body.id]);
            assert.equal(fila.comentario, 'Comentario editado');
        });

        await caso('elimina comentarios propios y permite moderacion administrativa', async () => {
            assert.ok(comentarios.size >= 2);
            const [propio, ajeno] = [...comentarios];
            assert.equal((await request('DELETE', `/foro/comentarios/${propio}`, undefined, tokens.cliente)).status, 200);
            assert.equal((await request('DELETE', `/foro/comentarios/${ajeno}`, undefined, tokens.cliente)).status, 404);
            const [[permanece]] = await db.query('SELECT COUNT(*) AS total FROM foro_comentarios WHERE id = ?', [ajeno]);
            assert.equal(Number(permanece.total), 1);
            assert.equal((await request('DELETE', `/foro/comentarios/${ajeno}`, undefined, tokens.administrador)).status, 200);
            assert.equal((await request('DELETE', '/foro/comentarios/999999')).status, 404);
            assert.equal((await request('DELETE', '/foro/comentarios/invalid')).status, 400);
        });

        await caso('el propietario elimina publicacion con comentarios en transaccion y admin modera cualquier publicacion', async () => {
            const propia = await crear('Lista para borrar', 'Se borrara con sus comentarios');
            assert.equal(propia.status, 201);
            publicaciones.add(propia.body.id);
            const comentarioPropio = await request('POST', `/foro/publicaciones/${propia.body.id}/comentarios`, { comentario: 'Hijo propio' });
            assert.equal(comentarioPropio.status, 201);
            assert.equal((await request('DELETE', `/foro/publicaciones/${propia.body.id}`, undefined, tokens.ajeno)).status, 404);
            assert.equal((await request('GET', `/foro/publicaciones/${propia.body.id}`)).status, 200);
            assert.equal((await request('DELETE', `/foro/publicaciones/${propia.body.id}`)).status, 200);
            const [[conteoPropia]] = await db.query('SELECT COUNT(*) AS total FROM foro_comentarios WHERE publicacion_id = ?', [propia.body.id]);
            assert.equal(Number(conteoPropia.total), 0);
            const moderada = await crear('Publicacion moderada', 'Contenido que retira admin');
            publicaciones.add(moderada.body.id);
            const comentarioAjeno = await request('POST', `/foro/publicaciones/${moderada.body.id}/comentarios`, { comentario: 'Comentario a moderar' }, tokens.ajeno);
            assert.equal(comentarioAjeno.status, 201);
            assert.equal((await request('DELETE', `/foro/publicaciones/${moderada.body.id}`, undefined, tokens.administrador)).status, 200);
            assert.equal((await request('GET', `/foro/publicaciones/${moderada.body.id}`)).status, 404);
        });

        await caso('el foro no altera registros de los demas modulos', async () => {
            for (const [tabla, total] of Object.entries(snapshotModulos)) assert.equal(await tablaConteo(tabla), total, tabla);
        });
    } finally {
        await db.query('DELETE FROM foro_comentarios');
        await db.query('DELETE FROM foro_publicaciones');
    }
    console.log(`${comprobaciones} grupos de verificaciones del foro aprobados.`);
};
