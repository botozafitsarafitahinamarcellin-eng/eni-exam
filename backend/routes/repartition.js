const express = require('express');
const ctrl = require('../controllers/repartitionController');
const { verifierToken, exigerRole } = require('../middlewares/auth');

const router = express.Router();

router.get('/', ctrl.apercu);
router.post('/hasard', ctrl.repartir);
router.put('/salles/:id/surveillants', verifierToken, exigerRole('admin'), ctrl.choisirSurveillants);
router.get('/salles/:id/plan', ctrl.plan);
router.post('/salles/:id/plan/recalculer', ctrl.recalculer);
router.put('/salles/:id/colonnes', ctrl.colonnes);
router.put('/salles/:id/porte', ctrl.porte);

module.exports = router;