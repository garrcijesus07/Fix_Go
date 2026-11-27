const db = require('../config/db');

let valorCache;
let actualizadoEn = 0;
let consultaEnCurso;

const tieneColumnaCambioPassword = () => {
    if (valorCache !== undefined && Date.now() - actualizadoEn < 30000) {
        return Promise.resolve(valorCache);
    }
    if (consultaEnCurso) return consultaEnCurso;

    consultaEnCurso = db.promise().query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = 'usuarios'
           AND column_name = 'debe_cambiar_password' LIMIT 1`
    ).then(([rows]) => {
        valorCache = rows.length > 0;
        actualizadoEn = Date.now();
        return valorCache;
    }).finally(() => {
        consultaEnCurso = null;
    });

    return consultaEnCurso;
};

module.exports = { tieneColumnaCambioPassword };
