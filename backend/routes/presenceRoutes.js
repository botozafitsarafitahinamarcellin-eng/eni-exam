const router = require('express').Router();
const c = require('../controllers/presenceController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/direct', exigerRole('admin'), wrap(c.direct));
router.get('/absents', exigerRole('admin'), wrap(c.absents));
router.get('/examen/:id', wrap(c.detailExamen));
router.post('/reconnaissance', exigerRole('admin'), wrap(c.reconnaissance));
router.put('/manuelle', exigerRole('admin'), wrap(c.manuelle));

module.exports = router;