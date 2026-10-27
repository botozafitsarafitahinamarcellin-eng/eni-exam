import { useEffect, useState } from 'react';
import api from '../services/api';
import { formaterParcours, libelleParcours, PARCOURS_PAR_NIVEAU } from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';

/* ---------- Constantes ---------- */

const ONGLETS = [
  ['etudiants', 'Étudiants'],
  ['matieres', 'Matières'],
  ['salles', 'Salles'],
  ['enseignants', 'Enseignants'],
  ['surveillants', 'Surveillants'],
];

const ENTETES = {
  etudiants: ['Nom', 'Matricule', 'Niveau', 'Parcours', 'Groupe', 'Enrôlement'],
  matieres: ['Intitulé', 'Niveau', 'Parcours', 'Évaluation'],
  salles: ['Salle', 'Capacité'],
  enseignants: ['Nom', 'Matière', 'Niveau', 'Parcours', 'Contact'],
  surveillants: ['Nom', 'Contact'],
};

const TITRE_FORMULAIRE = {
  etudiants: ['Ajouter un étudiant', 'Modifier l’étudiant'],
  matieres: ['Ajouter une matière', 'Modifier la matière'],
  salles: ['Ajouter une salle', 'Modifier la salle'],
  enseignants: ['Ajouter un enseignant', 'Modifier l’enseignant'],
  surveillants: ['Ajouter un surveillant', 'Modifier le surveillant'],
};

const NIVEAUX = Object.keys(PARCOURS_PAR_NIVEAU);
const GROUPES = ['G1', 'G2'];
const MODES = [
  ['nr', 'Normale + Rattrapage'],
  ['np', 'Normale + Projet'],
];
const SANS_CLASSE = ['salles', 'surveillants'];

/* ---------- Petits éléments ---------- */

const ICONES = {
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2"/>',
  close: '<path d="M18 6 6 18"/><path d="M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};

function Icone({ nom, taille = 24 }) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONES[nom] }}
    />
  );
}

function Champ({ label, children }) {
  return (
    <label className="f">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Saisie({ valeur, onChange, ...reste }) {
  return <input value={valeur} onChange={(e) => onChange(e.target.value)} {...reste} />;
}

function Choix({ valeur, onChange, options }) {
  return (
    <select value={valeur} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={v} value={v}>
            {formaterParcours(l)}
          </option>
        );
      })}
    </select>
  );
}

const libelleMatiere = (m) => `${m.intitule} · ${m.niveau} ${libelleParcours(m.parcours)}`;

/* ---------- Fenêtre modale générique ---------- */

function Modale({ onFermer, largeur = 440, enfants }) {
  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        style={{
          background: '#f1f4f9',
          borderRadius: 14,
          width: '100%',
          maxWidth: largeur,
          boxShadow: '0 20px 50px rgba(15,23,42,0.25)',
          position: 'relative',
          padding: 28,
        }}
      >
        {enfants}
      </div>
    </div>
  );
}

/* ---------- Fenêtre : ajout / modification ---------- */

function ModaleFormulaire({ onglet, edition, valeurs, changer, matieres, soumettre, fermer }) {
  const matiere = matieres.find((m) => String(m.id) === String(valeurs.matiere_id));
  const [titreAjout, titreModif] = TITRE_FORMULAIRE[onglet];

  return (
    <Modale largeur={520} onFermer={fermer} enfants={
      <>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer"
          style={{
            position: 'absolute', top: 14, right: 14, border: 0, background: 'transparent',
            cursor: 'pointer', color: '#c62828', padding: 6, borderRadius: 8,
          }}
        >
          <Icone nom="close" taille={18} />
        </button>

        <h3 style={{ margin: '0 0 18px', fontSize: 18 }}>{edition ? titreModif : titreAjout}</h3>

        <form className="form fgrid" onSubmit={soumettre}>
          {onglet === 'etudiants' && (
            <>
              <Champ label="Nom"><Saisie valeur={valeurs.nom} onChange={(v) => changer('nom', v)} /></Champ>
              <Champ label="Matricule"><Saisie valeur={valeurs.matricule} onChange={(v) => changer('matricule', v)} /></Champ>
              <Champ label="Niveau"><Choix valeur={valeurs.niveau} onChange={(v) => changer('niveau', v)} options={NIVEAUX} /></Champ>
              <Champ label="Parcours"><Choix valeur={valeurs.parcours} onChange={(v) => changer('parcours', v)} options={PARCOURS_PAR_NIVEAU[valeurs.niveau]} /></Champ>
              <Champ label="Groupe"><Choix valeur={valeurs.groupe} onChange={(v) => changer('groupe', v)} options={GROUPES} /></Champ>
            </>
          )}

          {onglet === 'matieres' && (
            <>
              <Champ label="Intitulé"><Saisie valeur={valeurs.intitule} onChange={(v) => changer('intitule', v)} /></Champ>
              <Champ label="Niveau"><Choix valeur={valeurs.niveau} onChange={(v) => changer('niveau', v)} options={NIVEAUX} /></Champ>
              <Champ label="Parcours"><Choix valeur={valeurs.parcours} onChange={(v) => changer('parcours', v)} options={PARCOURS_PAR_NIVEAU[valeurs.niveau]} /></Champ>
              <Champ label="Évaluation"><Choix valeur={valeurs.mode_evaluation} onChange={(v) => changer('mode_evaluation', v)} options={MODES} /></Champ>
            </>
          )}

          {onglet === 'salles' && (
            <>
              <Champ label="Salle"><Saisie valeur={valeurs.nom} onChange={(v) => changer('nom', v)} /></Champ>
              <Champ label="Capacité"><Saisie type="number" min="1" valeur={valeurs.capacite} onChange={(v) => changer('capacite', v)} /></Champ>
            </>
          )}

          {onglet === 'enseignants' && (
            <>
              <Champ label="Nom"><Saisie valeur={valeurs.nom} onChange={(v) => changer('nom', v)} /></Champ>
              <Champ label="Matière">
                <Choix
                  valeur={valeurs.matiere_id}
                  onChange={(v) => changer('matiere_id', v)}
                  options={matieres.map((m) => [String(m.id), libelleMatiere(m)])}
                />
              </Champ>
              <Champ label="Niveau · Parcours (automatique)">
                <div className="auto">{matiere ? `${matiere.niveau} · ${libelleParcours(matiere.parcours)}` : '—'}</div>
              </Champ>
              <Champ label="Contact"><Saisie valeur={valeurs.contact} onChange={(v) => changer('contact', v)} /></Champ>
            </>
          )}

          {onglet === 'surveillants' && (
            <>
              <Champ label="Nom"><Saisie valeur={valeurs.nom} onChange={(v) => changer('nom', v)} /></Champ>
              <Champ label="Contact"><Saisie valeur={valeurs.contact} onChange={(v) => changer('contact', v)} /></Champ>
            </>
          )}

          <div className="act">
            <button className="btn" type="submit">Enregistrer</button>
            <button className="btn g" type="button" onClick={fermer}>Annuler</button>
          </div>
        </form>
      </>
    } />
  );
}

/* ---------- Fenêtre : confirmation de succès ---------- */

function ModaleSucces({ message, fermer }) {
  return (
    <Modale largeur={380} onFermer={fermer} enfants={
      <div style={{ textAlign: 'center' }}>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer"
          style={{
            position: 'absolute', top: 14, right: 14, border: 0, background: 'transparent',
            cursor: 'pointer', color: '#94a3b8', padding: 6, borderRadius: 8,
          }}
        >
          <Icone nom="close" taille={18} />
        </button>

        <div
          style={{
            width: 64, height: 64, borderRadius: '50%', background: 'rgba(31, 138, 87, 0.09)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '4px auto 18px', color: '#1f8a57',
          }}
        >
          <Icone nom="check" taille={30} />
        </div>

        <h3 style={{ margin: '0 0 8px', fontSize: 19 }}>Enregistré !</h3>
        <p style={{ margin: '0 0 22px', color: '#64748b', fontSize: 14 }}>{message}</p>

        <button
          className="btn"
          type="button"
          onClick={fermer}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          Parfait !
        </button>
      </div>
    } />
  );
}

/* ---------- Page ---------- */

export default function Referentiels() {
  const [onglet, setOnglet] = useState('etudiants');
  const [classe, setClasse] = useState({ niveau: 'L3', parcours: 'IG', groupe: 'G1' });
  const [recherches, setRecherches] = usePersistedState('referentiels-recherche-onglets', {});
  const recherche = recherches[onglet] || '';
  usePageSearch((query) => setRecherches((actuelles) => ({ ...actuelles, [onglet]: query })));
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState('');
  const [formulaire, setFormulaire] = useState(null);
  const [message, setMessage] = useState(null);
  const [succes, setSucces] = useState(null); // texte affiché dans la fenêtre de succès, ou null

  async function charger() {
    try {
      const [e, m, s, en, su] = await Promise.all([
        api.get('/etudiants'),
        api.get('/matieres'),
        api.get('/salles'),
        api.get('/enseignants'),
        api.get('/surveillants'),
      ]);
      setD({
        etudiants: e.data,
        matieres: m.data,
        salles: s.data,
        enseignants: en.data,
        surveillants: su.data,
      });
    } catch {
      setErreur('Impossible de charger les données.');
    }
  }

  useEffect(() => {
    charger();
  }, []);

  function notifier(texte, type = 'ok') {
    setMessage({ texte, type });
    setTimeout(() => setMessage(null), 3500);
  }

  function changerOnglet(k) {
    setOnglet(k);
    setFormulaire(null);
  }

  function changerRecherche(valeur) {
    setRecherches((actuelles) => ({ ...actuelles, [onglet]: valeur }));
  }

  function changerClasse(champ, valeur) {
    setClasse((c) => {
      const suite = { ...c, [champ]: valeur };
      if (champ === 'niveau' && !PARCOURS_PAR_NIVEAU[valeur].includes(suite.parcours)) {
        suite.parcours = PARCOURS_PAR_NIVEAU[valeur][0];
      }
      return suite;
    });
  }

  function changerValeur(champ, valeur) {
    setFormulaire((f) => {
      const valeurs = { ...f.valeurs, [champ]: valeur };
      if (champ === 'niveau' && !PARCOURS_PAR_NIVEAU[valeur].includes(valeurs.parcours)) {
        valeurs.parcours = PARCOURS_PAR_NIVEAU[valeur][0];
      }
      return { ...f, valeurs };
    });
  }

  /* ----- Lignes affichées ----- */

  function construireLignes() {
    const { niveau, parcours, groupe } = classe;
    if (onglet === 'etudiants') {
      return d.etudiants
        .filter((e) => e.niveau === niveau && e.parcours === parcours && e.groupe === groupe)
        .map((e) => ({
          cle: `e${e.id}`,
          source: e,
          brut: [e.nom, e.matricule, e.niveau, e.parcours, e.groupe],
          cellules: [
            e.nom,
            e.matricule,
            e.niveau,
            e.parcours,
            e.groupe,
            <span key="b" className={`bd ${e.enrole ? 'ok' : 'warn'}`}>{e.enrole ? 'Enrôlé' : 'Non enrôlé'}</span>,
          ],
        }));
    }
    if (onglet === 'matieres') {
      return d.matieres
        .filter((m) => m.niveau === niveau && m.parcours === parcours)
        .map((m) => {
          const mode = m.mode_evaluation === 'np' ? 'Normale + Projet' : 'Normale + Rattrapage';
          return {
            cle: `m${m.id}`,
            source: m,
            brut: [m.intitule, m.niveau, m.parcours, mode],
            cellules: [m.intitule, m.niveau, m.parcours, mode],
          };
        });
    }
    if (onglet === 'enseignants') {
      return d.enseignants
        .flatMap((en) => en.matieres.map((m) => ({ en, m })))
        .filter(({ m }) => m.niveau === niveau && m.parcours === parcours)
        .map(({ en, m }) => ({
          cle: `n${en.id}-${m.id}`,
          source: { en, m },
          brut: [en.nom, m.intitule, m.niveau, m.parcours, en.contact || ''],
          cellules: [en.nom, m.intitule, m.niveau, m.parcours, en.contact || '—'],
        }));
    }
    if (onglet === 'salles') {
      return d.salles.map((s) => ({
        cle: `s${s.id}`,
        source: s,
        brut: [s.nom, String(s.capacite)],
        cellules: [s.nom, String(s.capacite)],
      }));
    }
    return d.surveillants.map((s) => ({
      cle: `u${s.id}`,
      source: s,
      brut: [s.nom, s.contact || ''],
      cellules: [s.nom, s.contact || '—'],
    }));
  }

  /* ----- Ouverture du formulaire (fenêtre modale) ----- */

  function ouvrir(ligne = null) {
    const s = ligne?.source;
    let valeurs;
    if (onglet === 'etudiants') {
      valeurs = s
        ? { nom: s.nom, matricule: s.matricule, niveau: s.niveau, parcours: s.parcours, groupe: s.groupe }
        : { nom: '', matricule: '', niveau: classe.niveau, parcours: classe.parcours, groupe: classe.groupe };
    } else if (onglet === 'matieres') {
      valeurs = s
        ? { intitule: s.intitule, niveau: s.niveau, parcours: s.parcours, mode_evaluation: s.mode_evaluation }
        : { intitule: '', niveau: classe.niveau, parcours: classe.parcours, mode_evaluation: 'nr' };
    } else if (onglet === 'salles') {
      valeurs = s ? { nom: s.nom, capacite: String(s.capacite) } : { nom: '', capacite: '' };
    } else if (onglet === 'enseignants') {
      const parDefaut =
        d.matieres.find((m) => m.niveau === classe.niveau && m.parcours === classe.parcours) || d.matieres[0];
      valeurs = s
        ? { nom: s.en.nom, matiere_id: String(s.m.id), contact: s.en.contact || '' }
        : { nom: '', matiere_id: parDefaut ? String(parDefaut.id) : '', contact: '' };
    } else {
      valeurs = s ? { nom: s.nom, contact: s.contact || '' } : { nom: '', contact: '' };
    }
    setFormulaire({ source: s || null, valeurs });
  }

  /* ----- Enregistrement ----- */

  async function enregistrer(e) {
    e.preventDefault();
    const v = formulaire.valeurs;
    const edition = formulaire.source;
    try {
      let libelleEnregistre = '';

      if (onglet === 'etudiants') {
        const corps = {
          nom: v.nom.trim(),
          matricule: v.matricule.trim(),
          niveau: v.niveau,
          parcours: v.parcours,
          groupe: v.groupe,
        };
        if (!corps.nom || !corps.matricule) return notifier('Remplissez tous les champs.', 'crit');
        if (edition) await api.put(`/etudiants/${edition.id}`, corps);
        else await api.post('/etudiants', corps);
        setClasse({ niveau: v.niveau, parcours: v.parcours, groupe: v.groupe });
        libelleEnregistre = `L’étudiant « ${corps.nom} » a bien été ${edition ? 'modifié' : 'ajouté'}.`;
      } else if (onglet === 'matieres') {
        const corps = {
          intitule: v.intitule.trim(),
          niveau: v.niveau,
          parcours: v.parcours,
          mode_evaluation: v.mode_evaluation,
        };
        if (!corps.intitule) return notifier('Remplissez tous les champs.', 'crit');
        if (edition) await api.put(`/matieres/${edition.id}`, corps);
        else await api.post('/matieres', corps);
        setClasse((c) => ({ ...c, niveau: v.niveau, parcours: v.parcours }));
        libelleEnregistre = `La matière « ${corps.intitule} » a bien été ${edition ? 'modifiée' : 'ajoutée'}.`;
      } else if (onglet === 'salles') {
        const corps = { nom: v.nom.trim(), capacite: Number(v.capacite) };
        if (!corps.nom || !(corps.capacite > 0)) return notifier('Indiquez un nom et une capacité.', 'crit');
        if (edition) await api.put(`/salles/${edition.id}`, corps);
        else await api.post('/salles', corps);
        libelleEnregistre = `La salle « ${corps.nom} » a bien été ${edition ? 'modifiée' : 'ajoutée'}.`;
      } else if (onglet === 'enseignants') {
        const nom = v.nom.trim();
        const matiereId = Number(v.matiere_id);
        const contact = v.contact.trim() || null;
        if (!nom) return notifier('Indiquez le nom.', 'crit');
        if (!matiereId) return notifier('Choisissez une matière.', 'crit');

        if (edition) {
          const { en, m } = edition;
          const ids = en.matieres.map((x) => (x.id === m.id ? matiereId : x.id));
          await api.put(`/enseignants/${en.id}`, { nom, contact, matieres: [...new Set(ids)] });
        } else {
          // Un enseignant qui existe déjà reçoit simplement une matière de plus
          const existant = d.enseignants.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
          if (existant) {
            const ids = [...new Set([...existant.matieres.map((x) => x.id), matiereId])];
            await api.put(`/enseignants/${existant.id}`, {
              nom: existant.nom,
              contact: contact ?? existant.contact,
              matieres: ids,
            });
          } else {
            await api.post('/enseignants', { nom, contact, matieres: [matiereId] });
          }
        }
        const choisie = d.matieres.find((x) => x.id === matiereId);
        if (choisie) setClasse((c) => ({ ...c, niveau: choisie.niveau, parcours: choisie.parcours }));
        libelleEnregistre = `L’enseignant « ${nom} » a bien été ${edition ? 'modifié' : 'ajouté'}.`;
      } else {
        const corps = { nom: v.nom.trim(), contact: v.contact.trim() || null };
        if (!corps.nom) return notifier('Indiquez le nom.', 'crit');
        if (edition) await api.put(`/surveillants/${edition.id}`, corps);
        else await api.post('/surveillants', corps);
        libelleEnregistre = `Le surveillant « ${corps.nom} » a bien été ${edition ? 'modifié' : 'ajouté'}.`;
      }

      await charger();
      setFormulaire(null);      // ferme la fenêtre d'ajout/modification
      setSucces(libelleEnregistre); // ouvre la fenêtre de confirmation
    } catch (err) {
      notifier(err.response?.data?.erreur || 'Enregistrement impossible.', 'crit');
    }
  }

  /* ----- Suppression ----- */

  async function supprimer(ligne) {
    if (!window.confirm(`Supprimer « ${ligne.brut[0]} » ?`)) return;
    try {
      if (onglet === 'enseignants') {
        const { en, m } = ligne.source;
        if (en.matieres.length > 1) {
          // Il enseigne d'autres matières : on retire seulement celle-ci
          await api.put(`/enseignants/${en.id}`, {
            matieres: en.matieres.filter((x) => x.id !== m.id).map((x) => x.id),
          });
        } else {
          await api.delete(`/enseignants/${en.id}`);
        }
      } else {
        await api.delete(`/${onglet}/${ligne.source.id}`);
      }
      await charger();
      notifier('Supprimé.');
    } catch (err) {
      notifier(err.response?.data?.erreur || 'Suppression impossible.', 'crit');
    }
  }

  /* ----- Affichage ----- */

  if (erreur) return <div className="msg crit">{erreur}</div>;
  if (!d) return <p>Chargement…</p>;

  const lignes = construireLignes().filter((l) =>
    l.brut.join(' ').toLowerCase().includes(recherche.toLowerCase())
  );
  const titreOnglet = ONGLETS.find(([k]) => k === onglet)[1];
  const avecClasse = !SANS_CLASSE.includes(onglet);
  const libelleClasse = `${classe.niveau} ${libelleParcours(classe.parcours)}${onglet === 'etudiants' ? ` ${classe.groupe}` : ''}`;

  return (
    <>
      <div className="tabs2">
        {ONGLETS.map(([k, titre]) => (
          <button key={k} className="day" aria-pressed={k === onglet} onClick={() => changerOnglet(k)}>
            {titre}
          </button>
        ))}
      </div>

      {message && <div className={`msg ${message.type}`}>{message.texte}</div>}

      {avecClasse && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="form frow">
            <Champ label="Niveau">
              <Choix valeur={classe.niveau} onChange={(v) => changerClasse('niveau', v)} options={NIVEAUX} />
            </Champ>
            <Champ label="Parcours">
              <Choix
                valeur={classe.parcours}
                onChange={(v) => changerClasse('parcours', v)}
                options={PARCOURS_PAR_NIVEAU[classe.niveau]}
              />
            </Champ>
            {onglet === 'etudiants' && (
              <Champ label="Groupe">
                <Choix valeur={classe.groupe} onChange={(v) => changerClasse('groupe', v)} options={GROUPES} />
              </Champ>
            )}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="bar2">
          <input
            placeholder="Rechercher…"
            aria-label="Rechercher"
            value={recherche}
            onChange={(e) => changerRecherche(e.target.value)}
          />
          <button className="btn l" onClick={() => ouvrir()}>+ Ajouter</button>
        </div>

        <p className="titre-liste">
          {titreOnglet}
          {avecClasse ? ` · classe ${libelleClasse}` : ''} · {lignes.length}
        </p>

        {lignes.length ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  {[...ENTETES[onglet], ''].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.cle}>
                    {l.cellules.map((c, i) => (
                      <td key={i}>{typeof c === 'string' ? formaterParcours(c) : c}</td>
                    ))}
                    <td className="actions">
                      <button className="ic" title="Modifier" onClick={() => ouvrir(l)}><Icone nom="edit" /></button>
                      <button className="ic" title="Supprimer" onClick={() => supprimer(l)}><Icone nom="trash" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="msg warn">
            {avecClasse ? 'Aucun résultat pour cette classe.' : 'Aucun résultat.'}
          </div>
        )}
      </div>

      {formulaire && (
        <ModaleFormulaire
          onglet={onglet}
          edition={formulaire.source}
          valeurs={formulaire.valeurs}
          changer={changerValeur}
          matieres={d.matieres}
          soumettre={enregistrer}
          fermer={() => setFormulaire(null)}
        />
      )}

      {succes && <ModaleSucces message={succes} fermer={() => setSucces(null)} />}
    </>
  );
}