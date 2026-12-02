import PageReferentiel from '../../components/PageReferentiel';
import {
  formaterParcours,
  estParcoursL1Commun,
  libelleParcoursNiveau,
  OPTIONS_NIVEAUX,
  optionsParcoursFiltre,
} from '../../constantes';

const CHAMPS = [
  {
    k: 'titre',
    label: 'Titre',
    defaut: 'Pr',
    options: [
      { valeur: 'Pr', label: 'Professeur' },
      { valeur: 'Dr', label: 'Docteur' },
      { valeur: 'Mr', label: 'Monsieur' },
      { valeur: 'Mme', label: 'Madame' },
    ],
  },
  { k: 'nom', label: 'Nom', placeholder: 'Randria' },
  { k: 'contact', label: 'Contact (facultatif)', placeholder: '034 00 000 01' },
  {
    k: 'matieres',
    label: 'Matière',
    type: 'multi',
    menuDeroulant: true,
    optionsEnLigne: true,
    menuLabel: 'Choisir les matières disponibles',
    seulementDisponibles: true,
    source: 'matieres',
    depuisLigne: 'matieres_cles',
    aucunChoix: 'Toutes les matières disponibles ont déjà un enseignant attribué.',
  },
];

const FILTRES = [
  { k: 'niveau', label: 'Niveau', options: OPTIONS_NIVEAUX },
  { k: 'parcours', label: 'Parcours', options: optionsParcoursFiltre },
];

const niveauClasse = (classe) => {
  const niveau = String(classe).match(/^(L[1-3]|M[12])\b/)?.[1];
  return niveau ? `enseignant-classe-${niveau.toLowerCase()}` : '';
};

function classesEnBadges(liste = []) {
  const classes = new Set(liste);
  const libelles = [...classes].map((classe) => {
    const [niveau, parcours] = String(classe).split(' ');
    return niveau === 'L1' && estParcoursL1Commun(parcours)
      ? 'L1 · PRO/ISSI'
      : `${niveau} · ${formaterParcours(libelleParcoursNiveau(niveau, parcours))}`;
  });
  return [...new Set(libelles)].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
}

const badges = (liste, avecCouleurNiveau = false) =>
  liste && liste.length ? (
    <div className="pr-badges">
      {(avecCouleurNiveau ? classesEnBadges(liste) : [...new Set(liste)]).map((x) => (
        <span key={x} className={`pr-badge info ${avecCouleurNiveau ? niveauClasse(x) : ''}`}>
          {avecCouleurNiveau ? formaterParcours(x) : x}
        </span>
      ))}
    </div>
  ) : (
    <span className="pr-gris">—</span>
  );

const COLONNES = [
  { k: 'nom', label: 'Nom', avatar: true, avatarCouleur: true, prefixe: 'titre' },
  { k: 'contact', label: 'Contact' },
  { k: 'matieres', label: 'Matières', rendu: (l) => badges(l.matieres) },
  { k: 'classes', label: 'Classes', rendu: (l) => badges(l.classes, true) },
];

export default function Enseignants() {
  return (
    <PageReferentiel
      ressource="enseignants"
      ajouter="Ajouter un enseignant"
      champs={CHAMPS}
      colonnes={COLONNES}
      filtres={FILTRES}
      serveur
      unite="enseignant(s)"
      placeholderRecherche="Rechercher un enseignant…"
    />
  );
}
