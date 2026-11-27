const express = require('express');
const router = express.Router();

const verificarToken = require('../middleware/authMiddleware');
const recibirFotoPerfil = require('../middleware/perfilFotoMiddleware');
const limitarLogin = require('../middleware/loginRateLimit');
const {
    register, login, obtenerPerfil, actualizarPerfil, cambiarPassword,
    obtenerFotoPerfil, actualizarFotoPerfil, eliminarFotoPerfil
} = require('../controllers/authController');

router.post('/register', register);
router.post('/login', limitarLogin, login);
router.get('/perfil', verificarToken, obtenerPerfil);
router.put('/perfil', verificarToken, actualizarPerfil);
router.patch('/password', verificarToken, cambiarPassword);
router.get('/perfil/foto', verificarToken, obtenerFotoPerfil);
router.put('/perfil/foto', verificarToken, recibirFotoPerfil, actualizarFotoPerfil);
router.delete('/perfil/foto', verificarToken, eliminarFotoPerfil);

module.exports = router;
