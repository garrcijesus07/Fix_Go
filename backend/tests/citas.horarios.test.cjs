// Sin MySQL, .env ni escrituras: node --test tests/citas.horarios.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const archivo = path.join(__dirname, '../controllers/citaController.js');
const codigo = fs.readFileSync(archivo, 'utf8');
const bloque = (hora_inicio = '09:00:00', hora_fin = '18:00:00') => ({ hora_inicio, hora_fin });
const cuerpo = (hora = '10:00', extra = {}) => ({
    taller_id: 7, vehiculo_id: 3, tipo_cita: 'diagnostico', fecha: `2030-01-07T${hora}`, ...extra
});

function preparar(opciones = {}) {
    const eventos = [];
    const errores = [];
    let ahora = new Date(2030, 0, 1).getTime();
    class Reloj extends Date {
        constructor(...args) { super(...(args.length ? args : [ahora])); }
    }
    const paso = (nombre) => {
        eventos.push({ nombre });
        if (opciones.fallar === nombre || (nombre === 'rollback' && opciones.fallaRollback)) {
            throw new Error(`Fallo simulado: ${nombre}`);
        }
    };
    const consultar = async (sql, parametros) => {
        const nombre = /FROM horarios_taller/.test(sql) ? 'horarios'
            : /FROM talleres/.test(sql) ? 'taller'
                : /FROM vehiculos/.test(sql) ? 'vehiculo'
                    : /INSERT INTO citas/.test(sql) ? 'insert'
                        : opciones.disponibilidad ? 'ocupadas'
                            : /AND taller_id/.test(sql) ? 'conflictoTaller' : 'conflictoVehiculo';
        paso(nombre);
        Object.assign(eventos.at(-1), { sql, parametros: Array.from(parametros) });
        if (nombre === 'horarios' && opciones.avanzarReloj) ahora = opciones.avanzarReloj;
        const resultados = {
            taller: opciones.sinTaller ? [] : [{ id: 7, activo: 1 }],
            vehiculo: opciones.vehiculoAjeno ? [] : [{ id: 3 }],
            horarios: opciones.horarios ?? [bloque()],
            conflictoTaller: opciones.conflictoTaller ? [{ id: 90 }] : [],
            conflictoVehiculo: opciones.conflictoVehiculo ? [{ id: 91 }] : [],
            ocupadas: opciones.ocupadas ?? [],
            insert: { insertId: 123 }
        };
        return [resultados[nombre]];
    };
    const conexion = {
        beginTransaction: async () => paso('begin'), query: consultar,
        commit: async () => paso('commit'), rollback: async () => paso('rollback'),
        release: () => paso('release')
    };
    const db = { promise: () => ({
        getConnection: async () => { paso('getConnection'); return conexion; },
        query: (...args) => {
            assert.equal(opciones.disponibilidad, true, 'Crear debe usar la conexion transaccional');
            return consultar(...args);
        }
    }) };
    const controlador = {};
    vm.runInNewContext(codigo, {
        exports: controlador, Date: Reloj,
        console: { error: (...args) => errores.push(args) },
        require: (nombre) => {
            if (nombre === '../config/db') return db;
            if (nombre === '../services/notificaciones') return { insertar: async () => false };
            assert.fail(`Dependencia inesperada: ${nombre}`);
        }
    }, { filename: archivo });
    const res = {
        statusCode: 200,
        status(valor) { this.statusCode = valor; return this; },
        json(valor) { this.body = JSON.parse(JSON.stringify(valor)); return this; }
    };
    return { controlador, res, eventos, errores };
}

async function crear(body = cuerpo(), opciones = {}) {
    const contexto = preparar(opciones);
    await contexto.controlador.crearCita({ body, usuario: { id: 11 } }, contexto.res);
    return contexto;
}

for (const [nombre, hora, extra, opciones, status] of [
    ['dentro del horario', '10:00', {}, {}, 201],
    ['apertura exacta', '09:00', {}, {}, 201],
    ['cierre exacto', '17:00', {}, {}, 201],
    ['inicio fuera de cuadricula permitido', '10:10', {}, {}, 201],
    ['reparacion de 120 minutos', '16:00', { tipo_cita: 'reparacion', descripcion_falla: 'Frenos' }, {}, 201],
    ['antes de apertura', '08:30', {}, {}, 400],
    ['despues de cierre', '18:30', {}, {}, 400],
    ['inicio al cierre', '18:00', {}, {}, 400],
    ['final posterior al cierre', '17:30', {}, {}, 400],
    ['reparacion excede cierre', '17:00', { tipo_cita: 'reparacion', descripcion_falla: 'Frenos' }, {}, 400],
    ['exceso de un segundo', '17:00:01', {}, {}, 400],
    ['apertura con segundos', '09:00:29', {}, { horarios: [bloque('09:00:30')] }, 400],
    ['limites exactos con segundos', '09:00:30', {}, { horarios: [bloque('09:00:30', '10:00:30')] }, 201],
    ['dia sin configuracion', '10:00', {}, { horarios: [] }, 400],
    ['dia cerrado (ausencia de bloques)', '10:00', {}, { horarios: [] }, 400],
    ['durante pausa', '14:00', {}, { horarios: [bloque('09:00:00', '13:00:00'), bloque('15:00:00')] }, 400],
    ['atraviesa pausa', '12:30', {}, { horarios: [bloque('09:00:00', '13:00:00'), bloque('15:00:00')] }, 400],
    ['segundo bloque valido', '15:00', {}, { horarios: [bloque('09:00:00', '13:00:00'), bloque('15:00:00')] }, 201],
    ['no fusiona bloques adyacentes', '12:30', {}, { horarios: [bloque('09:00:00', '13:00:00'), bloque('13:00:00')] }, 400],
    ['cruce de medianoche', '23:30', {}, { horarios: [bloque('22:00:00', '23:59:59')] }, 400],
    ['vehiculo ajeno', '10:00', {}, { vehiculoAjeno: true }, 404],
    ['taller inexistente', '10:00', {}, { sinTaller: true }, 404],
    ['conflicto taller', '10:00', {}, { conflictoTaller: true }, 409],
    ['conflicto vehiculo', '10:00', {}, { conflictoVehiculo: true }, 409]
]) {
    test(nombre, async () => {
        const { res, eventos } = await crear(cuerpo(hora, extra), opciones);
        assert.equal(res.statusCode, status, res.body.mensaje);
        const nombres = eventos.map(e => e.nombre);
        assert.equal(nombres.at(-1), 'release');
        assert.equal(nombres.includes('insert'), status === 201);
        assert.equal(nombres.includes('commit'), status === 201);
        assert.equal(nombres.includes('rollback'), status !== 201);
        if (status === 201) {
            assert.equal(res.body.duracion_minutos, extra.tipo_cita === 'reparacion' ? 120 : 60);
        }
    });
}

test('consulta bajo bloqueo y conserva identidad, duracion y consultas de conflictos', async () => {
    const { res, eventos } = await crear(cuerpo('10:00', {
        cliente_id: 999, duracion_minutos: 1, estado: 'aceptada', mecanico_id: 99
    }));
    assert.equal(res.statusCode, 201);
    assert.deepEqual(eventos.map(e => e.nombre), [
        'getConnection', 'begin', 'taller', 'vehiculo', 'horarios',
        'conflictoTaller', 'conflictoVehiculo', 'insert', 'commit', 'release'
    ]);
    const horario = eventos.find(e => e.nombre === 'horarios');
    assert.match(horario.sql, /FOR UPDATE/);
    assert.deepEqual(horario.parametros, [7, 1]);
    assert.deepEqual(eventos.find(e => e.nombre === 'vehiculo').parametros, [3, 11]);
    assert.deepEqual(eventos.find(e => e.nombre === 'insert').parametros,
        [11, 3, 7, '2030-01-07 10:00:00', 'diagnostico', null, 60]);
    for (const nombre of ['conflictoTaller', 'conflictoVehiculo']) {
        assert.match(eventos.find(e => e.nombre === nombre).sql, /estado IN \('pendiente', 'aceptada'\)/);
    }
    assert.equal(res.body.estado, 'pendiente');
    assert.equal(res.body.mecanico_id, null);
});

for (let dia = 0; dia < 7; dia++) {
    test(`dia semanal ${dia} sin conversion a UTC`, async () => {
        const fecha = `2030-01-${String(6 + dia).padStart(2, '0')}T00:30:00`;
        const { res, eventos } = await crear(cuerpo('', { fecha }), { horarios: [bloque('00:00:00', '03:00:00')] });
        assert.equal(res.statusCode, 201);
        assert.deepEqual(eventos.find(e => e.nombre === 'horarios').parametros, [7, dia]);
    });
}

for (const [nombre, extra] of [
    ['fecha imposible', { fecha: '2030-02-30T10:00' }],
    ['fecha pasada', { fecha: '2029-01-01T10:00' }],
    ['offset no admitido', { fecha: '2030-01-07T10:00:00Z' }],
    ['tipo invalido', { tipo_cita: 'otro' }],
    ['propiedad heredada constructor', { tipo_cita: 'constructor' }],
    ['propiedad heredada toString', { tipo_cita: 'toString' }],
    ['tipo no textual', { tipo_cita: ['diagnostico'] }],
    ['reparacion sin descripcion', { tipo_cita: 'reparacion' }],
    ['descripcion demasiado larga', { descripcion_falla: 'a'.repeat(2001) }],
    ['descripcion no textual', { descripcion_falla: 4 }],
    ['id invalido', { vehiculo_id: -1 }]
]) {
    test(nombre, async () => {
        const { res, eventos } = await crear(cuerpo('10:00', extra));
        assert.equal(res.statusCode, 400);
        assert.deepEqual(eventos, []);
    });
}

test('revalida fecha futura despues de esperar bloqueos', async () => {
    const { res, eventos } = await crear(cuerpo(), { avanzarReloj: new Date(2030, 0, 7, 10, 1).getTime() });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.mensaje, /futura/);
    assert.ok(!eventos.some(e => e.nombre === 'insert'));
    assert.deepEqual(eventos.slice(-2).map(e => e.nombre), ['rollback', 'release']);
});

for (const fallar of ['getConnection', 'begin', 'horarios', 'insert', 'commit']) {
    test(`fallo de ${fallar} no deja conexion abierta`, async () => {
        const { res, eventos, errores } = await crear(cuerpo(), { fallar });
        assert.equal(res.statusCode, 500);
        assert.ok(errores.length);
        assert.equal(eventos.some(e => e.nombre === 'release'), fallar !== 'getConnection');
        assert.equal(eventos.some(e => e.nombre === 'rollback'), !['getConnection', 'begin'].includes(fallar));
    });
}

test('libera la conexion incluso si rollback falla', async () => {
    const { res, eventos, errores } = await crear(cuerpo(), { fallar: 'horarios', fallaRollback: true });
    assert.equal(res.statusCode, 500);
    assert.equal(eventos.at(-1).nombre, 'release');
    assert.equal(errores.length, 2);
});

for (const [nombre, horarios, ocupadas, esperado] of [
    ['slots habituales conservan formato y paso', [bloque('09:00:00', '11:00:00')], [], ['09:00', '09:30', '10:00']],
    ['slots respetan segundos', [bloque('09:00:30', '11:00:30')], [], ['09:00:30', '09:30:30', '10:00:30']],
    ['dia cerrado sin slots', [], [], []],
    ['sin hueco para la duracion', [bloque('09:00:00', '09:59:59')], [], []],
    ['cita ocupada deja adyacencia', [bloque('09:00:00', '11:00:00')],
        [{ inicio: '2030-01-07 09:00:00', fin: '2030-01-07 10:00:00' }], ['10:00']]
]) {
    test(nombre, async () => {
        const { controlador, res } = preparar({ disponibilidad: true, horarios, ocupadas });
        await controlador.obtenerDisponibilidad({ usuario: { id: 11, rol: 'cliente' }, query: { taller_id: 7, fecha: '2030-01-07', tipo_cita: 'diagnostico' } }, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body.slots.map(s => s.inicio.slice(11)), esperado);
        for (const slot of res.body.slots) {
            const reserva = await crear(cuerpo('', { fecha: slot.inicio }), { horarios });
            assert.equal(reserva.res.statusCode, 201, 'Todo slot sin conflictos debe poder reservarse');
        }
    });
}
