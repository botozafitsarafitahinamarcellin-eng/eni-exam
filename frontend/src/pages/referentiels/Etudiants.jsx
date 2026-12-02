import PageReferentiel from '../../components/PageReferentiel';
import {
  GROUPES,
  OPTIONS_NIVEAUX,
  formaterMatricule,
  libelleParcours,
  optionsParcoursEtudiant,
  optionsParcoursFiltreEtudiants,
} from '../../constantes';

const CHAMPS = [
  {
    k: 'matricule',
    label: 'Numéro (matricule)',
    placeholder: '2090',
    suffixeSelon: { parcours: 'IG' },
  },
  { k: 'nom', label: 'Nom' },
  { k: 'niveau', label: 'Niveau', options: OPTIONS_NIVEAUX, vide: 'Choisir le niveau…' },
  {
    k: 'parcours',
    label: 'Parcours',
    options: optionsParcoursEtudiant,
    vide: 'Choisir le parcours…',
    videSans: 'Aucun choix disponible pour cette année.',
  },
  { k: 'groupe', label: 'Groupe', options: GROUPES, vide: 'Choisir le groupe…' },
];

const FILTRES = [
  { k: 'niveau', label: 'Niveau', options: OPTIONS_NIVEAUX },
  { k: 'parcours', label: 'Parcours', options: optionsParcoursFiltreEtudiants },
  { k: 'groupe', label: 'Groupe', options: GROUPES },
  {
    k: 'enrole',
    label: 'Enrôlement',
    options: [
      { valeur: 'true', label: 'Déjà enrôlé' },
      { valeur: 'false', label: 'À enrôler' },
    ],
  },
];

function afficherMatricule(etudiant) {
  return formaterMatricule(etudiant.matricule, etudiant.parcours) || '—';
}

const COLONNES = [
  { k: 'matricule', label: 'Numéro', rendu: afficherMatricule },
  {
    k: 'nom',
    label: 'Nom',
    avatar: (etudiant) => etudiant.enrole && etudiant.photo_faciale
      ? <img className="pr-av pr-av-photo" src={etudiant.photo_faciale} alt={`Visage de ${etudiant.nom}`} />
      : null,
  },
  { k: 'niveau', label: 'Niveau' },
  { k: 'parcours', label: 'Parcours', rendu: (etudiant) => libelleParcours(etudiant.parcours) },
  {
    k: 'groupe',
    label: 'Groupe',
    rendu: (l) => GROUPES.find((g) => g.valeur === l.groupe)?.label || l.groupe,
  },
  {
    k: 'enrole',
    label: 'Visage',
    rendu: (l) => (
      <span className={`pr-badge ${l.enrole ? 'etudiant-enrole' : 'etudiant-a-enroler'}`}>
        {l.enrole ? 'Enrôlé' : 'À enrôler'}
      </span>
    ),
  },
];

export default function Etudiants() {
  return (
    <PageReferentiel
      ressource="etudiants"
      ajouter="Ajouter un étudiant"
      champs={CHAMPS}
      colonnes={COLONNES}
      filtres={FILTRES}
      serveur
      importerEtudiants
      unite="étudiant(s)"
      placeholderRecherche="Rechercher par nom ou numéro…"
    />
  );
}