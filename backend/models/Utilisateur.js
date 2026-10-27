const pool = require('../config/db');

const Utilisateur = {
  async trouverParId(id) {
    const r = await pool.query(
      `SELECT id, identifiant, nom_affiche AS nom, role, mot_de_passe_hash, photo_profil
       FROM utilisateurs WHERE id = $1`,
      [id]
    );
    return r.rows[0];
  },

  async trouverParIdentifiant(identifiant) {
    const r = await pool.query(
      `SELECT id, identifiant, mot_de_passe_hash, nom_affiche AS nom, role, photo_profil
       FROM utilisateurs WHERE identifiant = $1`,
      [identifiant]
    );
    return r.rows[0];
  },

  async creer({ identifiant, hash, nom, role }) {
    await pool.query(
      `INSERT INTO utilisateurs (identifiant, mot_de_passe_hash, nom_affiche, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (identifiant) DO NOTHING`,
      [identifiant, hash, nom, role]
    );
  },

  async modifierProfil(id, { identifiant, nom, hash, photo_profil }) {
    const r = await pool.query(
      `UPDATE utilisateurs
       SET identifiant = $1,
           nom_affiche = $2,
           photo_profil = COALESCE($4, photo_profil),
           mot_de_passe_hash = COALESCE($5, mot_de_passe_hash)
       WHERE id = $3
       RETURNING id, identifiant, nom_affiche AS nom, role, photo_profil`,
      [identifiant, nom, id, photo_profil || null, hash || null]
    );
    return r.rows[0];
  },
};

module.exports = Utilisateur;