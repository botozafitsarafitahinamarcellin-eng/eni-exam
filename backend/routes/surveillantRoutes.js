const router = require('express').Router();
const c = require('../controllers/surveillantController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/', wrap(c.lister));
router.get('/:id', wrap(c.detail));
router.post('/', exigerRole('admin'), wrap(c.creer));
router.put('/:id', exigerRole('admin'), wrap(c.modifier));
router.delete('/:id', exigerRole('admin'), wrap(c.supprimer));

module.exports = router;