const pool = require('../config/db');

const MAX_CLASSES = 4; // classes par salle, de niveaux différents
const MAX_PAR_TABLE = 2; // étudiants d'une même classe sur une même table
const ESSAIS = 40; // tirages au hasard essayés, on garde le meilleur
const ORDRE = ['L1', 'L2', 'L3', 'M1', 'M2'];

const rangNiveau = (n) => {
  const i = ORDRE.indexOf(n);
  return i === -1 ? 99 : i;
};
const nomClasse = (c) => `${c.niveau} ${c.parcours} ${c.groupe}`;

// Mélange aléatoire (Fisher-Yates)
const melanger = (tab) => {
  const a = [...tab];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Tri des numéros d'étudiants : 3287 avant 3695, E2 avant E10
const parNumero = (a, b) =>
  String(a.matricule).localeCompare(String(b.matricule), 'fr', { numeric: true });

// Un tirage : on répartit les classes par tours.
// Tour 1 : chaque salle reçoit une classe. Tour 2 : chaque salle en reçoit une deuxième… (4 au maximum).
// Jamais deux classes du même niveau dans une salle.
function tirage(salles, aPlacer, etatInitial) {
  const etat = new Map([...etatInitial].map(([id, e]) => [id, { niveaux: new Set(e.niveaux), nb: e.nb }]));
  const restantes = [...aPlacer];
  const affectations = [];

  for (let tour = 1; tour <= MAX_CLASSES && restantes.length; tour++) {
    for (const s of melanger(salles)) {
      const e = etat.get(s.id);
      if (e.nb >= tour || !restantes.length) continue;

      const eligibles = restantes.filter(
        (c) => !e.niveaux.has(c.niveau) && c.effectif <= s.capacite * MAX_PAR_TABLE
      );
      if (!eligibles.length) continue;

      // on place d'abord les niveaux qui ont le plus de classes à loger (les plus difficiles)
      const comptes = new Map();
      restantes.forEach((c) => comptes.set(c.niveau, (comptes.get(c.niveau) || 0) + 1));
      const maxi = Math.max(...eligibles.map((c) => comptes.get(c.niveau)));
      const choix = eligibles.filter((c) => comptes.get(c.niveau) === maxi);
      const c = choix[Math.floor(Math.random() * choix.length)];

      restantes.splice(restantes.indexOf(c), 1);
      e.nb += 1;
      e.niveaux.add(c.niveau);
      affectations.push({ classe: c, salle: s });
    }
  }
  return { affectations, restantes, etat };
}

// Chaque classe remplit d'abord la place de gauche de toutes les tables,
// rangée par rangée, puis la place de droite avant de passer à la classe suivante.
async function placerSalle(client, salleId) {
  const s = (await client.query('SELECT id, nom, capacite FROM salles WHERE id = $1', [salleId])).rows[0];
  if (!s) return [];
  const tables = s.capacite;
  const ordreTables = Array.from({ length: tables }, (_, index) => index + 1);

  await client.query('DELETE FROM places WHERE salle_id = $1', [salleId]);

  const classes = (
    await client.query(
      `SELECT c.id, c.niveau, c.parcours, c.groupe
       FROM affectations a JOIN classes c ON c.id = a.classe_id
       WHERE a.salle_id = $1`,
      [salleId]
    )
  ).rows;

  const nonPlaces = [];
  const etudiantsParClasse = [];
  for (const c of classes) {
    const etudiants = (await client.query('SELECT id, matricule FROM etudiants WHERE classe_id = $1', [c.id])).rows.sort(
      parNumero
    );
    const maxi = tables * MAX_PAR_TABLE;
    if (etudiants.length > maxi) {
      nonPlaces.push({ salle: s.nom, classe: nomClasse(c), manque: etudiants.length - maxi });
    }
    etudiantsParClasse.push({ classe: c, etudiants: etudiants.slice(0, maxi) });
  }

  for (const { classe, etudiants } of etudiantsParClasse) {
    for (let rang = 1; rang <= MAX_PAR_TABLE; rang++) {
      for (let indexTable = 0; indexTable < ordreTables.length; indexTable++) {
        const numero = ordreTables[indexTable];
        const etudiant = etudiants[(rang - 1) * tables + indexTable];
        if (!etudiant) continue;

        await client.query(
          'INSERT INTO places (salle_id, classe_id, etudiant_id, numero, rang) VALUES ($1, $2, $3, $4, $5)',
          [salleId, classe.id, etudiant.id, numero, rang]
        );
      }
    }
  }
  return nonPlaces;
}

// Les surveillants d'une salle surveillent toutes les classes de cette salle :
// on recopie la liste dans les affectations (utilisées par le planning).
async function synchroniserSurveillants(client, salleId) {
  await client.query(
    `DELETE FROM affectation_surveillants
     WHERE affectation_id IN (SELECT id FROM affectations WHERE salle_id = $1)`,
    [salleId]
  );
  await client.query(
    `INSERT INTO affectation_surveillants (affectation_id, surveillant_id)
     SELECT a.id, ss.surveillant_id
     FROM affectations a
     JOIN salle_surveillants ss ON ss.salle_id = a.salle_id
     WHERE a.salle_id = $1
     ON CONFLICT DO NOTHING`,
    [salleId]
  );
}

const Repartition = {
  // Les salles de l'année avec leurs classes et leurs surveillants,
  // les classes sans salle et les surveillants pas encore affectés
  async apercu(anneeId) {
    const salles = (
      await pool.query(
        `SELECT s.id, s.nom, s.capacite, s.colonnes, s.porte,
                COALESCE(json_agg(json_build_object(
                  'id', c.id, 'niveau', c.niveau, 'parcours', c.parcours, 'groupe', c.groupe,
                  'effectif', (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = c.id)
                ) ORDER BY c.niveau, c.parcours, c.groupe) FILTER (WHERE c.id IS NOT NULL), '[]') AS classes,
                COALESCE((SELECT json_agg(json_build_object(
                            'id', sv.id, 'titre', sv.titre, 'nom', sv.nom,
                            'responsable_decharge', ss.responsable_decharge
                          ) ORDER BY sv.nom)
                          FROM salle_surveillants ss
                          JOIN surveillants sv ON sv.id = ss.surveillant_id
                          WHERE ss.salle_id = s.id), '[]'::json) AS surveillants
         FROM salles s
         LEFT JOIN affectations a ON a.salle_id = s.id
         LEFT JOIN classes c ON c.id = a.classe_id
         WHERE s.annee_id = $1
         GROUP BY s.id
         ORDER BY s.nom`,
        [anneeId]
      )
    ).rows;

    const sansSalle = (
      await pool.query(
        `SELECT c.id, c.niveau, c.parcours, c.groupe,
                (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = c.id) AS effectif
         FROM classes c
         LEFT JOIN affectations a ON a.classe_id = c.id
         WHERE c.annee_id = $1 AND a.id IS NULL
         ORDER BY c.niveau, c.parcours, c.groupe`,
        [anneeId]
      )
    ).rows;

    const surveillantsLibres = (
      await pool.query(
        `SELECT sv.id, sv.titre, sv.nom
         FROM surveillants sv
         WHERE sv.annee_id = $1
           AND NOT EXISTS (SELECT 1 FROM salle_surveillants ss WHERE ss.surveillant_id = sv.id)
         ORDER BY sv.nom`,
        [anneeId]
      )
    ).rows;

    return { salles, sansSalle, surveillantsLibres };
  },

  // Répartit au hasard les classes de l'année dans les salles de la même année.
  // tout = false : seulement les classes qui n'ont pas encore de salle
  // tout = true  : toutes les classes sont replacées
  async repartirHasard({ annee_id, tout = false } = {}) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const salles = (
        await client.query('SELECT id, nom, capacite FROM salles WHERE annee_id = $1', [annee_id])
      ).rows;
      const classes = (
        await client.query(
          `SELECT c.id, c.niveau, c.parcours, c.groupe,
                  (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = c.id) AS effectif,
                  a.id AS affectation_id, a.salle_id
           FROM classes c
           LEFT JOIN affectations a ON a.classe_id = c.id
           WHERE c.annee_id = $1`,
          [annee_id]
        )
      ).rows;

      // ce que contient déjà chaque salle (niveaux présents et nombre de classes)
      const etatInitial = new Map(salles.map((s) => [s.id, { niveaux: new Set(), nb: 0 }]));
      if (!tout) {
        classes
          .filter((c) => c.salle_id && etatInitial.has(c.salle_id))
          .forEach((c) => {
            const e = etatInitial.get(c.salle_id);
            e.niveaux.add(c.niveau);
            e.nb += 1;
          });
      }
      const aPlacer = tout ? classes : classes.filter((c) => !c.salle_id);

      // plusieurs tirages au hasard : on garde celui qui place le plus de classes
      let meilleur = null;
      for (let i = 0; i < ESSAIS; i++) {
        const essai = tirage(salles, aPlacer, etatInitial);
        if (!meilleur || essai.restantes.length < meilleur.restantes.length) meilleur = essai;
        if (!meilleur.restantes.length) break;
      }
      const { affectations, restantes, etat } = meilleur;

      const placees = [];
      for (const { classe: c, salle } of affectations) {
        if (c.affectation_id) {
          await client.query('UPDATE affectations SET salle_id = $1 WHERE id = $2', [salle.id, c.affectation_id]);
        } else {
          await client.query('INSERT INTO affectations (salle_id, classe_id) VALUES ($1, $2)', [salle.id, c.id]);
        }
        placees.push({ classe_id: c.id, classe: nomClasse(c), salle_id: salle.id, salle: salle.nom });
      }

      // classes qu'on n'a pas pu placer, avec la raison
      const maxSalle = Math.max(0, ...salles.map((s) => s.capacite * MAX_PAR_TABLE));
      const sansSalle = [];
      for (const c of restantes) {
        const grandes = salles.filter((s) => c.effectif <= s.capacite * MAX_PAR_TABLE);
        let raison;
        if (!salles.length) raison = 'aucune salle n’existe pour cette année';
        else if (!grandes.length) raison = `aucune salle assez grande (au plus ${maxSalle} étudiants)`;
        else {
          const libres = grandes.filter((s) => etat.get(s.id).nb < MAX_CLASSES);
          raison = libres.length
            ? `les salles assez grandes ont déjà une classe de niveau ${c.niveau}`
            : `les salles assez grandes ont déjà ${MAX_CLASSES} classes`;
        }
        sansSalle.push({ id: c.id, nom: nomClasse(c), effectif: c.effectif, raison });
        // en mode « tout », une classe qu'on ne sait plus placer perd son ancienne salle
        if (tout && c.affectation_id) {
          await client.query('DELETE FROM affectations WHERE id = $1', [c.affectation_id]);
        }
      }

      // plans des tables et surveillants des salles remis à jour
      const nonPlaces = [];
      await client.query('DELETE FROM places WHERE salle_id = ANY($1::int[])', [salles.map((s) => s.id)]);
      for (const s of salles) {
        nonPlaces.push(...(await placerSalle(client, s.id)));
        await synchroniserSurveillants(client, s.id);
      }

      await client.query('COMMIT');
      return { placees, sansSalle, nonPlaces };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async choisirSurveillants({ annee_id, salle_id, surveillant_ids, responsable_id }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const salle = await client.query(
        'SELECT id FROM salles WHERE id = $1 AND annee_id = $2 FOR UPDATE',
        [salle_id, annee_id]
      );
      if (!salle.rowCount) {
        const erreur = new Error('Salle introuvable pour cette année.');
        erreur.statut = 404;
        throw erreur;
      }

      const ids = [...new Set(surveillant_ids)];
      if (ids.length !== surveillant_ids.length) {
        const erreur = new Error('La liste contient des surveillants en double.');
        erreur.statut = 400;
        throw erreur;
      }
      if (responsable_id !== null && !ids.includes(responsable_id)) {
        const erreur = new Error('Le responsable de décharge doit faire partie des surveillants choisis.');
        erreur.statut = 400;
        throw erreur;
      }
      if (ids.length && responsable_id === null) {
        const erreur = new Error('Choisis un responsable de décharge pour cette salle.');
        erreur.statut = 400;
        throw erreur;
      }

      if (ids.length) {
        const valides = await client.query(
          `SELECT sv.id
           FROM surveillants sv
           WHERE sv.annee_id = $1
             AND sv.id = ANY($2::int[])
           FOR UPDATE`,
          [annee_id, ids]
        );
        if (valides.rowCount !== ids.length) {
          const erreur = new Error('Un surveillant choisi ne fait pas partie de cette année.');
          erreur.statut = 400;
          throw erreur;
        }
      }

      const sources = ids.length
        ? await client.query(
          `SELECT s.id, s.nom
           FROM salle_surveillants ss
           JOIN salles s ON s.id = ss.salle_id
           WHERE ss.surveillant_id = ANY($1::int[])
             AND ss.salle_id <> $2
           FOR UPDATE OF s`,
          [ids, salle_id]
        )
        : { rows: [] };
      const sallesSources = [...new Map(sources.rows.map((source) => [source.id, source])).values()];
      if (ids.length) {
        await client.query(
          'DELETE FROM salle_surveillants WHERE salle_id <> $1 AND surveillant_id = ANY($2::int[])',
          [salle_id, ids]
        );
      }
      await client.query('DELETE FROM salle_surveillants WHERE salle_id = $1', [salle_id]);
      for (const id of ids) {
        await client.query(
          `INSERT INTO salle_surveillants (salle_id, surveillant_id, responsable_decharge)
           VALUES ($1, $2, $3)`,
          [salle_id, id, id === responsable_id]
        );
      }
      for (const source of sallesSources) {
        await client.query(
          `UPDATE salle_surveillants
           SET responsable_decharge = TRUE
           WHERE salle_id = $1
             AND surveillant_id = (
               SELECT MIN(surveillant_id) FROM salle_surveillants WHERE salle_id = $1
             )
             AND NOT EXISTS (
               SELECT 1 FROM salle_surveillants
               WHERE salle_id = $1 AND responsable_decharge
             )`,
          [source.id]
        );
      }
      await synchroniserSurveillants(client, salle_id);
      for (const source of sallesSources) await synchroniserSurveillants(client, source.id);
      await client.query('COMMIT');
      return { salle_id, surveillant_ids: ids, responsable_id, salles_sources: sallesSources };
    } catch (erreur) {
      await client.query('ROLLBACK');
      throw erreur;
    } finally {
      client.release();
    }
  },

  // Plan d'une salle : ses classes, ses surveillants et la place (table et rang) de chaque étudiant
  async plan(salleId) {
    const salle = (
      await pool.query('SELECT id, nom, capacite, colonnes, porte, porte_x, porte_y FROM salles WHERE id = $1', [salleId])
    ).rows[0];
    if (!salle) return null;

    const classes = (
      await pool.query(
        `SELECT c.id, c.niveau, c.parcours, c.groupe,
                (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = c.id) AS effectif
         FROM affectations a JOIN classes c ON c.id = a.classe_id
         WHERE a.salle_id = $1`,
        [salleId]
      )
    ).rows.sort(
      (a, b) =>
        rangNiveau(a.niveau) - rangNiveau(b.niveau) || nomClasse(a).localeCompare(nomClasse(b), 'fr', { numeric: true })
    );

    const surveillants = (
      await pool.query(
        `SELECT sv.id, sv.nom, ss.responsable_decharge
         FROM salle_surveillants ss JOIN surveillants sv ON sv.id = ss.surveillant_id
         WHERE ss.salle_id = $1 ORDER BY sv.nom`,
        [salleId]
      )
    ).rows;

    const places = (
      await pool.query(
        `SELECT p.numero, p.rang, p.classe_id, e.matricule
         FROM places p JOIN etudiants e ON e.id = p.etudiant_id
         WHERE p.salle_id = $1
         ORDER BY p.numero, p.classe_id, p.rang`,
        [salleId]
      )
    ).rows;

    return { salle, classes, surveillants, places };
  },

  // Recalcule le plan d'une salle (par exemple après l'ajout d'étudiants)
  async recalculer(salleId) {
    const client = await pool.connect();
    let nonPlaces;
    try {
      await client.query('BEGIN');
      nonPlaces = await placerSalle(client, salleId);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    const plan = await Repartition.plan(salleId);
    return plan ? { ...plan, nonPlaces } : null;
  },

  async changerColonnes(salleId, colonnes) {
    await pool.query('UPDATE salles SET colonnes = $1 WHERE id = $2', [colonnes, salleId]);
  },

  async changerPorte(salleId, x, y) {
    await pool.query('UPDATE salles SET porte_x = $1, porte_y = $2 WHERE id = $3', [x, y, salleId]);
  },
};

module.exports = Repartition;