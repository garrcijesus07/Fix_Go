const tablaDisponible = async (conexion) => {
    const [filas] = await conexion.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = 'notificaciones' LIMIT 1`
    );
    return filas.length > 0;
};

const insertar = async (conexion, notificacion, actorId = null) => {
    const usuarioId = Number(notificacion.usuario_id);
    if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0 || usuarioId === Number(actorId)) return false;
    if (!(await tablaDisponible(conexion))) return false;
    await conexion.query(
        `INSERT INTO notificaciones (usuario_id, titulo, mensaje, tipo, cita_id)
         VALUES (?, ?, ?, ?, ?)`,
        [usuarioId, notificacion.titulo, notificacion.mensaje, notificacion.tipo,
            notificacion.cita_id ?? null]
    );
    return true;
};

module.exports = { tablaDisponible, insertar };
