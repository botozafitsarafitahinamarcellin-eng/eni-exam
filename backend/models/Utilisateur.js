const pool = require('../config/db');

const Utilisateur = {
  async trouverParIdentifiant(identifiant) {
    const r = await pool.query(
      'SELECT * FROM utilisateurs WHERE identifiant = $1',
      [identifiant]
    );
    return r.rows[0];
  },

  async creer({ identifiant, hash, nom, role }) {
    await pool.query(
      `INSERT INTO utilisateurs (identifiant, mot_de_passe_hash, nom, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (identifiant) DO NOTHING`,
      [identifiant, hash, nom, role]
    );
  },
};

module.exports = Utilisateur;