const router = require('express').Router();
const c = require('../controllers/noteController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/examen/:id', wrap(c.feuille));
router.put('/examen/:id/etudiant/:etudiantId', exigerRole('scolarite'), wrap(c.saisir));
router.patch('/examen/:id/etapes', exigerRole('scolarite'), wrap(c.etapes));

module.exports = router;