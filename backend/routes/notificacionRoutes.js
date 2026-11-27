const express = require('express');
const verificarToken = require('../middleware/authMiddleware');
const permitirRoles = require('../middleware/roleMiddleware');
const {
    obtenerNotificaciones,
    contarNoLeidas,
    marcarLeida,
    marcarTodasLeidas
} = require('../controllers/notificacionController');

const router = express.Router();
const destinatarios = permitirRoles('cliente', 'taller', 'mecanico');

router.use(verificarToken, destinatarios);
router.get('/no-leidas', contarNoLeidas);
router.get('/', obtenerNotificaciones);
router.patch('/leidas', marcarTodasLeidas);
router.patch('/:id/leida', marcarLeida);

module.exports = router;
