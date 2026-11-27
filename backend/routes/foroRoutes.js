const express = require('express');
const verificarToken = require('../middleware/authMiddleware');
const {
    listarPublicaciones,
    obtenerPublicacion,
    crearPublicacion,
    editarPublicacion,
    eliminarPublicacion,
    agregarComentario,
    editarComentario,
    eliminarComentario
} = require('../controllers/foroController');

const router = express.Router();

router.use(verificarToken);
router.get('/publicaciones', listarPublicaciones);
router.post('/publicaciones', crearPublicacion);
router.get('/publicaciones/:id', obtenerPublicacion);
router.patch('/publicaciones/:id', editarPublicacion);
router.delete('/publicaciones/:id', eliminarPublicacion);
router.post('/publicaciones/:id/comentarios', agregarComentario);
router.patch('/comentarios/:id', editarComentario);
router.delete('/comentarios/:id', eliminarComentario);

module.exports = router;
