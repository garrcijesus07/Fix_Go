const express = require('express');
const verificarToken = require('../middleware/authMiddleware');
const permitirRoles = require('../middleware/roleMiddleware');
const { obtenerCitasMecanico } = require('../controllers/citaController');
const { registrarAvance, obtenerEstadosVehiculo } = require('../controllers/historialController');
const recibirEvidencias = require('../middleware/evidenciasMiddleware');

const router = express.Router();

router.get('/citas/mias', verificarToken, permitirRoles('mecanico'), obtenerCitasMecanico);
router.get('/estados-vehiculo', verificarToken, permitirRoles('mecanico'), obtenerEstadosVehiculo);
router.post('/citas/:id/historial', verificarToken, permitirRoles('mecanico'), recibirEvidencias, registrarAvance);

module.exports = router;
