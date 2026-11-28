// node backend/tests/citas.horarios.integration.cjs --run --historial
// Sólo recibe el pool y la API del runner aislado; nunca carga .env ni DB_*.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs/promises');
const archivos = require('../services/evidencias');
let base;
const etiqueta = `qa-historial-${Date.now()}`;
const password = crypto.randomBytes(24).toString('base64url');
const usuarios = [];
let comprobaciones = 0;

async function peticion(method, ruta, usuario, body, esperado = 200) {
    const response = await fetch(`${base}${ruta}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(usuario ? { Authorization: `Bearer ${usuario.token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    assert.equal(response.status, esperado, `${method} ${ruta}: ${JSON.stringify(data)}`);
    comprobaciones++;
    return data;
}

async function usuario(rol, sufijo) {
    const correo = `${etiqueta}-${sufijo}@example.test`;
    await peticion('POST', '/auth/register', null, { nombre: `${etiqueta} ${sufijo}`, correo, password, rol }, 201);
    const login = await peticion('POST', '/auth/login', null, { correo, password });
    const id = JSON.parse(Buffer.from(login.token.split('.')[1], 'base64url')).id;
    const creado = { id, token: login.token, rol };
    usuarios.push(creado);
    return creado;
}

async function main({ db, url }) {
    base = url;
    const [citasPrevias] = await db.query('SELECT * FROM citas ORDER BY id');
    const [historialPrevio] = await db.query('SELECT * FROM historial_vehiculo ORDER BY id');
    try {
        const cliente = await usuario('cliente', 'cliente-a');
        const ajeno = await usuario('cliente', 'cliente-b');
        const taller = await usuario('taller', 'taller');
        const otroTaller = await usuario('taller', 'otro-taller');
        const mecanico = await usuario('mecanico', 'mecanico-a');
        const mecanicoB = await usuario('mecanico', 'mecanico-b');
        const administrador = await usuario('cliente', 'administrador');
        await db.query("UPDATE usuarios SET rol = 'administrador' WHERE id = ?", [administrador.id]);
        const loginAdministrador = await peticion('POST', '/auth/login', null, {
            correo: `${etiqueta}-administrador@example.test`, password
        });
        administrador.token = loginAdministrador.token;
        administrador.rol = 'administrador';
        const categorias = await peticion('GET', '/categorias');
        assert.ok(categorias.length, 'Se requiere al menos una categoría activa');
        const datosTaller = { nombre: etiqueta, categoria_ids: [categorias[0].id], direccion: 'QA', descripcion: 'Prueba seguimiento' };
        const creado = await peticion('POST', '/talleres', taller, datosTaller, 201);
        const tallerId = creado.id;
        const tallerB = (await peticion('POST', '/talleres', otroTaller, datosTaller, 201)).id;
        await peticion('GET', `/talleres/${tallerId}`);
        await peticion('GET', '/talleres/mios', taller);
        await peticion('PUT', `/talleres/${tallerId}`, taller, { ...datosTaller, nombre: `${etiqueta} editado` });
        const horarios = Array.from({ length: 7 }, (_, dia_semana) => ({ dia_semana, hora_inicio: '08:00', hora_fin: '18:00' }));
        await peticion('PUT', `/talleres/${tallerId}/horarios`, taller, { horarios });
        await peticion('GET', `/talleres/${tallerId}/horarios`, taller);
        for (const m of [mecanico, mecanicoB]) {
            await peticion('POST', `/talleres/${tallerId}/mecanicos`, taller, { mecanico_id: m.id }, 201);
            await peticion('PUT', `/talleres/${tallerId}/mecanicos/${m.id}/horarios`, taller, { horarios });
            await peticion('GET', `/talleres/${tallerId}/mecanicos/${m.id}/horarios`, taller);
        }
        await peticion('GET', `/talleres/${tallerId}/mecanicos`, taller);
        const vehiculo = { marca: 'Nissan', modelo: 'Versa QA', placas: 'QA005', anio: 2020, color: 'Azul' };
        await peticion('POST', '/vehiculos', cliente, vehiculo, 201);
        const vehiculoId = (await peticion('GET', '/vehiculos', cliente))[0].id;
        await peticion('GET', `/vehiculos/${vehiculoId}`, cliente);
        await peticion('PUT', `/vehiculos/${vehiculoId}`, cliente, { ...vehiculo, color: 'Blanco' });
        await peticion('GET', `/vehiculos/${vehiculoId}`, ajeno, undefined, 404);
        const consultarServicios = (actor = cliente, esperado = 200, id = vehiculoId) =>
            peticion('GET', `/vehiculos/${id}/historial`, actor, undefined, esperado);
        await consultarServicios(null, 401);
        await consultarServicios({ token: 'invalido' }, 401);
        await consultarServicios(ajeno, 404);
        await consultarServicios(taller, 403);
        await consultarServicios(mecanico, 403);
        await consultarServicios(cliente, 404, 2147483647);
        const sinServicios = await consultarServicios();
        assert.equal(sinServicios.vehiculo.id, vehiculoId);
        assert.equal(sinServicios.vehiculo.color, 'Blanco');
        assert.deepEqual(sinServicios.servicios, []);
        const fecha = new Date(); fecha.setDate(fecha.getDate() + 10);
        const dia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
        await peticion('GET', `/citas/disponibilidad?taller_id=${tallerId}&fecha=${dia}&tipo_cita=diagnostico`, cliente);
        const crearCita = async (hora) => (await peticion('POST', '/citas', cliente, {
            vehiculo_id: vehiculoId, taller_id: tallerId, tipo_cita: 'diagnostico', fecha: `${dia}T${hora}:00:00`
        }, 201)).id;
        const citaId = await crearCita('09');
        let serviciosVehiculo = await consultarServicios();
        assert.equal(serviciosVehiculo.servicios.length, 1);
        assert.equal(serviciosVehiculo.servicios[0].cita_id, citaId);
        assert.equal(serviciosVehiculo.servicios[0].mecanico, null);
        assert.deepEqual(serviciosVehiculo.servicios[0].historial, []);
        const segunda = await crearCita('11');
        serviciosVehiculo = await consultarServicios();
        assert.deepEqual(serviciosVehiculo.servicios.map((servicio) => servicio.cita_id), [segunda, citaId]);
        assert.ok(new Date(serviciosVehiculo.servicios[0].fecha) > new Date(serviciosVehiculo.servicios[1].fecha));
        const estado = (id, valor, esperado = 200, actor = taller) => peticion('PATCH', `/citas/${id}/estado`, actor, { estado: valor }, esperado);
        const asignar = (id, m) => peticion('PATCH', `/citas/${id}/mecanico`, taller, { mecanico_id: m.id });
        const confirmar = (id, m, esperado = 200) => peticion('PATCH', `/citas/${id}/confirmar-mecanico`, m, undefined, esperado);
        const avance = (id, m, body, esperado = 201) => peticion('POST', `/mecanicos/citas/${id}/historial`, m, body, esperado);
        const consultar = (id, actor = cliente, esperado = 200) => peticion('GET', `/citas/${id}/historial`, actor, undefined, esperado);
        const catalogo = await peticion('GET', '/mecanicos/estados-vehiculo', mecanico);
        assert.deepEqual(catalogo.map(e => e.nombre), ['Recibido', 'En diagnóstico', 'En reparación', 'En pruebas', 'Listo para entrega']);
        const [recibido, diagnostico, reparacion, pruebas, listo] = catalogo.map(e => e.id);
        const cuerpo = { estado_id: recibido };
        await consultar(citaId, null, 401);
        await consultar(citaId, { token: 'invalido' }, 401);
        await consultar(citaId, mecanico, 403);
        await consultar(citaId, taller, 403);
        await consultar(citaId, administrador, 403);
        await consultar(citaId, ajeno, 404);
        await avance(citaId, null, cuerpo, 401);
        for (const actor of [cliente, taller]) await avance(citaId, actor, cuerpo, 403);
        await peticion('GET', '/mecanicos/estados-vehiculo', cliente, undefined, 403);
        const vacio = await consultar(citaId);
        assert.equal(vacio.cita.resena, null);
        assert.equal(vacio.estado_actual, null); assert.deepEqual(vacio.historial, []); assert.equal(vacio.vehiculo.id, vehiculoId);
        assert.equal(vacio.cita.id, citaId);
        assert.equal(vacio.cita.estado, 'pendiente');
        assert.equal(vacio.cita.tipo_cita, 'diagnostico');
        assert.equal(vacio.cita.duracion_minutos, 60);
        assert.equal(vacio.cita.vehiculo.anio, vehiculo.anio);
        assert.equal(vacio.cita.vehiculo.color, 'Blanco');
        assert.equal(vacio.cita.taller.id, tallerId);
        assert.equal(vacio.cita.mecanico, null);
        assert.equal(vacio.cita.estado_actual, null);
        assert.deepEqual(vacio.cita.historial, []);
        await asignar(citaId, mecanico);
        const consultarMecanico = (actor = mecanico, esperado = 200) =>
            peticion('GET', '/mecanicos/citas/mias', actor, undefined, esperado);
        const sinAvancesMecanico = await consultarMecanico();
        assert.deepEqual(sinAvancesMecanico.map(c => c.id), [citaId]);
        assert.equal(sinAvancesMecanico[0].estado_vehiculo, null);
        assert.equal(sinAvancesMecanico[0].puede_actualizar_vehiculo, false);
        assert.deepEqual(await consultarMecanico(mecanicoB), []);
        await consultarMecanico(null, 401);
        await consultarMecanico(cliente, 403);
        serviciosVehiculo = await consultarServicios();
        assert.equal(serviciosVehiculo.servicios.find((servicio) => servicio.cita_id === citaId).mecanico.id, mecanico.id);
        assert.equal(serviciosVehiculo.servicios.find((servicio) => servicio.cita_id === segunda).mecanico, null);
        await avance(citaId, mecanico, cuerpo, 409);
        await confirmar(citaId, mecanico, 409);
        await estado(citaId, 'aceptada');
        assert.equal((await consultar(citaId)).cita.estado, 'aceptada');
        await avance(citaId, mecanico, cuerpo, 409);
        await estado(citaId, 'finalizada', 409);
        await confirmar(citaId, mecanico);
        await avance(citaId, mecanicoB, cuerpo, 404);
        await avance(2147483647, mecanico, cuerpo, 404);
        await estado(citaId, 'finalizada', 404, otroTaller);
        await estado(citaId, 'finalizada', 409);
        for (const comentario of [null, 12, {}, [], true, 'a'.repeat(1001)]) {
            await avance(citaId, mecanico, { estado_id: recibido, comentario }, 400);
        }
        for (const estado_id of [null, 0, -1, 1.5, '1', true, {}, 2147483647]) {
            await avance(citaId, mecanico, { estado_id }, 400);
        }
        // Simula una asociación obsoleta sólo en los datos creados por esta prueba.
        await db.query('UPDATE mecanicos_taller SET taller_id = ? WHERE mecanico_id = ?', [tallerB, mecanico.id]);
        await avance(citaId, mecanico, cuerpo, 404);
        const listadoDesvinculado = await peticion('GET', '/mecanicos/citas/mias', mecanico);
        assert.equal(listadoDesvinculado.find(c => c.id === citaId).puede_actualizar_vehiculo, false);
        await db.query('UPDATE mecanicos_taller SET taller_id = ? WHERE mecanico_id = ?', [tallerId, mecanico.id]);
        const primero = (await avance(citaId, mecanico, {
            estado_id: recibido, comentario: 'Vehículo recibido en el taller.',
            mecanico_id: mecanicoB.id, vehiculo_id: -1, cliente_id: ajeno.id, taller_id: tallerB, cita_id: segunda
        })).historial;
        assert.equal(primero.mecanico_id, mecanico.id); assert.equal(primero.vehiculo_id, vehiculoId); assert.equal(primero.cita_id, citaId);
        const segundo = (await avance(citaId, mecanico, { estado_id: diagnostico })).historial;
        assert.equal(segundo.comentario, null);
        await avance(citaId, mecanico, { estado_id: reparacion, comentario: 'Se inició el reemplazo de las balatas delanteras.' });
        await avance(citaId, mecanico, { estado_id: pruebas, comentario: 'a'.repeat(1000) });
        let historial = await consultar(citaId);
        assert.equal(historial.historial.length, 4); assert.deepEqual(historial.historial[0].estado, primero.estado);
        assert.equal(historial.historial[0].comentario, primero.comentario);
        assert.equal(new Set(historial.historial.map(h => h.id)).size, 4);
        assert.equal(historial.estado_actual.id, pruebas);
        for (let i = 1; i < historial.historial.length; i++) {
            const a = historial.historial[i - 1], b = historial.historial[i];
            assert.ok(a.fecha < b.fecha || (a.fecha === b.fecha && a.id < b.id));
        }
        // Una consulta nueva reproduce lo persistido; la recarga visual se verifica aparte.
        assert.deepEqual(await consultar(citaId), historial);
        serviciosVehiculo = await consultarServicios();
        const servicioConAvances = serviciosVehiculo.servicios.find((servicio) => servicio.cita_id === citaId);
        assert.equal(servicioConAvances.estado_actual.id, pruebas);
        assert.equal(servicioConAvances.historial.length, 4);
        assert.deepEqual(servicioConAvances.historial, historial.historial);
        assert.deepEqual((await consultar(segunda)).historial, []);
        const mias = await peticion('GET', '/mecanicos/citas/mias', mecanico);
        assert.equal(mias.find(c => c.id === citaId).estado_vehiculo.id, pruebas);
        assert.deepEqual(mias.map(c => c.id), [citaId]);
        assert.equal(mias[0].puede_actualizar_vehiculo, true);
        assert.equal(mias[0].taller.id, tallerId);
        assert.equal(mias[0].cliente.id, cliente.id);
        assert.deepEqual(mias[0].vehiculo, { id: vehiculoId, marca: vehiculo.marca, modelo: vehiculo.modelo, placas: vehiculo.placas });
        assert.equal((await peticion('GET', '/citas/mias', cliente)).find(c => c.id === citaId).estado, 'aceptada');
        const consultarTaller = (actor = taller, esperado = 200) =>
            peticion('GET', `/talleres/${tallerId}/citas`, actor, undefined, esperado);
        const listadoTaller = await consultarTaller();
        assert.equal(listadoTaller.citas.length, 2);
        assert.equal(listadoTaller.citas.find(c => c.cita_id === segunda).estado_vehiculo, null);
        assert.equal(listadoTaller.citas.find(c => c.cita_id === citaId).estado_vehiculo.id, pruebas);
        assert.equal(listadoTaller.citas.find(c => c.cita_id === segunda).tiene_avances, false);
        assert.equal(listadoTaller.citas.find(c => c.cita_id === segunda).mecanico, null);
        assert.equal(listadoTaller.citas.find(c => c.cita_id === citaId).tiene_avances, true);
        const citaTaller = listadoTaller.citas.find(c => c.cita_id === citaId);
        assert.equal(citaTaller.cliente.id, cliente.id);
        assert.ok(citaTaller.cliente.nombre);
        assert.deepEqual(citaTaller.vehiculo, { id: vehiculoId, marca: vehiculo.marca, modelo: vehiculo.modelo, placas: vehiculo.placas });
        assert.equal(citaTaller.mecanico.id, mecanico.id);
        assert.ok(citaTaller.mecanico.nombre);
        assert.equal(citaTaller.confirmada_mecanico, true);
        assert.ok(citaTaller.fecha_confirmacion_mecanico);
        await consultarTaller(otroTaller, 404);
        await consultarTaller(cliente, 403);
        await consultarTaller(null, 401);
        await estado(citaId, 'finalizada', 409);
        // Reasignar conserva historial y exige la confirmación del nuevo mecánico.
        await asignar(citaId, mecanicoB);
        await avance(citaId, mecanico, cuerpo, 404);
        await avance(citaId, mecanicoB, cuerpo, 409);
        await confirmar(citaId, mecanicoB);
        const entrega = (await avance(citaId, mecanicoB, { estado_id: listo, comentario: 'Listo para recoger.' })).historial;
        const antesDeConsultar = (await db.query('SELECT * FROM historial_vehiculo WHERE cita_id = ? ORDER BY id', [citaId]))[0];
        const enTaller = (await consultarTaller()).citas.find(c => c.cita_id === citaId);
        const enMecanico = (await consultarMecanico(mecanicoB))[0];
        assert.deepEqual(enMecanico.estado_vehiculo, enTaller.estado_vehiculo);
        assert.equal(enMecanico.puede_actualizar_vehiculo, true);
        assert.deepEqual(await consultarMecanico(), []); // La reasignacion retira la cita del mecanico anterior.
        assert.equal(enTaller.estado, 'aceptada'); // No confundir progreso con finalización.
        assert.deepEqual(enTaller.estado_vehiculo, { ...entrega.estado, comentario: entrega.comentario, fecha: entrega.fecha });
        assert.deepEqual((await consultarTaller()).citas.find(c => c.cita_id === citaId), enTaller);
        assert.deepEqual((await db.query('SELECT * FROM historial_vehiculo WHERE cita_id = ? ORDER BY id', [citaId]))[0], antesDeConsultar);
        // Fechas empatadas: gana el ID más reciente, sin multiplicar las citas.
        await db.query('UPDATE historial_vehiculo SET fecha = ? WHERE cita_id = ?', [antesDeConsultar.at(-1).fecha, citaId]);
        try {
            const empate = await consultarTaller();
            assert.equal(empate.citas.length, 2);
            assert.deepEqual(empate.citas.find(c => c.cita_id === citaId), enTaller);
            assert.deepEqual(await consultarMecanico(mecanicoB), [enMecanico]);
            // La fecha manda sobre el ID: el registro mas antiguo por ID pasa a ser el ultimo.
            await db.query('UPDATE historial_vehiculo SET fecha = DATE_ADD(?, INTERVAL 1 DAY) WHERE id = ?',
                [antesDeConsultar.at(-1).fecha, primero.id]);
            const porFecha = (await consultarTaller()).citas;
            assert.equal(porFecha.length, 2);
            assert.deepEqual(porFecha.find(c => c.cita_id === citaId).estado_vehiculo, {
                ...primero.estado, comentario: primero.comentario,
                fecha: (await db.query('SELECT fecha FROM historial_vehiculo WHERE id = ?', [primero.id]))[0][0].fecha.toISOString()
            });
            assert.equal(porFecha.find(c => c.cita_id === segunda).tiene_avances, false);
            assert.deepEqual((await consultarMecanico(mecanicoB))[0].estado_vehiculo,
                porFecha.find(c => c.cita_id === citaId).estado_vehiculo);
            // TIMESTAMP admite NULL: aun sin fechas existe avance y desempata el ID.
            await db.query('UPDATE historial_vehiculo SET fecha = NULL WHERE cita_id = ?', [citaId]);
            const sinFechas = (await consultarTaller()).citas.find(c => c.cita_id === citaId);
            assert.equal(sinFechas.tiene_avances, true);
            assert.deepEqual(sinFechas.estado_vehiculo, { ...entrega.estado, comentario: entrega.comentario, fecha: null });
            assert.deepEqual((await consultarMecanico(mecanicoB))[0].estado_vehiculo, sinFechas.estado_vehiculo);
        } finally {
            for (const registro of antesDeConsultar) await db.query('UPDATE historial_vehiculo SET fecha = ? WHERE id = ?', [registro.fecha, registro.id]);
        }
        // Orden del listado: futuras ascendentes, pasadas descendentes, empate por ID.
        // Se alteran exclusivamente fixtures del MySQL efimero y se restauran al terminar.
        const fechasOriginales = (await db.query('SELECT id, fecha, mecanico_id FROM citas WHERE taller_id = ?', [tallerId]))[0];
        try {
            await db.query('UPDATE citas SET mecanico_id = ? WHERE id = ?', [mecanicoB.id, segunda]);
            for (const [diasPrimera, diasSegunda, orden] of [
                [2, 1, [segunda, citaId]],
                [-2, -1, [segunda, citaId]],
                [-1, 1, [segunda, citaId]],
                [1, -1, [citaId, segunda]],
                [1, 1, [citaId, segunda].sort((a, b) => a - b)]
            ]) {
                await db.query(`UPDATE citas SET fecha = DATE_ADD(CURDATE(), INTERVAL
                    (CASE WHEN id = ? THEN ? ELSE ? END) DAY) WHERE taller_id = ?`,
                [citaId, diasPrimera, diasSegunda, tallerId]);
                assert.deepEqual((await consultarTaller()).citas.map(c => c.cita_id), orden);
                assert.deepEqual((await consultarMecanico(mecanicoB)).map(c => c.id), orden);
            }
        } finally {
            for (const cita of fechasOriginales) await db.query('UPDATE citas SET fecha = ?, mecanico_id = ? WHERE id = ?', [cita.fecha, cita.mecanico_id, cita.id]);
        }
        await estado(citaId, 'finalizada');
        assert.equal((await consultarMecanico(mecanicoB))[0].puede_actualizar_vehiculo, false);
        await avance(citaId, mecanicoB, cuerpo, 409);
        await estado(citaId, 'aceptada', 409);
        historial = await consultar(citaId);
        assert.equal(historial.historial.length, 5); assert.equal(historial.estado_actual.id, listo);
        assert.equal(historial.estado_cita, 'finalizada');
        assert.equal(historial.cita.estado, 'finalizada');
        assert.equal(historial.cita.mecanico.id, mecanicoB.id);
        assert.equal(historial.cita.estado_actual.id, listo);
        assert.deepEqual(historial.cita.historial, historial.historial);
        await asignar(segunda, mecanico);
        await estado(segunda, 'aceptada');
        await confirmar(segunda, mecanico);
        await estado(segunda, 'finalizada', 409); // Listo en otra cita del mismo vehículo no basta.
        await avance(segunda, mecanico, cuerpo);
        await estado(segunda, 'cancelada', 409);
        const detalleConAvance = await consultar(segunda);
        assert.equal(detalleConAvance.historial.length, 1);
        assert.equal(detalleConAvance.cita.estado, 'aceptada');
        // Cierre terminal directo solo para liberar la afiliación del fixture QA después de probar el rechazo HTTP.
        await db.query("UPDATE citas SET estado = 'cancelada' WHERE id = ?", [segunda]);
        const tercera = await crearCita('13');
        await estado(tercera, 'cancelada');
        const detalleCancelado = await consultar(tercera);
        assert.equal(detalleCancelado.historial.length, 0);
        assert.equal(detalleCancelado.cita.estado, 'cancelada');
        // Dos avances concurrentes deben conservarse; cierre y avance comparten bloqueos.
        const concurrente = await crearCita('15');
        await asignar(concurrente, mecanico); await estado(concurrente, 'aceptada'); await confirmar(concurrente, mecanico);
        await Promise.all([avance(concurrente, mecanico, cuerpo), avance(concurrente, mecanico, { estado_id: diagnostico })]);
        assert.equal((await consultar(concurrente)).historial.length, 2);
        await avance(concurrente, mecanico, { estado_id: listo });
        const respuestas = await Promise.all([
            fetch(`${base}/citas/${concurrente}/estado`, { method: 'PATCH', headers: { Authorization: `Bearer ${taller.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'finalizada' }) }),
            fetch(`${base}/mecanicos/citas/${concurrente}/historial`, { method: 'POST', headers: { Authorization: `Bearer ${mecanico.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
        ]);
        assert.equal(respuestas[0].status, 200); assert.ok([201, 409].includes(respuestas[1].status));
        await avance(concurrente, mecanico, cuerpo, 409);
        await peticion('DELETE', `/talleres/${tallerId}/mecanicos/${mecanico.id}`, taller);
        await peticion('POST', `/talleres/${tallerId}/mecanicos`, taller, { mecanico_id: mecanico.id }, 201);
        await peticion('POST', '/vehiculos', cliente, { ...vehiculo, placas: 'QA-BORRAR' }, 201);
        const descartable = (await peticion('GET', '/vehiculos', cliente)).find(v => v.placas === 'QA-BORRAR');
        await peticion('DELETE', `/vehiculos/${descartable.id}`, cliente);
        const [[conteo]] = await db.query('SELECT COUNT(*) AS total FROM historial_vehiculo WHERE cita_id = ?', [citaId]);
        assert.equal(conteo.total, 5);
        // Evidencias: misma infraestructura, API real y directorio exclusivo del runner.
        const citaFotos = await crearCita('17');
        await peticion('PUT', `/talleres/${tallerId}/mecanicos/${mecanico.id}/horarios`, taller, { horarios });
        await asignar(citaFotos, mecanico);
        const muestras = await Promise.all([['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']].map(async ([ext, type]) => ({
            bytes: await fs.readFile(path.join(__dirname, 'fixtures/evidencias', `muestra.${ext}`)), type, name: `muestra.${ext}`
        })));
        const foto = muestras[0];
        const instantanea = async () => ({
            historial: (await db.query('SELECT COUNT(*) AS n FROM historial_vehiculo'))[0][0].n,
            evidencias: (await db.query('SELECT COUNT(*) AS n FROM evidencias'))[0][0].n,
            archivos: (await fs.readdir(archivos.directorio)).sort()
        });
        const subir = async (files, actor = mecanico, esperado = 201, extras = {}, cita = citaFotos) => {
            const antes = await instantanea();
            const form = new FormData();
            form.append('estado_id', String(recibido));
            form.append('comentario', 'Evidencias de reparación');
            for (const [key, value] of Object.entries(extras)) form.append(key, value);
            files.forEach((file) => form.append('imagenes', new Blob([file.bytes], { type: file.type }), file.name));
            const response = await fetch(`${base}/mecanicos/citas/${cita}/historial`, {
                method: 'POST', headers: actor ? { Authorization: `Bearer ${actor.token}` } : {}, body: form, signal: AbortSignal.timeout(15000)
            });
            const data = await response.json();
            assert.equal(response.status, esperado, JSON.stringify(data));
            comprobaciones++;
            if (esperado !== 201) assert.deepEqual(await instantanea(), antes, 'Rechazo dejó historial, evidencias o archivos');
            return data.historial;
        };
        await subir([foto], mecanico, 409); // Pendiente.
        await estado(citaFotos, 'aceptada');
        await subir([foto], mecanico, 409); // Sin confirmar.
        await confirmar(citaFotos, mecanico);
        await subir([foto], null, 401);
        await subir([foto], { token: 'invalido' }, 401);
        for (const actor of [cliente, taller]) await subir([foto], actor, 403);
        await subir([foto], mecanicoB, 404);
        await subir([foto], mecanico, 404, {}, 2147483647);
        await db.query('UPDATE mecanicos_taller SET taller_id = ? WHERE mecanico_id = ?', [tallerB, mecanico.id]);
        await subir([foto], mecanico, 404);
        await db.query('UPDATE mecanicos_taller SET taller_id = ? WHERE mecanico_id = ?', [tallerId, mecanico.id]);
        await db.query('UPDATE usuarios SET activo = 0 WHERE id = ?', [mecanico.id]);
        const tokenMecanicoRevocado = mecanico.token;
        await subir([foto], mecanico, 401);
        await db.query('UPDATE usuarios SET activo = 1 WHERE id = ?', [mecanico.id]);
        await subir([foto], mecanico, 401); // Reactivar no recupera un JWT revocado.
        const sesionMecanico = await peticion('POST', '/auth/login', null, {
            correo: `${etiqueta}-mecanico-a@example.test`, password
        });
        mecanico.token = sesionMecanico.token;
        assert.notEqual(mecanico.token, tokenMecanicoRevocado);
        for (const type of ['text/html', 'application/javascript', 'image/svg+xml', 'application/octet-stream']) {
            await subir([{ ...foto, type }], mecanico, 400);
        }
        await subir([{ ...foto, bytes: Buffer.from('<html>archivo falso</html>') }], mecanico, 400);
        await subir([{ ...foto, bytes: Buffer.alloc(0) }], mecanico, 400);
        await subir([{ ...foto, bytes: muestras[1].bytes }], mecanico, 400); // MIME JPEG, contenido PNG.
        await subir([foto, { ...foto, type: 'text/html' }], mecanico, 400); // Lote inválido completo.
        await subir([{ ...foto, bytes: Buffer.alloc(5 * 1024 * 1024 + 1) }], mecanico, 413);
        await subir(Array(6).fill(foto), mecanico, 400);
        const registrosFotos = [];
        for (const muestra of muestras) {
            const registro = await subir([muestra]);
            assert.equal(registro.evidencias.length, 1);
            registrosFotos.push(registro);
        }
        const lote = await subir([foto, muestras[1], muestras[2], foto, foto], mecanico, 201, {
            mecanico_id: mecanicoB.id, cita_id: segunda, historial_id: primero.id,
            ruta: '../fuera', nombre: 'elegido.html'
        });
        assert.equal(lote.evidencias.length, 5);
        assert.equal(lote.cita_id, citaFotos);
        assert.equal(lote.mecanico_id, mecanico.id);
        const conNombreHostil = await subir([{ ...foto, name: '../../archivo.html' }]);
        assert.equal(conNombreHostil.evidencias.length, 1);
        const [guardadas] = await db.query('SELECT e.* FROM evidencias e INNER JOIN historial_vehiculo h ON h.id = e.historial_id WHERE h.cita_id = ?', [citaFotos]);
        assert.ok(guardadas.every((e) => archivos.nombreValido.test(e.imagen)));
        assert.equal(new Set(guardadas.map((e) => e.imagen)).size, guardadas.length);
        const sinFotos = await subir([]);
        assert.deepEqual(sinFotos.evidencias, []);
        const consultaFotos = await consultar(citaFotos);
        assert.deepEqual((await consultar(citaFotos)), consultaFotos); // Nueva consulta, sin estado de memoria del cliente.
        assert.deepEqual(consultaFotos.cita.historial, consultaFotos.historial);
        assert.deepEqual(consultaFotos.cita.estado_actual, consultaFotos.estado_actual);
        for (const registro of [...registrosFotos, lote, conNombreHostil]) {
            assert.deepEqual(consultaFotos.historial.find((h) => h.id === registro.id).evidencias, registro.evidencias);
        }
        serviciosVehiculo = await consultarServicios();
        const servicioConFotos = serviciosVehiculo.servicios.find((servicio) => servicio.cita_id === citaFotos);
        assert.ok(servicioConFotos);
        for (const registro of [...registrosFotos, lote, conNombreHostil]) {
            assert.deepEqual(servicioConFotos.historial.find((h) => h.id === registro.id).evidencias, registro.evidencias);
        }
        assert.ok((await consultar(citaId)).historial.every((h) => h.evidencias.length === 0));
        await consultar(citaFotos, ajeno, 404);
        const descargar = async (ruta, actor, esperado) => {
            const response = await fetch(`${base}${ruta}`, { headers: actor ? { Authorization: `Bearer ${actor.token}` } : {} });
            assert.equal(response.status, esperado, ruta); comprobaciones++;
            if (esperado === 200) {
                assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
                assert.equal(response.headers.get('cache-control'), 'private, no-store');
            }
            return response;
        };
        for (let i = 0; i < muestras.length; i++) {
            const r = await descargar(registrosFotos[i].evidencias[0].imagen, cliente, 200);
            assert.equal(r.headers.get('content-type'), muestras[i].type);
            assert.deepEqual(Buffer.from(await r.arrayBuffer()), muestras[i].bytes);
        }
        const rutaFoto = registrosFotos[0].evidencias[0].imagen;
        await descargar(rutaFoto, null, 401);
        await descargar(rutaFoto, { token: 'invalido' }, 401);
        await descargar(rutaFoto, ajeno, 404);
        for (const actor of [mecanico, taller]) await descargar(rutaFoto, actor, 403);
        await descargar(rutaFoto.replace(`/historial/${registrosFotos[0].id}/`, `/historial/${primero.id}/`), cliente, 404);
        await descargar(rutaFoto.replace(`/citas/${citaFotos}/`, `/citas/${citaId}/`), cliente, 404);
        await descargar(rutaFoto.replace(/\d+$/, '2147483647'), cliente, 404);
        const [rutaGuardada] = await db.query('SELECT imagen FROM evidencias WHERE id = ?', [registrosFotos[0].evidencias[0].id]);
        await db.query('UPDATE evidencias SET imagen = ? WHERE id = ?', ['../package.json', registrosFotos[0].evidencias[0].id]);
        await descargar(rutaFoto, cliente, 404);
        await db.query('UPDATE evidencias SET imagen = ? WHERE id = ?', [rutaGuardada[0].imagen, registrosFotos[0].evidencias[0].id]);
        const publica = await fetch(`${base.replace(/\/api$/, '')}/uploads/evidencias/${rutaGuardada[0].imagen}`);
        assert.equal(publica.status, 404); comprobaciones++;
        // Error de la segunda inserción: rollback del historial y del lote, limpieza de ambos archivos.
        const guardarOriginal = archivos.guardar;
        archivos.guardar = async (connection, ...args) => {
            let insertadas = 0;
            // Provocar una FK inválida real en la segunda inserción, sin privilegios de administrador.
            const conexionConFallo = { query: (sql, valores) => connection.query(sql,
                ++insertadas === 2 ? [-1, valores[1]] : valores) };
            return guardarOriginal(conexionConFallo, ...args);
        };
        try { await subir([foto, foto], mecanico, 500); }
        finally { archivos.guardar = guardarOriginal; }
        // Fallo de disco después de crear el segundo archivo: también debe retirarse.
        const abrirOriginal = fs.open;
        let abiertos = 0;
        fs.open = async (...args) => {
            const handle = await abrirOriginal(...args);
            if (++abiertos === 2) handle.writeFile = async () => { throw Object.assign(new Error('Fallo QA de disco'), { code: 'ENOSPC' }); };
            return handle;
        };
        try { await subir([foto, foto], mecanico, 500); }
        finally { fs.open = abrirOriginal; }
        await estado(citaFotos, 'cancelada', 409);
        const citaCancelada = await crearCita('10');
        await asignar(citaCancelada, mecanico);
        await estado(citaCancelada, 'aceptada');
        await confirmar(citaCancelada, mecanico);
        await estado(citaCancelada, 'cancelada');
        await subir([foto], mecanico, 409, {}, citaCancelada);
        await subir([foto], mecanicoB, 409, {}, citaId); // Cita finalizada y asignada al segundo mecánico.
        assert.deepEqual(await consultar(citaFotos), {
            ...consultaFotos,
            estado_cita: 'aceptada',
            cita: { ...consultaFotos.cita, estado: 'aceptada' }
        });
        console.log('OK evidencias: formatos, límites, propiedad, contenido, lote atómico, persistencia y limpieza ante fallos.');
        console.log(`OK: ${comprobaciones} respuestas HTTP verificadas; aislamiento, validaciones, persistencia, concurrencia y regresión.`);
    } finally {
        // Sólo IDs de las cuentas creadas por esta ejecución; no se borran datos previos.
        const [cuentasQA] = await db.query('SELECT id FROM usuarios WHERE correo LIKE ?', [`${etiqueta}-%@example.test`]);
        const ids = cuentasQA.map(u => u.id);
        if (ids.length) {
            await db.beginTransaction();
            try {
                const [fotosQA] = await db.query('SELECT e.imagen FROM evidencias e INNER JOIN historial_vehiculo h ON h.id = e.historial_id INNER JOIN citas c ON c.id = h.cita_id WHERE c.cliente_id IN (?)', [ids]);
                await db.query('DELETE e FROM evidencias e INNER JOIN historial_vehiculo h ON h.id = e.historial_id INNER JOIN citas c ON c.id = h.cita_id WHERE c.cliente_id IN (?)', [ids]);
                await db.query('DELETE h FROM historial_vehiculo h INNER JOIN citas c ON c.id = h.cita_id WHERE c.cliente_id IN (?)', [ids]);
                await db.query('DELETE FROM notificaciones WHERE usuario_id IN (?)', [ids]);
                await db.query('DELETE FROM citas WHERE cliente_id IN (?)', [ids]);
                await db.query('DELETE FROM vehiculos WHERE cliente_id IN (?)', [ids]);
                await db.query('DELETE FROM horarios WHERE mecanico_id IN (?)', [ids]);
                await db.query('DELETE FROM mecanicos_taller WHERE mecanico_id IN (?)', [ids]);
                await db.query('DELETE h FROM horarios_taller h INNER JOIN talleres t ON t.id = h.taller_id WHERE t.usuario_id IN (?)', [ids]);
                await db.query('DELETE tc FROM taller_categoria tc INNER JOIN talleres t ON t.id = tc.taller_id WHERE t.usuario_id IN (?)', [ids]);
                await db.query('DELETE FROM talleres WHERE usuario_id IN (?)', [ids]);
                await db.query('DELETE FROM usuarios WHERE id IN (?)', [ids]);
                await db.commit();
                await archivos.limpiar(fotosQA.map((foto) => foto.imagen));
            } catch (error) { await db.rollback(); throw error; }
        }
        const [citasDespues] = await db.query('SELECT * FROM citas ORDER BY id');
        const [historialDespues] = await db.query('SELECT * FROM historial_vehiculo ORDER BY id');
        assert.deepEqual(citasDespues, citasPrevias);
        assert.deepEqual(historialDespues, historialPrevio);
        console.log('Datos QA retirados; citas e historiales previos intactos.');
    }
}

module.exports = main;
if (require.main === module) {
    console.error('Usar node backend/tests/citas.horarios.integration.cjs --run --historial para garantizar aislamiento.');
    process.exitCode = 1;
}
