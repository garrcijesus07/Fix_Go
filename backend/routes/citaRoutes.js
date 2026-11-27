const express = require('express');

const verificarToken = require('../middleware/authMiddleware');
const permitirRoles = require('../middleware/roleMiddleware');
const {
    crearCita,
    obtenerMisCitas,
    obtenerDisponibilidad,
    asignarMecanico,
    actualizarEstadoCita,
    confirmarCitaMecanico,
    reprogramarCita,
    cancelarCita
} = require('../controllers/citaController');

const router = express.Router();
const { obtenerHistorialCita, obtenerEvidencia } = require('../controllers/historialController');
const { crearResenaCita } = require('../controllers/resenaController');
const soloClientes = permitirRoles('cliente');
const soloTalleres = permitirRoles('taller');
const soloMecanicos = permitirRoles('mecanico');

router.get('/mias', verificarToken, soloClientes, obtenerMisCitas);
router.get('/:id/historial', verificarToken, soloClientes, obtenerHistorialCita);
router.get('/:id/historial/:historialId/evidencias/:evidenciaId', verificarToken, soloClientes, obtenerEvidencia);
router.post('/:id/resena', verificarToken, soloClientes, crearResenaCita);

router.get(
    '/disponibilidad',
    verificarToken,
    permitirRoles('cliente', 'taller'),
    obtenerDisponibilidad
);

router.post('/', verificarToken, soloClientes, crearCita);
router.patch('/:id/reprogramar', verificarToken, permitirRoles('cliente', 'taller'), reprogramarCita);
router.patch('/:id/cancelar', verificarToken, permitirRoles('cliente', 'taller'), cancelarCita);
router.patch('/:id/mecanico', verificarToken, soloTalleres, asignarMecanico);
router.patch('/:id/estado', verificarToken, soloTalleres, actualizarEstadoCita);
router.patch('/:id/confirmar-mecanico', verificarToken, soloMecanicos, confirmarCitaMecanico);

module.exports = router;
