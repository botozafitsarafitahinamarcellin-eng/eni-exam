import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import Notification from '../components/Notification';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { useLanguage } from '../context/LanguageContext';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import '../components/PageReferentiel.css';
import './Annees.css';

const NOMS = { normale: 'Normale', rattrapage: 'Rattrapage' };
const VIDE = { libelle: '', date_debut: '', date_fin: '' };
const fdate = (s) => (s ? s.split('-').reverse().join('/') : '');

const ICONE = {
  calendrier: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  recherche: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  filtre: <path d="M4 7h16M7 12h10m-7 5h4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  effacer: <path d="m6 6 12 12M18 6 6 18" />,
  supprimer: (
    <>
      <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6" />
      <path d="M10 11v5m4-5v5" />
    </>
  ),
  editer: <path d="m16 4 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" />,
  fleche: <path d="M5 12h14m-6-6 6 6-6 6" />,
  fermer: <path d="m6 6 12 12M18 6 6 18" />,
  valider: <path d="m5 12 4 4L19 6" />,
};

function IconeAnnee({ nom }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONE[nom]}
    </svg>
  );
}

export default function Annees() {
  const { t } = useLanguage();
  const { annees, annee, choisir, recharger } = useAnnee();
  const [ouvert, setOuvert] = useState(false);
  const [anneeEnModification, setAnneeEnModification] = useState(null);
  const [valeurs, setValeurs] = useState(VIDE);
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [anneeASupprimer, setAnneeASupprimer] = useState(null);
  const [recherche, setRecherche] = usePersistedState('filtres:annees:recherche', '');
  usePageSearch(setRecherche);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [filtres, setFiltres] = usePersistedState('filtres:annees:criteres', { etat: '', periode: '', type: '', semestre: '' });
  const outilsTableauRef = useRef(null);

  useEffect(() => {
    if (!filtresOuverts) return undefined;
    const fermerAuClicExterieur = (e) => {
      if (outilsTableauRef.current && !outilsTableauRef.current.contains(e.target)) {
        setFiltresOuverts(false);
      }
    };
    document.addEventListener('pointerdown', fermerAuClicExterieur);
    return () => document.removeEventListener('pointerdown', fermerAuClicExterieur);
  }, [filtresOuverts]);

  const anneesFiltrees = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase('fr');
    const aujourdHui = new Date().toISOString().slice(0, 10);
    return annees.filter((a) => {
      const sessions = a.sessions || [];
      const texte = [
        a.libelle,
        a.date_debut,
        fdate(a.date_debut),
        a.date_fin,
        fdate(a.date_fin),
        ...sessions.map((s) => `${NOMS[s.type] || s.type} ${s.semestre}`),
      ].join(' ').toLocaleLowerCase('fr');
      if (terme && !texte.includes(terme)) return false;
      if (filtres.etat === 'active' && annee?.id !== a.id) return false;
      if (filtres.etat === 'inactive' && annee?.id === a.id) return false;
      if (filtres.periode === 'encours' && !(a.date_debut <= aujourdHui && aujourdHui <= a.date_fin)) return false;
      if (filtres.periode === 'avenir' && a.date_debut <= aujourdHui) return false;
      if (filtres.periode === 'terminee' && a.date_fin >= aujourdHui) return false;
      if ((filtres.type || filtres.semestre) && !sessions.some((s) => (
        (!filtres.type || s.type === filtres.type) &&
        (!filtres.semestre || s.semestre === filtres.semestre)
      ))) return false;
      return true;
    });
  }, [annees, annee, recherche, filtres]);
  const nombreFiltresActifs = Object.values(filtres).filter(Boolean).length + (recherche.trim() ? 1 : 0);

  function toutEffacer() {
    setRecherche('');
    setFiltres({ etat: '', periode: '', type: '', semestre: '' });
  }

  const erreur = (e) =>
    setMessage({ type: 'err', texte: t(e.response?.data?.erreur || 'Impossible de joindre le serveur.') });

  function ouvrirCreation() {
    setAnneeEnModification(null);
    setValeurs(VIDE);
    setOuvert(true);
  }

  function ouvrirModification(a) {
    setAnneeEnModification(a);
    setValeurs({ libelle: a.libelle, date_debut: a.date_debut, date_fin: a.date_fin });
    setMessage(null);
    setOuvert(true);
  }

  async function enregistrer(e) {
    e.preventDefault();
    setOccupe(true);
    setMessage(null);
    try {
      const { data } = anneeEnModification
        ? await api.put(`/annees/${anneeEnModification.id}`, valeurs)
        : await api.post('/annees', valeurs);
      await recharger();
      if (data.id) choisir(data.id);
      setOuvert(false);
      setValeurs(VIDE);
      setAnneeEnModification(null);
      const message = anneeEnModification
        ? 'Année modifiée.'
        : data.reprise
          ? 'Année créée avec ses 4 sessions et les référentiels de l’année précédente.'
          : 'Année créée avec ses 4 sessions.';
      setMessage({ type: 'ok', texte: t(message) });
    } catch (err) {
      erreur(err);
    } finally {
      setOccupe(false);
    }
  }

  async function supprimer(a) {
    setAnneeASupprimer(a);
  }

  async function confirmerSuppression() {
    if (!anneeASupprimer) return;
    setMessage(null);
    try {
      await api.delete(`/annees/${anneeASupprimer.id}`, {
        data: { supprimer_donnees: true },
      });
      await recharger();
      setMessage({ type: 'ok', texte: t('Année supprimée.') });
    } catch (err) {
      erreur(err);
    }
  }

  return (
    <div className="pr annees-page">
      <div className="an-barre-outils">
        <div className="pr-recherche-conteneur">
          <IconeAnnee nom="recherche" />
          <input
            className="pr-recherche"
            type="search"
            placeholder={t('Rechercher une année, une date ou une session…')}
            aria-label={t('Rechercher une année, une date ou une session')}
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
        </div>
        <div className="pr-outils-tableau" ref={outilsTableauRef}>
          <div className="pr-menu-ancre">
            <button
              type="button"
              className={`pr-outil ${filtresOuverts ? 'actif' : ''}`}
              aria-expanded={filtresOuverts}
              onClick={() => setFiltresOuverts((ouvert) => !ouvert)}
            >
              <IconeAnnee nom="filtre" />
              {t('Filtres')}
              {nombreFiltresActifs > 0 && <span className="pr-compte-filtre">{nombreFiltresActifs}</span>}
            </button>
            {filtresOuverts && (
              <div className="pr-menu-tableau pr-menu-filtres">
                <b>{t('Filtrer les années')}</b>
                <div className="pr-filtres an-filtres">
                  <label className="pr-filtre">
                    <span>{t('Période')}</span>
                    <select value={filtres.periode} onChange={(e) => setFiltres((v) => ({ ...v, periode: e.target.value }))}>
                      <option value="">{t('Toutes les périodes')}</option>
                      <option value="encours">{t('En cours')}</option>
                      <option value="avenir">{t('À venir')}</option>
                      <option value="terminee">{t('Terminées')}</option>
                    </select>
                  </label>
                  <label className="pr-filtre">
                    <span>{t('État')}</span>
                    <select value={filtres.etat} onChange={(e) => setFiltres((v) => ({ ...v, etat: e.target.value }))}>
                      <option value="">{t('Toutes les années')}</option>
                      <option value="active">{t('Année active')}</option>
                      <option value="inactive">{t('Années inactives')}</option>
                    </select>
                  </label>
                  <label className="pr-filtre">
                    <span>{t('Type de session')}</span>
                    <select value={filtres.type} onChange={(e) => setFiltres((v) => ({ ...v, type: e.target.value }))}>
                      <option value="">{t('Tous les types')}</option>
                      <option value="normale">{t('Normale')}</option>
                      <option value="rattrapage">{t('Rattrapage')}</option>
                    </select>
                  </label>
                  <label className="pr-filtre">
                    <span>{t('Semestre')}</span>
                    <select value={filtres.semestre} onChange={(e) => setFiltres((v) => ({ ...v, semestre: e.target.value }))}>
                      <option value="">{t('Tous les semestres')}</option>
                      <option value="S1">S1</option>
                      <option value="S2">S2</option>
                    </select>
                  </label>
                </div>
                <div className="pr-menu-bas">
                  <span>{nombreFiltresActifs ? `${nombreFiltresActifs} filtre(s) actif(s)` : 'Aucun filtre actif'}</span>
                  {nombreFiltresActifs > 0 && (
                    <button type="button" onClick={toutEffacer}>{t('Tout effacer')}</button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <button
          className="pr-btn pr-ajout"
          onClick={ouvrirCreation}
          title={t('Nouvelle année')}
          aria-label={t('Nouvelle année')}
        >
          <IconeAnnee nom="plus" />
          <span className="pr-ajout-texte">{t('Nouvelle année')}</span>
        </button>
      </div>

      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={t(message.texte)}
          onClose={() => setMessage(null)}
        />
      )}

      {anneeASupprimer && (
        <ConfirmationDialog
          title={t('Supprimer cette année ?')}
          message={`${t('L’année')} ${anneeASupprimer.libelle} ${t('et toutes ses données seront supprimées : examens, présences, notes, décharges, étudiants, matières, enseignants et surveillants.')}`}
          onCancel={() => setAnneeASupprimer(null)}
          onConfirm={confirmerSuppression}
        />
      )}

      <div className="an-grille">
        {anneesFiltrees.map((a) => {
          const choisie = annee?.id === a.id;
          return (
            <article key={a.id} className={`an-carte ${choisie ? 'choisie' : ''}`}>
              <div className="an-tete">
                <span className="an-carte-icone"><IconeAnnee nom="calendrier" /></span>
                <div className="an-carte-titre">
                  <span className="an-carte-surtitre">{t('ANNÉE UNIVERSITAIRE')}</span>
                  <h3>{a.libelle}</h3>
                </div>
                {choisie && <span className="an-badge-choisie"><IconeAnnee nom="valider" /> {t('Active')}</span>}
              </div>
              <p className="an-dates">
                <IconeAnnee nom="calendrier" />
                {t('Du')} {fdate(a.date_debut)} {t('au')} {fdate(a.date_fin)}
              </p>
              <div className="an-sessions">
                <span className="an-sessions-titre">{t('Sessions d’examen')}</span>
                {a.sessions.map((s) => (
                  <span key={s.id} className="an-session">
                    {t(NOMS[s.type] || s.type)} {s.semestre}
                  </span>
                ))}
              </div>
              <div className="an-actions">
                {!choisie && (
                  <button className="an-bouton an-bouton-principal" onClick={() => choisir(a.id)}>
                    <IconeAnnee nom="fleche" />
                    {t('Utiliser cette année')}
                  </button>
                )}
                <div className="an-actions-gestion">
                  <button
                    type="button"
                    className="an-bouton-modifier"
                    onClick={() => ouvrirModification(a)}
                    aria-label={`${t('Modifier')} ${a.libelle}`}
                    title={`${t('Modifier')} ${a.libelle}`}
                  >
                    <IconeAnnee nom="editer" />
                  </button>
                  <button
                    className="an-bouton an-bouton-supprimer"
                    onClick={() => supprimer(a)}
                    aria-label={`${t('Supprimer l’année')} ${a.libelle}`}
                    title={`${t('Supprimer l’année')} ${a.libelle}`}
                  >
                    <IconeAnnee nom="supprimer" />
                    {t('Supprimer')}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        {!annees.length && (
          <div className="pr-tableau" style={{ gridColumn: '1 / -1' }}>
            <div className="pr-vide">
              <span className="pr-vide-icone"><IconeAnnee nom="calendrier" /></span>
              <strong>{t('Aucune année universitaire')}</strong>
              <button className="an-bouton an-bouton-principal" onClick={ouvrirCreation}>
                <IconeAnnee nom="plus" />
                {t('Créer une année')}
              </button>
            </div>
          </div>
        )}
        {annees.length > 0 && !anneesFiltrees.length && (
          <div className="pr-tableau an-aucun-resultat" style={{ gridColumn: '1 / -1' }}>
            <div className="pr-vide">
              <span className="pr-vide-icone"><IconeAnnee nom="recherche" /></span>
              <strong>{t('Aucune année trouvée')}</strong>
              <span>{t('Aucun résultat ne correspond à la recherche ou aux filtres choisis.')}</span>
              <button className="an-bouton an-bouton-principal" onClick={toutEffacer}>
                <IconeAnnee nom="effacer" />
                {t('Effacer la recherche et les filtres')}
              </button>
            </div>
          </div>
        )}
      </div>

      {ouvert && (
        <div className="pr-fond" onMouseDown={(e) => e.target === e.currentTarget && setOuvert(false)}>
          <form className="pr-form" onSubmit={enregistrer} role="dialog" aria-modal="true">
            <div className="pr-form-tete">
              <div className="pr-form-identite">
                <span className="pr-form-av" aria-hidden="true"><IconeAnnee nom="calendrier" /></span>
                <div>
                  <h3>{t(anneeEnModification ? 'Modifier une année universitaire' : 'Nouvelle année universitaire')}</h3>
                  <p>{t(anneeEnModification ? 'Modifiez le libellé et les dates de cette année.' : 'Les 4 sessions (normale et rattrapage, S1 et S2) sont créées automatiquement.')}</p>
                </div>
              </div>
              <button type="button" className="pr-fermer" aria-label={t('Fermer')} onClick={() => setOuvert(false)}>
                <IconeAnnee nom="fermer" />
              </button>
            </div>
            <div className="pr-champs">
              <label className="pr-champ">
                <span>{t('Libellé')}</span>
                <input
                  autoFocus
                  placeholder="2025-2026"
                  value={valeurs.libelle}
                  onChange={(e) => setValeurs({ ...valeurs, libelle: e.target.value })}
                />
              </label>
              <label className="pr-champ">
                <span>{t('Date de début')}</span>
                <input
                  type="date"
                  value={valeurs.date_debut}
                  onChange={(e) => setValeurs({ ...valeurs, date_debut: e.target.value })}
                />
              </label>
              <label className="pr-champ">
                <span>{t('Date de fin')}</span>
                <input
                  type="date"
                  value={valeurs.date_fin}
                  onChange={(e) => setValeurs({ ...valeurs, date_fin: e.target.value })}
                />
              </label>
            </div>
            <div className="pr-actions">
              <div className="pr-actions-droite">
                <button type="button" className="pr-btn pr-btn-clair" onClick={() => setOuvert(false)}>
                  <IconeAnnee nom="fermer" />
                  {t('Annuler')}
                </button>
                <button type="submit" className="pr-btn" disabled={occupe}>
                  <IconeAnnee nom="valider" />
                  {t(occupe ? 'Enregistrement…' : anneeEnModification ? 'Enregistrer' : 'Créer')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}