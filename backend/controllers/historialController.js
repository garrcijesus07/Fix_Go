const db = require('../config/db');
const archivos = require('../services/evidencias');
const notificaciones = require('../services/notificaciones');

const crearErrorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const estadosSeguimiento = ['Recibido', 'En diagnóstico', 'En reparación', 'En pruebas', 'Listo para entrega'];

exports.obtenerEstadosVehiculo = async (req, res) => {
    try {
        // No se presuponen IDs ni se eliminan posibles estados legados.
        const [estados] = await db.promise().query(
            `SELECT MIN(id) AS id, nombre FROM estados_vehiculo WHERE nombre IN (?)
             GROUP BY nombre ORDER BY FIELD(nombre, ?)`,
            [estadosSeguimiento, estadosSeguimiento]
        );
        return res.json(estados);
    } catch (error) {
        console.error('Error al consultar estados del vehículo:', error);
        return res.status(500).json({ mensaje: 'Error al consultar los estados del vehículo' });
    }
};

exports.registrarAvance = async (req, res) => {
    const citaId = Number(req.params.id);
    const mecanicoId = req.usuario.id;
    const { estado_id: estadoId, comentario } = req.body || {};
    if (!Number.isSafeInteger(citaId) || citaId <= 0 || !Number.isSafeInteger(estadoId) || estadoId <= 0) {
        return res.status(400).json({ mensaje: 'Cita y estado_id deben ser enteros positivos válidos' });
    }
    if (comentario !== undefined && (typeof comentario !== 'string' || comentario.length > 1000)) {
        return res.status(400).json({ mensaje: 'El comentario debe ser texto de hasta 1000 caracteres' });
    }

    let connection;
    let transaccionIniciada = false;
    const archivosCreados = [];
    try {
        connection = await db.promise().getConnection();
        const [referencias] = await connection.query(
            'SELECT taller_id, cliente_id FROM citas WHERE id = ? AND mecanico_id = ?', [citaId, mecanicoId]
        );
        if (!referencias.length) return res.status(404).json({ mensaje: 'Cita no encontrada' });
        const tallerId = referencias[0].taller_id;
        await connection.beginTransaction();
        transaccionIniciada = true;
        // Mismo orden que asignación, confirmación y desvinculación: taller, asociación, cita.
        const [talleres] = await connection.query('SELECT id, usuario_id FROM talleres WHERE id = ? FOR UPDATE', [tallerId]);
        if (!talleres.length) throw crearErrorHttp(404, 'Cita no encontrada');
        const [asociaciones] = await connection.query(
            `SELECT mt.id FROM mecanicos_taller mt INNER JOIN usuarios u ON u.id = mt.mecanico_id
             WHERE mt.taller_id = ? AND mt.mecanico_id = ? AND u.rol = 'mecanico' AND u.activo = 1 FOR UPDATE`,
            [tallerId, mecanicoId]
        );
        if (!asociaciones.length) throw crearErrorHttp(404, 'Cita no encontrada');
        const [citas] = await connection.query(
            `SELECT id, cliente_id, vehiculo_id, mecanico_id, estado, confirmada_mecanico
             FROM citas WHERE id = ? AND taller_id = ? FOR UPDATE`, [citaId, tallerId]
        );
        if (!citas.length || Number(citas[0].mecanico_id) !== Number(mecanicoId)) {
            throw crearErrorHttp(404, 'Cita no encontrada');
        }
        const cita = citas[0];
        if (cita.estado !== 'aceptada' || !cita.confirmada_mecanico) {
            throw crearErrorHttp(409, 'La cita debe estar aceptada y confirmada por el mecánico para registrar avances');
        }
        const [estados] = await connection.query('SELECT id, nombre FROM estados_vehiculo WHERE id = ?', [estadoId]);
        if (!estados.length) throw crearErrorHttp(400, 'Estado del vehículo no válido');
        const comentarioNormalizado = comentario?.trim() || null;
        const [resultado] = await connection.query(
            `INSERT INTO historial_vehiculo (cita_id, vehiculo_id, mecanico_id, estado_id, comentario)
             VALUES (?, ?, ?, ?, ?)`, [citaId, cita.vehiculo_id, mecanicoId, estadoId, comentarioNormalizado]
        );
        const [[registro]] = await connection.query('SELECT fecha FROM historial_vehiculo WHERE id = ?', [resultado.insertId]);
        const evidencias = await archivos.guardar(connection, citaId, resultado.insertId, req.files || [], archivosCreados);
        const textoEstado = estados[0].nombre;
        await notificaciones.insertar(connection, {
            usuario_id: cita.cliente_id, titulo: 'Avance de tu vehiculo',
            mensaje: `El estado de tu vehiculo cambio a ${textoEstado}.`,
            tipo: 'progreso_vehiculo_cliente', cita_id: citaId
        }, mecanicoId);
        await notificaciones.insertar(connection, {
            usuario_id: talleres[0].usuario_id, titulo: 'Nuevo avance de vehiculo',
            mensaje: `El mecanico registro el estado ${textoEstado} en una cita.`,
            tipo: 'progreso_vehiculo_taller', cita_id: citaId
        }, mecanicoId);
        await connection.commit();
        transaccionIniciada = false;
        return res.status(201).json({
            mensaje: 'Estado del vehículo actualizado correctamente',
            historial: {
                id: resultado.insertId, cita_id: citaId, vehiculo_id: cita.vehiculo_id,
                mecanico_id: cita.mecanico_id, estado: estados[0], comentario: comentarioNormalizado, fecha: registro.fecha,
                evidencias
            }
        });
    } catch (error) {
        if (connection && transaccionIniciada) {
            try { await connection.rollback(); } catch (errorRollback) {
                console.error('Error al revertir avance del vehículo:', errorRollback);
            }
        }
        try { if (transaccionIniciada) await archivos.limpiar(archivosCreados); } catch (errorLimpieza) {
            console.error('Error al limpiar evidencias de un avance fallido:', errorLimpieza);
        }
        if (error.status) return res.status(error.status).json({ mensaje: error.message });
        console.error('Error al registrar avance del vehículo:', error);
        return res.status(500).json({ mensaje: 'Error al registrar el avance del vehículo' });
    } finally {
        if (connection) connection.release();
    }
};

exports.obtenerHistorialCita = async (req, res) => {
    const citaId = Number(req.params.id);
    if (!Number.isSafeInteger(citaId) || citaId <= 0) {
        return res.status(400).json({ mensaje: 'Cita no válida' });
    }
    try {
        // El esquema local puede no tener aún la relación reseña-cita.
        // No asociar reseñas legadas por cliente/taller: no identifican un servicio.
        const [columnasResena] = await db.promise().query(
            `SELECT COLUMN_NAME FROM information_schema.columns
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND COLUMN_NAME = 'cita_id'`
        );
        const tieneResenaPorCita = columnasResena.length > 0;
        const camposResena = tieneResenaPorCita
            ? `r.id AS resena_id, r.calificacion AS resena_calificacion,
               r.comentario AS resena_comentario, r.fecha AS resena_fecha`
            : `NULL AS resena_id, NULL AS resena_calificacion,
               NULL AS resena_comentario, NULL AS resena_fecha`;
        // Una sola consulta conserva un estado_actual coherente con el historial devuelto.
        const [filas] = await db.promise().query(
            `SELECT c.id AS cita_id, c.estado AS estado_cita, c.fecha AS fecha_cita,
                    c.tipo_cita, c.descripcion_falla, c.duracion_minutos,
                    c.confirmada_mecanico,
                    v.id AS vehiculo_id, v.marca, v.modelo, v.anio, v.placas, v.color,
                    t.id AS taller_id, t.nombre AS taller_nombre,
                    t.direccion AS taller_direccion, t.telefono AS taller_telefono,
                    m.id AS mecanico_id, m.nombre AS mecanico_nombre,
                    h.id, h.comentario, h.fecha, e.id AS estado_id, e.nombre AS estado_nombre,
                    ${camposResena}
             FROM citas c INNER JOIN vehiculos v ON v.id = c.vehiculo_id
             INNER JOIN talleres t ON t.id = c.taller_id
             LEFT JOIN usuarios m ON m.id = c.mecanico_id
             LEFT JOIN historial_vehiculo h ON h.cita_id = c.id
             LEFT JOIN estados_vehiculo e ON e.id = h.estado_id
             ${tieneResenaPorCita ? 'LEFT JOIN resenas r ON r.cita_id = c.id' : ''}
             WHERE c.id = ? AND c.cliente_id = ? ORDER BY h.fecha ASC, h.id ASC`,
            [citaId, req.usuario.id]
        );
        if (!filas.length) return res.status(404).json({ mensaje: 'Cita no encontrada' });
        const cita = filas[0];
        const historial = filas.filter((fila) => fila.id !== null).map((fila) => ({
            id: fila.id, estado: { id: fila.estado_id, nombre: fila.estado_nombre },
            comentario: fila.comentario, fecha: fila.fecha, evidencias: []
        }));
        if (historial.length) {
            const [evidencias] = await db.promise().query(
                'SELECT id, historial_id FROM evidencias WHERE historial_id IN (?) ORDER BY id',
                [historial.map((registro) => registro.id)]
            );
            const porId = new Map(historial.map((registro) => [registro.id, registro]));
            for (const evidencia of evidencias) {
                porId.get(evidencia.historial_id).evidencias.push(archivos.representar(citaId, evidencia.historial_id, evidencia.id));
            }
        }
        const estadoActual = historial.at(-1)?.estado || null;
        const resena = cita.resena_id === null ? null : {
            id: cita.resena_id,
            cita_id: citaId,
            calificacion: cita.resena_calificacion,
            comentario: cita.resena_comentario,
            fecha: cita.resena_fecha
        };
        return res.json({
            cita_id: citaId, estado_cita: cita.estado_cita, fecha_cita: cita.fecha_cita,
            vehiculo: { id: cita.vehiculo_id, marca: cita.marca, modelo: cita.modelo, placas: cita.placas },
            estado_actual: estadoActual, historial,
            cita: {
                id: citaId,
                fecha: cita.fecha_cita,
                tipo_cita: cita.tipo_cita,
                descripcion_falla: cita.descripcion_falla,
                duracion_minutos: cita.duracion_minutos,
                estado: cita.estado_cita,
                confirmada_mecanico: Boolean(cita.confirmada_mecanico),
                vehiculo: {
                    id: cita.vehiculo_id, marca: cita.marca, modelo: cita.modelo,
                    anio: cita.anio, placas: cita.placas, color: cita.color
                },
                taller: {
                    id: cita.taller_id, nombre: cita.taller_nombre,
                    direccion: cita.taller_direccion, telefono: cita.taller_telefono
                },
                mecanico: cita.mecanico_id === null
                    ? null
                    : { id: cita.mecanico_id, nombre: cita.mecanico_nombre },
                estado_actual: estadoActual,
                historial,
                resena
            }
        });
    } catch (error) {
        console.error('Error al consultar historial de la cita:', error);
        return res.status(500).json({ mensaje: 'Error al consultar el historial de la cita' });
    }
};

exports.obtenerEvidencia = async (req, res) => {
    const ids = [req.params.id, req.params.historialId, req.params.evidenciaId].map(Number);
    if (ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) return res.status(400).json({ mensaje: 'Evidencia no válida' });
    try {
        const [filas] = await db.promise().query(
            `SELECT e.imagen FROM evidencias e
             INNER JOIN historial_vehiculo h ON h.id = e.historial_id
             INNER JOIN citas c ON c.id = h.cita_id AND c.vehiculo_id = h.vehiculo_id
             WHERE c.id = ? AND h.id = ? AND e.id = ? AND c.cliente_id = ?`, [...ids, req.usuario.id]
        );
        if (!filas.length || !archivos.nombreValido.test(filas[0].imagen)) return res.status(404).json({ mensaje: 'Evidencia no encontrada' });
        res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox" });
        return res.sendFile(filas[0].imagen, { root: archivos.directorio, dotfiles: 'deny', cacheControl: false }, (error) => {
            if (!error || res.headersSent || req.aborted) return;
            if (error.code !== 'ENOENT') console.error('Error al enviar evidencia:', error);
            res.status(error.code === 'ENOENT' ? 404 : 500).json({ mensaje: 'No fue posible obtener la evidencia' });
        });
    } catch (error) {
        console.error('Error al consultar evidencia:', error);
        return res.status(500).json({ mensaje: 'No fue posible obtener la evidencia' });
    }
};
