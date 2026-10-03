const router = require('express').Router();
const c = require('../controllers/salleController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

// Affectations (déclarées avant /:id pour ne pas être prises pour un identifiant)
router.get('/affectations', wrap(c.listerAffectations));
router.post('/affectations', exigerRole('admin'), wrap(c.creerAffectation));
router.put('/affectations/:id', exigerRole('admin'), wrap(c.modifierAffectation));
router.delete('/affectations/:id', exigerRole('admin'), wrap(c.supprimerAffectation));

// Salles
router.get('/', wrap(c.lister));
router.get('/:id', wrap(c.detail));
router.post('/', exigerRole('admin'), wrap(c.creer));
router.put('/:id', exigerRole('admin'), wrap(c.modifier));
router.delete('/:id', exigerRole('admin'), wrap(c.supprimer));

module.exports = router;