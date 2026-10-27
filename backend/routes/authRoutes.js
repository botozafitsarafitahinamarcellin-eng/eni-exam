const router = require('express').Router();
const auth = require('../controllers/authController');
const { verifierToken } = require('../middlewares/auth');
const wrap = require('../utils/wrap');

router.post('/login', auth.login);
router.get('/me', verifierToken, wrap(auth.moi));
router.put('/me', verifierToken, wrap(auth.modifierProfil));

module.exports = router;