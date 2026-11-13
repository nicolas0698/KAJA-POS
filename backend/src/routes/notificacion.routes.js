const express = require('express');
const authMiddleware = require('../middlewares/authMiddleware');
const { listar, contar, marcarLeida, marcarTodas, crear } = require('../controllers/notificacion.controller');

const router = express.Router();
router.use(authMiddleware);

router.get('/', listar);
router.get('/count', contar);
router.post('/', crear);
router.patch('/:id/leida', marcarLeida);
router.patch('/leer-todas', marcarTodas);

module.exports = router;
