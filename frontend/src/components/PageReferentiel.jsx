import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import * as XLSX from 'xlsx';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import Notification from './Notification';
import ConfirmationDialog from './ConfirmationDialog';
import { useLanguage } from '../context/LanguageContext';
import {
  formaterParcours,
  estParcoursL1Commun,
  libelleParcours,
} from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import './PageReferentiel.css';

const SANS_FILTRE = [];
const CLE_FILTRES = 'referentiels-filtres';

function lireFiltresStockes() {
  const stocke = localStorage.getItem(CLE_FILTRES);
  if (!stocke) return {};
  try {
    const filtres = JSON.parse(stocke);
    if (!filtres || typeof filtres !== 'object' || Array.isArray(filtres)) return {};
    if (filtres.etudiants?.niveau === 'L1' && filtres.etudiants?.parcours === 'IG') {
      filtres.etudiants.parcours = 'ISII';
    }
    return filtres;
  } catch (e) {
    console.error('Impossible de lire les filtres des référentiels sauvegardés.', e);
    return {};
  }
}

function initiales(nom) {
  return String(nom || '?')
    .trim()
    .split(/\s+/)
    .map((m) => m[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function couleurInitiales(nom) {
  const somme = Array.from(String(nom || '')).reduce(
    (total, caractere) => total + caractere.codePointAt(0),
    0
  );
  return `pr-av-c${(somme % 6) + 1}`;
}

// Valeur de départ d'un champ (vide pour un ajout, ou prise dans la ligne pour une modification)
function valeurInitiale(c, ligne) {
  if (c.type === 'multi') return ligne ? [...(ligne[c.depuisLigne || c.k] || [])] : [];
  if (c.salleNumero) {
    const numero = String(ligne?.[c.k] ?? '').match(/(\d{1,3})\s*$/)?.[1];
    return numero ? numero.padStart(3, '0') : '';
  }
  if (ligne) return String(ligne[c.k] ?? '');
  return c.defaut ?? '';
}

function valeursInitialesAjout(champs, filtresActifs) {
  return Object.fromEntries(champs.map((champ) => [
    champ.k,
    filtresActifs[champ.k] && champ.type !== 'multi'
      ? filtresActifs[champ.k]
      : valeurInitiale(champ, null),
  ]));
}

function correspondAuxFiltres(option, filtresActifs) {
  return (!filtresActifs.niveau || option.niveau === filtresActifs.niveau)
    && (!filtresActifs.parcours || option.parcours === filtresActifs.parcours)
    && (!filtresActifs.groupe || option.groupe === filtresActifs.groupe);
}

// Liste de choix d'un champ ou d'un filtre : fixe, ou calculée selon les autres valeurs
const optionsDe = (def, valeurs, sources = {}) =>
  typeof def.options === 'function' ? def.options(valeurs, sources) : def.options || [];

// Vide les choix devenus impossibles (ex : un parcours qui n'existe pas dans le nouveau niveau)
function purger(valeurs, defs, sources = {}) {
  const v = { ...valeurs };
  defs.forEach((d) => {
    if (typeof d.options === 'function' && v[d.k]) {
      if (!optionsDe(d, v, sources).some((o) => o.valeur === v[d.k])) v[d.k] = '';
    }
  });
  return v;
}

function regrouperClassesParNiveau(options) {
  const niveaux = new Map();
  options.forEach((option) => {
    const niveau = option.niveau || 'Autres';
    const parcours = option.parcours || (option.groupe || '').split(' · ').slice(1).join(' · ') || option.label;
    const libelle = niveau === 'L1' && estParcoursL1Commun(parcours)
      ? 'PRO/ISSI'
      : formaterParcours(parcours);
    if (!niveaux.has(niveau)) niveaux.set(niveau, new Map());
    const parcoursNiveau = niveaux.get(niveau);
    if (!parcoursNiveau.has(libelle)) parcoursNiveau.set(libelle, []);
    parcoursNiveau.get(libelle).push(option);
  });
  return [...niveaux.entries()];
}

export default function PageReferentiel({
  ressource,
  ajouter,
  champs,
  colonnes,
  filtres = SANS_FILTRE,
  serveur = false, // true : filtres et recherche faits par la base de données
  importerEtudiants = false,
  unite = 'élément(s)',
  placeholderRecherche = 'Rechercher…',
}) {
  const { annee, semestre } = useAnnee();
  const { t } = useLanguage();
  const outletContext = useOutletContext();
  const setContexteFiltresTitre = outletContext?.setContexteFiltresTitre;
  const identifiantAnnee = Number(annee?.id);
  const anneeId = Number.isSafeInteger(identifiantAnnee) && identifiantAnnee > 0
    ? identifiantAnnee
    : null;

  const [lignes, setLignes] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recherches, setRecherches] = usePersistedState('referentiels-recherches', {});
  const recherche = recherches[ressource] || '';
  usePageSearch((query) => setRecherches((actuelles) => ({ ...actuelles, [ressource]: query })));
  const setRecherche = useCallback((valeur) => {
    setRecherches((actuelles) => ({
      ...actuelles,
      [ressource]: typeof valeur === 'function' ? valeur(actuelles[ressource] || '') : valeur,
    }));
  }, [ressource, setRecherches]);
  const [rechercheDiff, setRechercheDiff] = useState('');
  const [filtresParRessource, setFiltresParRessource] = useState(lireFiltresStockes);
  const valeursFiltres = useMemo(
    () => filtresParRessource[ressource] || {},
    [filtresParRessource, ressource]
  );
  const [tri, setTri] = useState(() => (
    ressource === 'etudiants' ? { k: 'matricule', desc: true } : null
  ));
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [colonnesOuvertes, setColonnesOuvertes] = useState(false);
  const outilsTableauRef = useRef(null);
  const fichierExcelRef = useRef(null);
  const [colonnesMasquees, setColonnesMasquees] = useState([]);
  const [form, setForm] = useState(null); // { id, valeurs }
  const [aSupprimer, setASupprimer] = useState(null);
  const [message, setMessage] = useState(null); // { type: 'ok' | 'err', texte }
  const [occupe, setOccupe] = useState(false);
  const [optionsSrc, setOptionsSrc] = useState({}); // choix venant du serveur, par source
  const sourcesFormulaire = useMemo(
    () => ({ ...optionsSrc, semestreActif: semestre }),
    [optionsSrc, semestre]
  );

  const erreur = useCallback(
    (e) => setMessage({ type: 'err', texte: t(e.response?.data?.erreur || 'Impossible de joindre le serveur.') }),
    [t]
  );

  const sources = useMemo(
    () => [...new Set([...champs, ...filtres].filter((c) => c.source).map((c) => c.source))],
    [champs, filtres]
  );

  const chargerOptions = useCallback(async () => {
    if (!anneeId || !sources.length) return;
    try {
      const reponses = await Promise.all(
        sources.map((s) => api.get(`/ref/options/${s}`, {
          params: { annee_id: anneeId, ...(s === 'matieres' ? { semestre_actif: semestre } : {}) },
        }))
      );
      setOptionsSrc(Object.fromEntries(sources.map((s, i) => [s, reponses[i].data])));
    } catch (e) {
      erreur(e);
    }
  }, [anneeId, sources, semestre, erreur]);

  // la recherche part au serveur 0,3 seconde après la dernière touche
  useEffect(() => {
    const t = setTimeout(() => setRechercheDiff(recherche), 300);
    return () => clearTimeout(t);
  }, [recherche]);

  useEffect(() => {
    localStorage.setItem(CLE_FILTRES, JSON.stringify(filtresParRessource));
  }, [filtresParRessource]);

  const charger = useCallback(async () => {
    if (!anneeId) {
      setLignes([]);
      setChargement(false);
      return;
    }
    try {
      const params = { annee_id: anneeId };
      if (serveur) {
        Object.entries(valeursFiltres).forEach(([k, v]) => {
          if (v) params[k] = v;
        });
        if (ressource === 'enseignants') params.semestre_actif = semestre;
        if (rechercheDiff.trim()) params.q = rechercheDiff.trim();
      }
      const { data } = await api.get(`/ref/${ressource}`, { params });
      if (ressource === 'etudiants') {
        const { data: photos } = await api.get('/etudiants/photos', { params: { annee_id: anneeId } });
        const photoParEtudiant = new Map(photos.map((photo) => [photo.etudiant_id, photo.photo_faciale]));
        setLignes(data.map((etudiant) => ({
          ...etudiant,
          photo_faciale: photoParEtudiant.get(etudiant.id) || null,
        })));
      } else {
        setLignes(data);
      }
    } catch (e) {
      erreur(e);
    } finally {
      setChargement(false);
    }
  }, [ressource, anneeId, semestre, serveur, valeursFiltres, rechercheDiff, erreur]);

  // La recherche et le tri sont propres à l'affichage ; les filtres restent mémorisés.
  useEffect(() => {
    setForm(null);
    setMessage(null);
    setChargement(true);
    setTri(ressource === 'etudiants' ? { k: 'matricule', desc: true } : null);
    setFiltresOuverts(false);
    setColonnesOuvertes(false);
    setColonnesMasquees([]);
  }, [ressource, anneeId]);

  useEffect(() => {
    charger();
  }, [charger]);

  useEffect(() => {
    chargerOptions();
  }, [chargerOptions]);

  // Échap ferme la fenêtre du formulaire
  useEffect(() => {
    if (!form) return undefined;
    const fermer = (e) => e.key === 'Escape' && setForm(null);
    window.addEventListener('keydown', fermer);
    return () => window.removeEventListener('keydown', fermer);
  }, [form]);

  useEffect(() => {
    if (!filtresOuverts && !colonnesOuvertes) return undefined;
    const fermerAuClicExterieur = (e) => {
      if (outilsTableauRef.current && !outilsTableauRef.current.contains(e.target)) {
        setFiltresOuverts(false);
        setColonnesOuvertes(false);
      }
    };
    document.addEventListener('pointerdown', fermerAuClicExterieur);
    return () => document.removeEventListener('pointerdown', fermerAuClicExterieur);
  }, [filtresOuverts, colonnesOuvertes]);

  // sans serveur : recherche faite ici, dans les lignes déjà chargées
  const visibles = useMemo(() => {
    const lignesSemestre = ressource === 'matieres'
      ? lignes.filter((ligne) => ligne.semestre == null
        || (Number(ligne.semestre) % 2 === (semestre === 'S1' ? 1 : 0)))
      : lignes;
    const lignesFiltrees = ressource === 'matieres'
      ? lignesSemestre.filter((ligne) => {
        const niveauChoisi = valeursFiltres.niveau;
        const parcoursChoisi = valeursFiltres.parcours;
        const groupeChoisi = valeursFiltres.groupe;
        if (!niveauChoisi && !parcoursChoisi && !groupeChoisi) return true;
        const classes = ligne.classes?.length
          ? ligne.classes
          : [{ niveau: ligne.niveau, parcours: ligne.parcours }];
        return classes.some((classe) =>
          (!niveauChoisi || classe.niveau === niveauChoisi)
          && (!parcoursChoisi || classe.parcours === parcoursChoisi)
          && (!groupeChoisi || classe.groupe === groupeChoisi)
        );
      })
      : lignesSemestre;
    if (serveur) return lignesFiltrees;
    const q = recherche.trim().toLowerCase();
    if (!q) return lignesFiltrees;
    return lignesFiltrees.filter((l) => colonnes.some((c) => String(l[c.k] ?? '').toLowerCase().includes(q)));
  }, [lignes, recherche, colonnes, ressource, semestre, serveur, valeursFiltres]);

  const lignesTriees = useMemo(() => {
    if (!tri) return visibles;
    const collateur = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    return [...visibles].sort((a, b) => {
      const comparaison = collateur.compare(String(a[tri.k] ?? ''), String(b[tri.k] ?? ''));
      return tri.desc ? -comparaison : comparaison;
    });
  }, [visibles, tri]);

  const filtresActifs = Object.values(valeursFiltres).some(Boolean) || rechercheDiff.trim() !== '';
  const nombreFiltresActifs = Object.values(valeursFiltres).filter(Boolean).length + (rechercheDiff.trim() ? 1 : 0);
  const colonnesActives = colonnes.filter((c) => !colonnesMasquees.includes(c.k));
  const contexteFiltresTitre = useMemo(() => {
    if (!['etudiants', 'matieres', 'enseignants'].includes(ressource)) return [];
    return ['niveau', 'parcours', 'groupe']
      .map((cle) => {
        const definition = filtres.find((filtre) => filtre.k === cle);
        const valeur = valeursFiltres[cle];
        if (!definition || !valeur) return null;
        const option = optionsDe(definition, valeursFiltres, optionsSrc)
          .find((element) => String(element.valeur) === String(valeur));
        return {
          cle,
          valeur: t(formaterParcours(option?.label ?? valeur)),
        };
      })
      .filter(Boolean);
  }, [filtres, optionsSrc, ressource, t, valeursFiltres]);

  const changerFiltre = useCallback((k, v) => {
    setFiltresParRessource((parRessource) => ({
      ...parRessource,
      [ressource]: purger({ ...(parRessource[ressource] || {}), [k]: v }, filtres, optionsSrc),
    }));
  }, [filtres, optionsSrc, ressource]);

  useEffect(() => {
    setContexteFiltresTitre?.(contexteFiltresTitre);
  }, [contexteFiltresTitre, setContexteFiltresTitre]);
  useEffect(() => () => setContexteFiltresTitre?.([]), [setContexteFiltresTitre]);

  function toutEffacer() {
    setFiltresParRessource((parRessource) => ({ ...parRessource, [ressource]: {} }));
    setRecherche('');
    setRechercheDiff('');
  }

  function ouvrirAjout() {
    setMessage(null);
    setFiltresOuverts(false);
    setColonnesOuvertes(false);
    chargerOptions();
    setForm({ id: null, valeurs: valeursInitialesAjout(champs, valeursFiltres) });
  }

  function ouvrirModif(ligne) {
    setMessage(null);
    chargerOptions();
    setForm({ id: ligne.id, valeurs: Object.fromEntries(champs.map((c) => [c.k, valeurInitiale(c, ligne)])) });
  }

  function changer(k, v) {
    setForm((f) => ({ ...f, valeurs: purger({ ...f.valeurs, [k]: v }, champs, sourcesFormulaire) }));
  }

  function basculerMulti(k, valeur) {
    setForm((f) => {
      const actuel = f.valeurs[k] || [];
      const suivant = actuel.includes(valeur) ? actuel.filter((x) => x !== valeur) : [...actuel, valeur];
      return { ...f, valeurs: { ...f.valeurs, [k]: suivant } };
    });
  }

  async function enregistrer(e) {
    e.preventDefault();
    const champNumeroSalle = champs.find((c) => c.salleNumero);
    if (champNumeroSalle && !/^\d{3}$/.test(form.valeurs[champNumeroSalle.k])) {
      setMessage({ type: 'err', texte: t('Le numéro de salle doit comporter exactement 3 chiffres.') });
      return;
    }
    const valeurs = Object.fromEntries(
      Object.entries(form.valeurs).map(([k, v]) => [
        k,
        champNumeroSalle?.k === k ? `Salle ${v}` : v,
      ])
    );
    const champMultiFiltre = champs.find((champ) => champ.type === 'multi' && champ.selonFiltres);
    const filtresDeClasseActifs = ['niveau', 'parcours', 'groupe']
      .some((cle) => valeursFiltres[cle]);
    if (!form.id && champMultiFiltre && filtresDeClasseActifs) {
      const classesCorrespondantes = (optionsSrc[champMultiFiltre.source] || [])
        .filter((option) => correspondAuxFiltres(option, valeursFiltres));
      if (!classesCorrespondantes.length) {
        setMessage({ type: 'err', texte: t('Aucune classe ne correspond aux filtres actifs.') });
        return;
      }
      valeurs[champMultiFiltre.k] = classesCorrespondantes.map((option) => option.valeur);
    }
    if (['enseignants', 'matieres'].includes(ressource)) valeurs.semestre_actif = semestre;
    setOccupe(true);
    setMessage(null);
    try {
      if (form.id) await api.put(`/ref/${ressource}/${form.id}`, valeurs);
      else await api.post(`/ref/${ressource}`, { ...valeurs, annee_id: anneeId });
      setForm(null);
      await charger();
      setMessage({ type: 'ok', texte: t('Enregistré.') });
    } catch (err) {
      erreur(err);
    } finally {
      setOccupe(false);
    }
  }

  async function supprimer(ligne) {
    setASupprimer(ligne);
  }

  async function confirmerSuppression() {
    const ligne = aSupprimer;
    if (!ligne) return;
    setMessage(null);
    try {
      await api.delete(`/ref/${ressource}/${ligne.id}`);
      setForm(null);
      await charger();
      setMessage({ type: 'ok', texte: t('Supprimé.') });
    } catch (err) {
      erreur(err);
    }
  }

  async function importerFichierEtudiants(e) {
    const fichier = e.target.files?.[0];
    e.target.value = '';
    if (!fichier) return;
    if (fichier.size > 10 * 1024 * 1024) {
      setMessage({ type: 'err', texte: t('Le fichier Excel ne doit pas dépasser 10 Mo.') });
      return;
    }

    setOccupe(true);
    setMessage(null);
    try {
      const classeur = XLSX.read(await fichier.arrayBuffer(), { type: 'array' });
      const nomFeuille = classeur.SheetNames[0];
      if (!nomFeuille) throw new Error(t('Le fichier Excel ne contient aucune feuille.'));
      const lignes = XLSX.utils.sheet_to_json(classeur.Sheets[nomFeuille], {
        header: 1,
        defval: '',
        raw: false,
        blankrows: true,
      });
      if (lignes.length < 2) throw new Error(t('Le fichier Excel ne contient aucun étudiant.'));

      const normaliserEntete = (valeur) => String(valeur ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      const aliasColonnes = {
        matricule: ['matricule', 'numero', 'numero matricule', 'n matricule', 'matricule etudiant', 'numero etudiant'],
        nom: ['nom', 'nom complet', 'nom et prenom', 'nom prenom', 'nom etudiant'],
        niveau: ['niveau', 'niveau etude'],
        parcours: ['parcours', 'filiere', 'filiere parcours'],
        groupe: ['groupe', 'group'],
      };
      const entetes = lignes[0].map(normaliserEntete);
      const colonnes = Object.fromEntries(Object.entries(aliasColonnes).map(([champ, alias]) => [
        champ,
        entetes.findIndex((entete) => alias.includes(entete)),
      ]));
      const colonnesManquantes = Object.entries(colonnes)
        .filter(([, index]) => index < 0)
        .map(([champ]) => champ);
      if (colonnesManquantes.length) {
        throw new Error(
          `${t('Colonnes obligatoires manquantes :')} ${colonnesManquantes.join(', ')}.`
        );
      }

      const etudiants = lignes.slice(1)
        .map((ligne, index) => ({
          ...Object.fromEntries(
            Object.entries(colonnes).map(([champ, colonne]) => [champ, String(ligne[colonne] ?? '').trim()])
          ),
          ligne_excel: index + 2,
        }))
        .filter((etudiant) => Object.entries(etudiant)
          .some(([champ, valeur]) => champ !== 'ligne_excel' && valeur));
      if (!etudiants.length) throw new Error(t('Le fichier Excel ne contient aucun étudiant.'));
      if (etudiants.length > 5000) {
        throw new Error(t('Le fichier ne peut pas contenir plus de 5 000 lignes.'));
      }

      const { data } = await api.post('/ref/etudiants/import', { annee_id: anneeId, etudiants });
      await charger();
      const detailsErreurs = data.erreurs
        .slice(0, 3)
        .map((ligne) => `${t('Ligne')} ${ligne.ligne} : ${t(ligne.erreur)}`)
        .join(' ; ');
      const complementErreurs = data.nombreErreurs > 3
        ? ` ${t('et')} ${data.nombreErreurs - 3} ${t('autre(s) ligne(s) à corriger')}.`
        : '';
      setMessage({
        type: data.nombreErreurs ? 'err' : 'ok',
        texte: `${data.ajoutes} ${t('étudiant(s) ajouté(s)')}, ${data.doublons} ${t('déjà présent(s) ignoré(s)')}, ${data.nombreErreurs} ${t('ligne(s) invalide(s)')}.${detailsErreurs ? ` ${detailsErreurs}.${complementErreurs}` : ''}`,
      });
    } catch (err) {
      if (err.response) erreur(err);
      else setMessage({ type: 'err', texte: err.message || t('Impossible de lire ce fichier Excel.') });
    } finally {
      setOccupe(false);
    }
  }

  return (
    <div className="pr pr-catalogue">
      <div className="pr-catalogue-barre">
        <div className="pr-recherche-conteneur">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="pr-recherche"
            placeholder={t(placeholderRecherche)}
            aria-label={t('Rechercher')}
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />
        </div>
        <div className="pr-outils-tableau" ref={outilsTableauRef}>
          {filtres.length > 0 && (
            <div className="pr-menu-ancre">
              <button
                type="button"
                className={`pr-outil ${filtresOuverts ? 'actif' : ''}`}
                aria-expanded={filtresOuverts}
                onClick={() => {
                  setFiltresOuverts((ouvert) => !ouvert);
                  setColonnesOuvertes(false);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M7 12h10m-7 5h4" />
                </svg>
                {t('Filtres')}
                {nombreFiltresActifs > 0 && <span className="pr-compte-filtre">{nombreFiltresActifs}</span>}
              </button>
              {filtresOuverts && (
                <div className="pr-menu-tableau pr-menu-filtres">
                  <b>{t('Filtres')}</b>
                  <div className="pr-filtres">
                    {filtres.map((f) => {
                      const valeur = valeursFiltres[f.k] || '';
                      const optionsFiltre = f.source ? optionsSrc[f.source] || [] : optionsDe(f, valeursFiltres, optionsSrc);
                      const optionsAffichees = f.sansGroupe
                        ? [...new Map(optionsFiltre.map((option) => [
                          `${option.niveau}|${option.parcours}`,
                          {
                            valeur: `${option.niveau}|${option.parcours}`,
                            label: `${option.niveau} · ${libelleParcours(option.parcours)}`,
                          },
                        ])).values()]
                        : optionsFiltre;
                      return (
                        <label key={f.k} className="pr-filtre">
                          <span>{t(f.label)}</span>
                          <select value={valeur} onChange={(e) => changerFiltre(f.k, e.target.value)}>
                            <option value="">{t('Tous')}</option>
                            {optionsAffichees.map((o) => (
                              <option key={o.valeur} value={o.valeur}>{t(formaterParcours(o.label))}</option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                  <div className="pr-menu-bas">
                    <span>{nombreFiltresActifs ? `${nombreFiltresActifs} filtre(s) actif(s)` : 'Aucun filtre actif'}</span>
                    {filtresActifs && <button type="button" onClick={toutEffacer}>{t('Tout effacer')}</button>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pr-menu-ancre">
            <button
              type="button"
              className={`pr-outil pr-outil-icone ${colonnesOuvertes ? 'actif' : ''}`}
              aria-label={t('Choisir les colonnes affichées')}
              aria-expanded={colonnesOuvertes}
              title={t('Choisir les colonnes affichées')}
              onClick={() => {
                setColonnesOuvertes((ouvert) => !ouvert);
                setFiltresOuverts(false);
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M9 4v16m6-16v16" />
              </svg>
            </button>
            {colonnesOuvertes && (
              <div className="pr-menu-tableau pr-menu-colonnes" role="group" aria-label={t('Colonnes affichées')}>
                <b>{t('Colonnes affichées')}</b>
                {colonnes.map((c) => {
                  const cochee = !colonnesMasquees.includes(c.k);
                  return (
                    <label key={c.k}>
                      <input
                        type="checkbox"
                        checked={cochee}
                        disabled={cochee && colonnesActives.length === 1}
                        onChange={() => setColonnesMasquees((masquees) =>
                          cochee ? [...masquees, c.k] : masquees.filter((k) => k !== c.k)
                        )}
                      />
                      <span>{t(c.label)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {importerEtudiants && (
            <>
              <input
                ref={fichierExcelRef}
                type="file"
                accept=".xlsx,.xls"
                hidden
                onChange={importerFichierEtudiants}
                aria-label={t('Choisir un fichier Excel')}
              />
              <button
                type="button"
                className="pr-btn pr-importer"
                onClick={() => fichierExcelRef.current?.click()}
                disabled={!anneeId || occupe}
                title={t('Colonnes requises : Matricule, Nom, Niveau, Parcours, Groupe')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 16V4m0 0L7 9m5-5 5 5" />
                  <path d="M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
                </svg>
                {t('Importer Excel')}
              </button>
            </>
          )}

          <button
            type="button"
            className="pr-btn pr-ajout"
            onClick={ouvrirAjout}
            disabled={!anneeId || occupe}
            title={t(ajouter)}
            aria-label={t(ajouter)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className="pr-ajout-texte">{t(ajouter)}</span>
          </button>
        </div>
      </div>

      {!anneeId && (
        <div className="pr-msg err" role="status">
          {t('Aucune année sélectionnée')}
        </div>
      )}

      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={message.texte}
          onClose={() => setMessage(null)}
        />
      )}

      {/* ---------- tableau ---------- */}
      <section className="pr-tableau" aria-label={`${t('Tableau des')} ${t(unite)}`}>
        <table>
          <thead>
            <tr>
              {colonnesActives.map((c) => (
                <th
                  key={c.k}
                  aria-sort={tri?.k === c.k ? (tri.desc ? 'descending' : 'ascending') : 'none'}
                >
                  <button
                    type="button"
                    className="pr-tri"
                    aria-label={`${t('Trier par')} ${t(c.label)}`}
                    onClick={() => setTri((actuel) => ({
                      k: c.k,
                      desc: actuel?.k === c.k ? !actuel.desc : false,
                    }))}
                  >
                    {t(c.label)}
                    <span
                      className={tri?.k === c.k && !tri.desc ? 'pr-tri-fleche pr-tri-fleche-haut' : 'pr-tri-fleche'}
                      aria-hidden="true"
                    />
                  </button>
                </th>
              ))}
              <th aria-label={t('Actions')}></th>
            </tr>
          </thead>
          <tbody>
            {lignesTriees.map((l) => (
              <tr key={l.id}>
                {colonnesActives.map((c) => (
                  <td key={c.k} data-label={t(c.label)}>
                    {c.avatar ? (
                      <div className="pr-cellule">
                        {typeof c.avatar === 'function'
                          ? c.avatar(l) || <span className={`pr-av ${c.avatarCouleur ? couleurInitiales(l[c.k]) : ''}`}>{initiales(l[c.k])}</span>
                          : <span className={`pr-av ${c.avatarCouleur ? couleurInitiales(l[c.k]) : ''}`}>{initiales(l[c.k])}</span>}
                        <b>{formaterParcours(c.prefixe ? `${l[c.prefixe]} ${l[c.k]}` : l[c.k])}</b>
                      </div>
                    ) : c.rendu ? (
                      c.rendu(l)
                    ) : (
                      c.prefixe && l[c.k]
                        ? formaterParcours(`${l[c.prefixe]} ${l[c.k]}`)
                        : formaterParcours(l[c.k] ?? '—')
                    )}
                  </td>
                ))}
                <td className="pr-actions-ligne" data-label={t('Actions')}>
                  <button
                    type="button"
                    className="pr-ico pr-modifier"
                    onClick={() => ouvrirModif(l)}
                    title="Modifier"
                    aria-label={`Modifier ${l.nom || l.intitule || 'cet élément'}`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="pr-ico pr-supprimer"
                    onClick={() => supprimer(l)}
                    title={t('Supprimer')}
                    aria-label={`${t('Supprimer')} ${l.nom || l.intitule || t('cet élément')}`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="m19 6-1 14H6L5 6" />
                      <path d="M10 11v5M14 11v5" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!chargement && anneeId && !visibles.length && (
          <div className="pr-vide">
            <span className="pr-vide-icone" aria-hidden="true">∅</span>
            {filtresActifs || (!serveur && recherche.trim())
              ? t('Aucun résultat pour ces filtres ou cette recherche.')
              : `${t('Rien pour l’année')} ${annee.libelle}.`}
          </div>
        )}
        {chargement && anneeId && <div className="pr-vide">{t('Chargement…')}</div>}
      </section>

      {/* ---------- formulaire en fenêtre ---------- */}
      {form && (
        <div className="pr-fond" onMouseDown={(e) => e.target === e.currentTarget && setForm(null)}>
          <form className="pr-form" onSubmit={enregistrer} role="dialog" aria-modal="true">
            <div className="pr-form-tete">
              <div className="pr-form-identite">
                <span className="pr-form-av" aria-hidden="true">
                  {form.id
                    ? initiales(form.valeurs.nom || form.valeurs.intitule || form.valeurs.matricule)
                    : '+'}
                </span>
                <div>
                  <h3>{t(form.id ? 'Modifier' : ajouter)}</h3>
                </div>
              </div>
              <button type="button" className="pr-fermer" aria-label={t('Fermer')} onClick={() => setForm(null)}>
                ×
              </button>
            </div>

            <div className="pr-champs">
              {champs.map((c, i) => {
                // cases à cocher (plusieurs choix)
                if (c.type === 'multi') {
                  const choixSource = c.source ? optionsSrc[c.source] || [] : optionsDe(c, form.valeurs);
                  const filtresDeClasseActifs = ['niveau', 'parcours', 'groupe']
                    .some((cle) => valeursFiltres[cle]);
                  const choixBruts = c.selonFiltres && !form.id && filtresDeClasseActifs
                    ? choixSource.filter((option) => correspondAuxFiltres(option, valeursFiltres))
                    : choixSource;
                  const choix = c.seulementDisponibles
                    ? choixBruts.filter((option) => !option.attribuee_a || String(option.attribuee_a) === String(form.id))
                    : choixBruts;
                  const groupes = choix.reduce((acc, option) => {
                    const groupe = option.groupe || '';
                    if (!acc.has(groupe)) acc.set(groupe, []);
                    acc.get(groupe).push(option);
                    return acc;
                  }, new Map());
                  const selection = c.selonFiltres && !form.id && filtresDeClasseActifs
                    ? choix.map((option) => option.valeur)
                    : form.valeurs[c.k] || [];
                  const niveauxChoisis = new Set(
                    choix.filter((option) => selection.includes(option.valeur)).map((option) => option.niveau)
                  );
                  const selectionCount = c.regrouperNiveaux
                    ? regrouperClassesParNiveau(choix).reduce(
                        (total, [, parcours]) => total + [...parcours.values()].filter((options) => options.some((o) => selection.includes(o.valeur))).length,
                        0
                      )
                    : selection.length;
                  const basculerGroupe = (options) => setForm((actuel) => {
                    const ids = options.map((option) => option.valeur);
                    const valeurs = new Set(actuel.valeurs[c.k] || []);
                    const retirer = ids.some((id) => valeurs.has(id));
                    ids.forEach((id) => retirer ? valeurs.delete(id) : valeurs.add(id));
                    return { ...actuel, valeurs: { ...actuel.valeurs, [c.k]: [...valeurs] } };
                  });
                  const contenuMenu = c.regrouperNiveaux ? (
                    <div className="pr-niveaux-menu">
                      {regrouperClassesParNiveau(choix).map(([niveau, parcours]) => (
                        <details key={niveau} className="pr-niveau-menu">
                          <summary>
                            <span>{niveau}</span>
                            <small>{[...parcours.values()].filter((options) => options.some((o) => selection.includes(o.valeur))).length} / {parcours.size}</small>
                          </summary>
                          <div className="pr-options-parcours">
                            {[...parcours.entries()].map(([parcours, options]) => (
                              <label
                                key={parcours}
                                className="pr-case"
                                title={c.memeNiveau && niveauxChoisis.size > 0 && !niveauxChoisis.has(niveau)
                                  ? 'Une matière doit rester dans un seul niveau.'
                                  : undefined}
                              >
                                <input
                                  type="checkbox"
                                  checked={options.some((option) => selection.includes(option.valeur))}
                                  disabled={Boolean(c.selonFiltres && !form.id && filtresDeClasseActifs) ||
                                    Boolean(c.memeNiveau && niveauxChoisis.size > 0 && !niveauxChoisis.has(niveau))}
                                  onChange={() => basculerGroupe(options)}
                                />
                                {formaterParcours(parcours)}
                              </label>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>
                  ) : c.optionsEnLigne ? (
                    <div className="pr-options-en-ligne">
                      {choix.map((option) => (
                        <label key={option.valeur} className="pr-option-en-ligne" title={t(formaterParcours(option.label))}>
                          <input
                            type="checkbox"
                            checked={selection.includes(option.valeur)}
                            onChange={() => basculerMulti(c.k, option.valeur)}
                          />
                          <span>{t(formaterParcours(option.label))}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="pr-multi-groupes">
                      {[...groupes.entries()].map(([groupe, options]) => (
                        <div className="pr-multi-groupe" key={groupe || 'autres'}>
                          {groupe && <b>{groupe}</b>}
                          <div className="pr-multi">
                            {options.map((option) => (
                              <label key={option.valeur} className="pr-case">
                                <input
                                  type="checkbox"
                                  checked={selection.includes(option.valeur)}
                                  onChange={() => basculerMulti(c.k, option.valeur)}
                                />
                                {t(option.label)}
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                  return (
                    <div key={c.k} className="pr-champ pr-champ-large">
                      <span>{t(c.label)}</span>
                      {c.menuDeroulant ? (
                        <details className={`pr-multi-menu ${c.menuClasse || ''}`}>
                          <summary>
                            <span>{t(c.menuLabel || 'Sélectionner')}</span>
                            <small>{selectionCount ? `${selectionCount} ${t('sélectionné(s)')}` : t('Aucun choix')}</small>
                          </summary>
                          <div className="pr-multi-menu-contenu">
                            {choix.length ? (
                              contenuMenu
                            ) : (
                              <span className="pr-gris">{t(c.aucunChoix || 'Aucun choix disponible pour cette année.')}</span>
                            )}
                          </div>
                          {c.selonFiltres && !form.id && filtresDeClasseActifs && (
                            <small className="pr-multi-menu-aide">{t('Les classes correspondant aux filtres seront liées automatiquement.')}</small>
                          )}
                        </details>
                      ) : (
                        <div className="pr-multi-groupes">
                          {contenuMenu}
                          {!choix.length && <span className="pr-gris">{t(c.aucunChoix || 'Aucun choix disponible pour cette année.')}</span>}
                        </div>
                      )}
                    </div>
                  );
                }

                // liste déroulante
                if (c.options) {
                  const choix = optionsDe(c, form.valeurs, sourcesFormulaire);
                  const valeurFixeeParFiltre = !form.id && Boolean(valeursFiltres[c.k]);
                  return (
                    <label key={c.k} className={`pr-champ ${valeurFixeeParFiltre ? 'pr-champ-filtre-fixe' : ''}`}>
                      <span>{t(c.label)}</span>
                      <select
                        value={form.valeurs[c.k]}
                        onChange={(e) => changer(c.k, e.target.value)}
                        disabled={!choix.length || valeurFixeeParFiltre}
                        required={c.vide !== undefined}
                      >
                        {c.vide !== undefined && (
                          <option value="">{t(choix.length ? c.vide : c.videSans || c.vide)}</option>
                        )}
                        {choix.map((o) => (
                          <option key={o.valeur} value={o.valeur}>
                            {t(formaterParcours(o.label))}
                          </option>
                        ))}
                      </select>
                      {valeurFixeeParFiltre && (
                        <small className="pr-champ-filtre-aide">{t('Valeur fixée par le filtre actif')}</small>
                      )}
                    </label>
                  );
                }

                const valeurFixeeParFiltre = !form.id && Boolean(valeursFiltres[c.k]);
                const afficherSuffixe = !form.id
                  && c.suffixeSelon
                  && Object.entries(c.suffixeSelon).every(([cle, valeur]) => form.valeurs[cle] === valeur);
                return (
                  <label key={c.k} className={`pr-champ ${valeurFixeeParFiltre ? 'pr-champ-filtre-fixe' : ''}`}>
                    <span>{t(c.label)}</span>
                    {afficherSuffixe ? (
                      <span className="pr-input-suffixe">
                        <input
                          autoFocus={i === 0}
                          type={c.type || 'text'}
                          disabled={valeurFixeeParFiltre}
                          min={c.type === 'number' ? 1 : undefined}
                          inputMode={c.inputMode}
                          maxLength={c.maxLength}
                          pattern={c.pattern}
                          required={c.required}
                          placeholder={t(c.placeholder)}
                          value={form.valeurs[c.k]}
                          onChange={(e) => changer(c.k, c.salleNumero ? e.target.value.replace(/\D/g, '').slice(0, 3) : e.target.value)}
                        />
                        <span>H-F</span>
                      </span>
                    ) : (
                      <input
                        autoFocus={i === 0}
                        type={c.type || 'text'}
                        disabled={valeurFixeeParFiltre}
                        min={c.type === 'number' ? 1 : undefined}
                        inputMode={c.inputMode}
                        maxLength={c.maxLength}
                        pattern={c.pattern}
                        required={c.required}
                        placeholder={t(c.placeholder)}
                        value={form.valeurs[c.k]}
                        onChange={(e) => changer(c.k, c.salleNumero ? e.target.value.replace(/\D/g, '').slice(0, 3) : e.target.value)}
                      />
                    )}
                    {valeurFixeeParFiltre && (
                      <small className="pr-champ-filtre-aide">{t('Valeur fixée par le filtre actif')}</small>
                    )}
                  </label>
                );
              })}
            </div>

            <div className="pr-actions">
              {form.id && (
                <button
                  type="button"
                  className="pr-btn-suppr"
                  onClick={() => supprimer({ id: form.id, ...form.valeurs })}
                >
                  {t('Supprimer')}
                </button>
              )}
              <div className="pr-actions-droite">
                <button type="button" className="pr-btn pr-btn-clair" onClick={() => setForm(null)}>
                  {t('Annuler')}
                </button>
                <button type="submit" className="pr-btn" disabled={occupe}>
                  {t(occupe ? 'Enregistrement…' : 'Enregistrer')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {aSupprimer && (
        <ConfirmationDialog
          title={t('Supprimer cet élément ?')}
          message={`${t('« Élément sélectionné » sera supprimé définitivement.').replace('Élément sélectionné', aSupprimer.nom || aSupprimer.intitule || t('Cet élément'))}`}
          onCancel={() => setASupprimer(null)}
          onConfirm={confirmerSuppression}
        />
      )}
    </div>
  );
}