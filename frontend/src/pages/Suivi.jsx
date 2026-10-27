import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import { libelleParcoursNiveau } from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import './Suivi.css';

const FILTRES = ['tous', 'a_venir', 'en_cours', 'terminee', 'attention'];

function dateLocale(date, locale) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function classeExamen(examen) {
  return `${examen.niveau} ${libelleParcoursNiveau(examen.niveau, examen.parcours)} ${examen.groupe}`.trim();
}

function etatCopies(examen, t) {
  if (examen.phase !== 'terminee') return { texte: t('Après examen'), classe: 'attente' };
  if (examen.presents === 0) return { texte: t('Aucune copie'), classe: 'neutre' };
  if (examen.surveillants === 0) return { texte: t('Surveillants non affectés'), classe: 'alerte' };
  const etapesAttendues = examen.surveillants + 2;
  if (examen.etapes_signees >= etapesAttendues) {
    return examen.ecarts_copies > 0
      ? { texte: t('Écart à vérifier'), classe: 'alerte' }
      : { texte: t('Circuit terminé'), classe: 'ok' };
  }
  return examen.etapes_signees
    ? { texte: `${examen.etapes_signees}/${etapesAttendues} ${t('étapes signées')}`, classe: 'progression' }
    : { texte: t('À décharger'), classe: 'attente' };
}

function estAlerte(examen) {
  if (examen.phase !== 'terminee') return false;
  const copiesIncompletes = examen.presents > 0
    && (examen.surveillants === 0 || examen.etapes_signees < examen.surveillants + 2 || examen.ecarts_copies > 0);
  const notesIncompletes = examen.presents > examen.notes_normales;
  return copiesIncompletes || notesIncompletes;
}

function telechargerCsv(lignes, t) {
  const entetes = [
    t('Date'),
    t('Horaire'),
    t('Matière'),
    t('Classe'),
    t('Salle'),
    t('Présents'),
    t('Effectif'),
    t('Étapes de décharge'),
    t('Notes saisies'),
    t('Correction'),
    t('Dépouillement'),
    t('Transcription'),
    t('Publication'),
  ];
  const valeurs = lignes.map((examen) => [
    examen.date_examen,
    `${examen.heure_debut} - ${examen.heure_fin}`,
    examen.matiere,
    classeExamen(examen),
    examen.salle,
    examen.presents,
    examen.effectif,
    examen.etapes_signees,
    `${examen.notes_normales}/${examen.presents}`,
    examen.correction ? t('Terminé') : t('À faire'),
    examen.depouillement ? t('Terminé') : t('À faire'),
    examen.transcription ? t('Terminé') : t('À faire'),
    examen.affichage ? t('Publié') : t('Non publié'),
  ]);
  const csv = [entetes, ...valeurs]
    .map((ligne) => ligne.map((cellule) => `"${String(cellule ?? '').replaceAll('"', '""')}"`).join(';'))
    .join('\r\n');
  const fichier = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(fichier);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = 'suivi-scolarite.csv';
  document.body.append(lien);
  lien.click();
  lien.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Indicateur({ icone, titre, valeur, note, ton = '' }) {
  return (
    <article className={`suivi-indicateur ${ton}`}>
      <span className="suivi-indicateur-icone" aria-hidden="true">{icone}</span>
      <span className="suivi-indicateur-titre">{titre}</span>
      <strong>{valeur}</strong>
      <small>{note}</small>
    </article>
  );
}

function Icone({ nom }) {
  const chemins = {
    calendrier: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    enCours: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    presence: <><path d="m5 12 4 4L19 6" /><path d="M20 12a8 8 0 1 1-4-6.9" /></>,
    copie: <><path d="M8 4h10l3 3v13H8z" /><path d="M18 4v4h3M4 8v13h13M11 12h6M11 16h6" /></>,
    rechercher: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
    actualiser: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 18.4 15" /></>,
    exporter: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M5 17v4h14v-4" /></>,
    imprimer: <><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v7H6z" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {chemins[nom]}
    </svg>
  );
}

export default function Suivi() {
  const { t, locale } = useLanguage();
  const { annee } = useAnnee();
  const [examens, setExamens] = useState([]);
  const [anneeChargeeId, setAnneeChargeeId] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [recherche, setRecherche] = usePersistedState('filtres:suivi:recherche', '');
  usePageSearch(setRecherche);
  const [filtre, setFiltre] = usePersistedState('filtres:suivi:etat', 'tous');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let actif = true;
    if (!annee?.id) {
      return () => { actif = false; };
    }

    api.get('/suivi', { params: { annee_id: annee.id } })
      .then(({ data }) => {
        if (!actif) return;
        setExamens(data);
        setAnneeChargeeId(annee.id);
        setErreur('');
      })
      .catch((e) => {
        if (actif) setErreur(e.response?.data?.erreur || 'Impossible de charger le suivi.');
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => { actif = false; };
  }, [annee?.id, revision]);

  const donneesActuelles = useMemo(
    () => (anneeChargeeId === annee?.id ? examens : []),
    [anneeChargeeId, annee?.id, examens]
  );
  const examensFiltres = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase('fr');
    return donneesActuelles.filter((examen) => {
      const correspondRecherche = !terme
        || `${examen.matiere} ${classeExamen(examen)} ${examen.salle} ${examen.enseignant}`
          .toLocaleLowerCase('fr').includes(terme);
      const correspondFiltre = filtre === 'tous'
        || (filtre === 'attention' ? estAlerte(examen) : examen.phase === filtre);
      return correspondRecherche && correspondFiltre;
    });
  }, [donneesActuelles, filtre, recherche]);

  const termines = donneesActuelles.filter((examen) => examen.phase === 'terminee');
  const aVenir = donneesActuelles.filter((examen) => examen.phase === 'a_venir');
  const enCours = donneesActuelles.filter((examen) => ['en_cours', 'cloture'].includes(examen.phase));
  const alertes = termines.filter(estAlerte).length;
  const effectifTermines = termines.reduce((total, examen) => total + examen.effectif, 0);
  const presentsTermines = termines.reduce((total, examen) => total + examen.presents, 0);
  const tauxPresence = effectifTermines ? Math.round((presentsTermines * 100) / effectifTermines) : 0;

  function actualiser() {
    setChargement(true);
    setRevision((ancienne) => ancienne + 1);
  }

  if (!annee?.id) {
    return <div className="suivi-page"><div className="suivi-vide">{t('Aucune année sélectionnée')}</div></div>;
  }

  const enChargement = chargement || (anneeChargeeId !== annee.id && !erreur);

  return (
    <div className="suivi-page">
      <header className="suivi-entete">
        <div className="suivi-entete-identite">
          <span className="suivi-entete-icone" aria-hidden="true"><Icone nom="copie" /></span>
          <div>
            <span className="suivi-surtitre">{t('SCOLARITÉ')}</span>
            <h3>{t('Suivi des examens')}</h3>
            <p>{t('Suivez les présences, les copies et les étapes de traitement des notes.')}</p>
          </div>
        </div>
        <div className="suivi-actions">
          <span className="suivi-annee"><Icone nom="calendrier" />{annee.libelle}</span>
          <button type="button" className="suivi-bouton secondaire" onClick={() => window.print()}>
            <Icone nom="imprimer" />{t('Imprimer')}
          </button>
          <button
            type="button"
            className="suivi-bouton principal"
            onClick={() => telechargerCsv(examensFiltres, t)}
            disabled={!examensFiltres.length}
          >
            <Icone nom="exporter" />{t('Exporter CSV')}
          </button>
        </div>
      </header>

      {erreur && (
        <div className="suivi-erreur" role="alert">
          <span>{t(erreur)}</span>
          <button type="button" onClick={actualiser}>{t('Réessayer')}</button>
        </div>
      )}

      <section className="suivi-indicateurs" aria-label={t('Résumé du suivi')}>
        <Indicateur icone={<Icone nom="calendrier" />} titre={t('Examens planifiés')} valeur={donneesActuelles.length} note={t('Pour l’année sélectionnée')} />
        <Indicateur icone={<Icone nom="enCours" />} titre={t('À venir / en cours')} valeur={`${aVenir.length} / ${enCours.length}`} note={t('Examens à venir et en cours')} ton="bleu" />
        <Indicateur icone={<Icone nom="presence" />} titre={t('Taux de présence')} valeur={`${tauxPresence}%`} note={`${presentsTermines} / ${effectifTermines} ${t('présences aux examens terminés')}`} ton="vert" />
        <Indicateur icone={<Icone nom="copie" />} titre={t('Points à suivre')} valeur={alertes} note={t('Copies ou notes à finaliser')} ton={alertes ? 'ambre' : 'vert'} />
      </section>

      <section className="suivi-guide" aria-labelledby="suivi-guide-titre">
        <div className="suivi-guide-entete">
          <span className="suivi-guide-point" aria-hidden="true" />
          <div>
            <h4 id="suivi-guide-titre">{t('Comment lire le suivi')}</h4>
            <p>{t('Chaque ligne rassemble les présences, les copies et le traitement des notes d’un examen.')}</p>
          </div>
        </div>
        <div className="suivi-guide-etats">
          <div><span className="suivi-badge neutre">{t('À venir')}</span><p>{t('Examen programmé à une date future.')}</p></div>
          <div><span className="suivi-badge progression">{t('En cours')}</span><p>{t('Examen en cours ou clôture des présences.')}</p></div>
          <div><span className="suivi-badge ok">{t('Terminé')}</span><p>{t('Examen clôturé ; les étapes des copies et des notes restent consultables.')}</p></div>
          <div><span className="suivi-badge alerte">{t('Attention')}</span><p>{t('Une présence, une décharge ou une note doit être vérifiée.')}</p></div>
        </div>
      </section>

      <section className="suivi-panneau">
        <div className="suivi-panneau-entete">
          <div>
            <span className="suivi-surtitre">{t('VUE DÉTAILLÉE')}</span>
            <h4>{t('État des examens')}</h4>
            <p>{t('Présences, circuit des copies et avancement des notes.')}</p>
          </div>
          <span className="suivi-compteur">{examensFiltres.length} {t('examen(s) affiché(s)')}</span>
        </div>
        <div className="suivi-outils">
          <label className="suivi-recherche">
            <Icone nom="rechercher" />
            <input
              type="search"
              value={recherche}
              onChange={(event) => setRecherche(event.target.value)}
              placeholder={t('Rechercher une matière, une classe ou une salle…')}
              aria-label={t('Rechercher une matière, une classe ou une salle…')}
            />
          </label>
          <label className="suivi-filtre">
            <span>{t('Afficher')}</span>
            <select value={filtre} onChange={(event) => setFiltre(event.target.value)}>
              {FILTRES.map((valeur) => (
                <option key={valeur} value={valeur}>{t(valeur)}</option>
              ))}
            </select>
          </label>
          <button type="button" className="suivi-bouton secondaire suivi-actualiser" onClick={actualiser} disabled={enChargement}>
            <Icone nom="actualiser" />{t('Actualiser')}
          </button>
        </div>

        {enChargement ? (
          <div className="suivi-vide">{t('Chargement du suivi…')}</div>
        ) : donneesActuelles.length === 0 ? (
          <div className="suivi-vide">{t('Aucun examen enregistré pour cette année.')}</div>
        ) : examensFiltres.length === 0 ? (
          <div className="suivi-vide">{t('Aucun examen ne correspond aux filtres.')}</div>
        ) : (
          <>
            <div className="suivi-table-defilement">
              <table className="suivi-table">
                <thead>
                  <tr>
                    <th>{t('Examen')}</th>
                    <th>{t('Présences')}</th>
                    <th>{t('Circuit des copies')}</th>
                    <th>{t('Notes et publication')}</th>
                  </tr>
                </thead>
                <tbody>
                  {examensFiltres.map((examen) => {
                    const copies = etatCopies(examen, t);
                    const notesManquantes = Math.max(0, examen.presents - examen.notes_normales);
                    const tauxNotes = examen.presents
                      ? Math.min(100, Math.round((examen.notes_normales * 100) / examen.presents))
                      : 0;
                    return (
                      <tr key={examen.id}>
                        <td>
                          <div className="suivi-examen">
                            <strong>{examen.matiere}</strong>
                            <span>{classeExamen(examen)} · {examen.salle}</span>
                            <small>{dateLocale(examen.date_examen, locale)} · {examen.heure_debut}–{examen.heure_fin}</small>
                          </div>
                        </td>
                        <td>
                          <div className="suivi-cellule-progression">
                            <strong>{examen.phase === 'a_venir' ? '—' : `${examen.presents}/${examen.effectif}`}</strong>
                            <span className={`suivi-badge ${examen.phase === 'terminee' ? 'ok' : examen.phase === 'a_venir' ? 'neutre' : 'progression'}`}>
                              {t(examen.phase)}
                            </span>
                            {examen.phase === 'terminee' && (
                              <small>{Math.max(0, examen.effectif - examen.presents)} {t('absents')}</small>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="suivi-cellule-progression">
                            <span className={`suivi-badge ${copies.classe}`}>{copies.texte}</span>
                            {examen.phase === 'terminee' && examen.presents > 0 && (
                              <small>
                                {examen.etapes_signees}/{examen.surveillants + 2} {t('étapes signées')}
                                {examen.ecarts_copies > 0 ? ` · ${examen.ecarts_copies} ${t('écart(s)')}` : ''}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="suivi-notes">
                            <div className="suivi-notes-titre">
                              <strong>{examen.presents ? `${examen.notes_normales}/${examen.presents}` : '—'}</strong>
                              <span>{examen.affichage ? t('Publié') : notesManquantes ? `${notesManquantes} ${t('manquante(s)')}` : t('Saisie')}</span>
                            </div>
                            <div className="suivi-barre" role="progressbar" aria-valuenow={tauxNotes} aria-valuemin="0" aria-valuemax="100">
                              <span style={{ width: `${tauxNotes}%` }} />
                            </div>
                            <div className="suivi-etapes">
                              {[
                                ['correction', examen.correction],
                                ['dépouillement', examen.depouillement],
                                ['transcription', examen.transcription],
                                ['publication', examen.affichage],
                              ].map(([libelle, fait]) => (
                                <span className={fait ? 'fait' : ''} key={libelle} title={`${t(libelle)} : ${fait ? t('Terminé') : t('À faire')}`}>
                                  <i aria-hidden="true">{fait ? '✓' : '·'}</i>{t(libelle)}
                                </span>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="suivi-pied-tableau">
              <span>{examensFiltres.length} {t('examen(s) affiché(s)')}</span>
              <span>{t('Les données sont actualisées à la demande.')}</span>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
