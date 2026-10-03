require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('./config/db');
const Utilisateur = require('./models/Utilisateur');

const comptes = [
  { identifiant: 'admin', mdp: 'admin123', nom: 'Administrateur', role: 'admin' },
  { identifiant: 'scolarite', mdp: 'scolarite123', nom: 'Agent de scolarité', role: 'scolarite' },
];

(async () => {
  for (const c of comptes) {
    const hash = await bcrypt.hash(c.mdp, 10);
    await Utilisateur.creer({ identifiant: c.identifiant, hash, nom: c.nom, role: c.role });
    console.log('Compte prêt :', c.identifiant);
  }
  await pool.end();
})();