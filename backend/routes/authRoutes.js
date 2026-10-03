const router = require('express').Router();
const auth = require('../controllers/authController');
const { verifierToken } = require('../middlewares/auth');

router.post('/login', auth.login);
router.get('/me', verifierToken, auth.moi);

module.exports = router;