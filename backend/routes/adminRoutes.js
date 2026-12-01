const express = require('express');
const verificarToken = require('../middleware/authMiddleware');
const permitirRoles = require('../middleware/roleMiddleware');
const admin = require('../controllers/adminController');
const tutorialFinanzas = require('../controllers/tutorialFinanzasController');
const tutorialPagos = require('../controllers/tutorialPagoController');

const router = express.Router();
router.use(verificarToken, permitirRoles('administrador'));

router.get('/usuarios', admin.listarUsuarios);
router.post('/usuarios', admin.crearUsuario);
router.get('/usuarios/:id', admin.detalleUsuario);
router.put('/usuarios/:id', admin.actualizarUsuario);
router.patch('/usuarios/:id/estado', admin.actualizarEstadoUsuario);
router.post('/usuarios/:id/restablecer-password', admin.restablecerPassword);

router.get('/talleres', admin.listarTalleres);
router.get('/talleres/:id', admin.detalleTaller);
router.put('/talleres/:id', admin.actualizarTaller);
router.patch('/talleres/:id/estado', admin.actualizarEstadoTaller);

router.get('/mecanicos', admin.listarMecanicos);

router.get('/tutoriales/finanzas', tutorialFinanzas.resumenAdmin);
router.post('/tutoriales/revisar-orden', tutorialPagos.revisarOrdenAdmin);
router.post('/tutoriales/conciliar', tutorialFinanzas.conciliar);
router.post('/tutoriales/liquidaciones', tutorialFinanzas.registrarLiquidacion);

module.exports = router;
