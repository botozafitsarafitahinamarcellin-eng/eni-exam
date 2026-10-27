const router = require('express').Router();
const c = require('../controllers/etudiantController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/', wrap(c.lister));
router.get('/empreintes', exigerRole('admin', 'scolarite'), wrap(c.empreintes));
router.get('/photos', exigerRole('admin'), wrap(c.photos));
router.get('/:id', wrap(c.detail));
router.post('/', exigerRole('admin'), wrap(c.creer));
router.put('/:id', exigerRole('admin'), wrap(c.modifier));
router.delete('/:id', exigerRole('admin'), wrap(c.supprimer));
router.post('/:id/enrolement', exigerRole('admin'), wrap(c.enroler));

module.exports = router;