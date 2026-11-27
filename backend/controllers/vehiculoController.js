const db = require('../config/db');
const archivos = require('../services/evidencias');

// Obtener todos los vehículos del usuario autenticado
exports.obtenerVehiculos = (req, res) => {

    const cliente_id = req.usuario.id;

    db.query(
        `
        SELECT *
        FROM vehiculos
        WHERE cliente_id = ?
        `,
        [cliente_id],
        (err, result) => {

            if (err) {
                console.error('Error al obtener vehiculos:', err);
                return res.status(500).json({
                    mensaje: 'Error al obtener los vehiculos'
                });
            }

            res.json(result);

        }
    );

};

// Obtener vehículo por ID
exports.obtenerVehiculo = (req, res) => {

    const { id } = req.params;
    const cliente_id = req.usuario.id;

    db.query(
        'SELECT * FROM vehiculos WHERE id = ? AND cliente_id = ?',
        [id, cliente_id],
        (err, result) => {

            if (err) {
                console.error('Error al obtener el vehiculo:', err);
                return res.status(500).json({
                    mensaje: 'Error al obtener el vehiculo'
                });
            }

            if (result.length === 0) {

                return res.status(404).json({
                    mensaje: 'Vehículo no encontrado'
                });

            }

            res.json(result[0]);

        }
    );

};

// Obtener todas las citas y avances de un vehículo propiedad del cliente autenticado.
exports.obtenerHistorialVehiculo = async (req, res) => {
    const vehiculoId = Number(req.params.id);
    const clienteId = req.usuario.id;

    if (!Number.isSafeInteger(vehiculoId) || vehiculoId <= 0) {
        return res.status(404).json({
            mensaje: 'Vehículo no encontrado'
        });
    }

    try {
        const [vehiculos] = await db.promise().query(
            `SELECT id, marca, modelo, anio, placas, color
             FROM vehiculos
             WHERE id = ? AND cliente_id = ?`,
            [vehiculoId, clienteId]
        );

        if (!vehiculos.length) {
            return res.status(404).json({
                mensaje: 'Vehículo no encontrado'
            });
        }

        const [citas] = await db.promise().query(
            `SELECT c.id AS cita_id, c.fecha, c.tipo_cita, c.descripcion_falla,
                    c.duracion_minutos, c.estado, c.confirmada_mecanico,
                    t.id AS taller_id, t.nombre AS taller_nombre,
                    m.id AS mecanico_id, m.nombre AS mecanico_nombre
             FROM citas c
             INNER JOIN talleres t ON t.id = c.taller_id
             LEFT JOIN usuarios m ON m.id = c.mecanico_id
             WHERE c.vehiculo_id = ? AND c.cliente_id = ?
             ORDER BY c.fecha DESC, c.id DESC`,
            [vehiculoId, clienteId]
        );

        const servicios = citas.map((cita) => ({
            cita_id: cita.cita_id,
            fecha: cita.fecha,
            tipo_cita: cita.tipo_cita,
            descripcion_falla: cita.descripcion_falla,
            duracion_minutos: cita.duracion_minutos,
            estado: cita.estado,
            confirmada_mecanico: Boolean(cita.confirmada_mecanico),
            taller: { id: cita.taller_id, nombre: cita.taller_nombre },
            mecanico: cita.mecanico_id === null
                ? null
                : { id: cita.mecanico_id, nombre: cita.mecanico_nombre },
            estado_actual: null,
            historial: []
        }));

        if (!servicios.length) {
            return res.json({ vehiculo: vehiculos[0], servicios });
        }

        const idsCitas = servicios.map((servicio) => servicio.cita_id);
        const [historial] = await db.promise().query(
            `SELECT h.id, h.cita_id, h.comentario, h.fecha,
                    e.id AS estado_id, e.nombre AS estado_nombre
             FROM historial_vehiculo h
             INNER JOIN estados_vehiculo e ON e.id = h.estado_id
             WHERE h.cita_id IN (?) AND h.vehiculo_id = ?
             ORDER BY h.fecha ASC, h.id ASC`,
            [idsCitas, vehiculoId]
        );

        const serviciosPorCita = new Map(servicios.map((servicio) => [servicio.cita_id, servicio]));
        const avancesPorId = new Map();
        for (const fila of historial) {
            const servicio = serviciosPorCita.get(fila.cita_id);
            if (!servicio) continue;
            const avance = {
                id: fila.id,
                estado: { id: fila.estado_id, nombre: fila.estado_nombre },
                comentario: fila.comentario,
                fecha: fila.fecha,
                evidencias: []
            };
            servicio.historial.push(avance);
            servicio.estado_actual = avance.estado;
            avancesPorId.set(fila.id, { avance, citaId: fila.cita_id });
        }

        if (avancesPorId.size) {
            const [evidencias] = await db.promise().query(
                'SELECT id, historial_id FROM evidencias WHERE historial_id IN (?) ORDER BY id',
                [[...avancesPorId.keys()]]
            );
            for (const evidencia of evidencias) {
                const referencia = avancesPorId.get(evidencia.historial_id);
                if (referencia) {
                    referencia.avance.evidencias.push(
                        archivos.representar(referencia.citaId, evidencia.historial_id, evidencia.id)
                    );
                }
            }
        }

        return res.json({ vehiculo: vehiculos[0], servicios });
    } catch (error) {
        console.error('Error al obtener el historial del vehículo:', error);
        return res.status(500).json({
            mensaje: 'Error al obtener el historial del vehículo'
        });
    }
};

// Crear vehículo
exports.crearVehiculo = (req, res) => {

    const {
        marca,
        modelo,
        anio,
        placas,
        color
    } = req.body;

    const cliente_id = req.usuario.id;

    const sql = `
        INSERT INTO vehiculos
        (
            cliente_id,
            marca,
            modelo,
            anio,
            placas,
            color
        )
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            cliente_id,
            marca,
            modelo,
            anio,
            placas,
            color
        ],
        (err, result) => {

            if (err) {
                console.error('Error al crear el vehiculo:', err);
                return res.status(500).json({
                    mensaje: 'Error al registrar el vehiculo'
                });
            }

            res.status(201).json({
                mensaje: 'Vehículo registrado correctamente'
            });

        }
    );

};

// Actualizar vehículo
exports.actualizarVehiculo = (req, res) => {

    const { id } = req.params;
    const cliente_id = req.usuario.id;

    const {
        marca,
        modelo,
        anio,
        placas,
        color
    } = req.body;

    const sql = `
        UPDATE vehiculos
        SET
            marca = ?,
            modelo = ?,
            anio = ?,
            placas = ?,
            color = ?
        WHERE id = ? AND cliente_id = ?
    `;

    db.query(
        sql,
        [
            marca,
            modelo,
            anio,
            placas,
            color,
            id,
            cliente_id
        ],
        (err, result) => {

            if (err) {
                console.error('Error al actualizar el vehiculo:', err);
                return res.status(500).json({
                    mensaje: 'Error al actualizar el vehiculo'
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    mensaje: 'Vehiculo no encontrado'
                });
            }

            res.json({
                mensaje: 'Vehículo actualizado correctamente'
            });

        }
    );

};

// Eliminar vehículo
exports.eliminarVehiculo = (req, res) => {

    const { id } = req.params;
    const cliente_id = req.usuario.id;

    db.query(
        'DELETE FROM vehiculos WHERE id = ? AND cliente_id = ?',
        [id, cliente_id],
        (err, result) => {

            if (err) {
                console.error('Error al eliminar el vehiculo:', err);
                return res.status(500).json({
                    mensaje: 'Error al eliminar el vehiculo'
                });
            }

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    mensaje: 'Vehiculo no encontrado'
                });
            }

            res.json({
                mensaje: 'Vehículo eliminado correctamente'
            });

        }
    );

};
