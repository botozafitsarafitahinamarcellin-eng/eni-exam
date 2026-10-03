const router = require('express').Router();
const c = require('../controllers/dechargeController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/examen/:id', wrap(c.detail));
router.post('/examen/:id/signer', exigerRole('scolarite'), wrap(c.signer));

module.exports = router;