const router = require('express').Router();
const c = require('../controllers/dechargeController');
const wrap = require('../utils/wrap');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken);

router.get('/groupe/:id', wrap(c.detailGroupe));
router.post('/groupe/:id/signer', exigerRole('admin', 'scolarite'), wrap(c.signerGroupe));
router.put('/groupe/:id/signer', exigerRole('admin', 'scolarite'), wrap(c.modifierSignatureGroupe));
router.post('/groupe/:id/retour', exigerRole('admin', 'scolarite'), wrap(c.retournerGroupe));
router.get('/examen/:id', wrap(c.detail));
router.post('/examen/:id/signer', exigerRole('admin', 'scolarite'), wrap(c.signer));
router.put('/examen/:id/signer', exigerRole('admin', 'scolarite'), wrap(c.modifierSignature));
router.post('/examen/:id/retour', exigerRole('admin', 'scolarite'), wrap(c.retourner));

module.exports = router;