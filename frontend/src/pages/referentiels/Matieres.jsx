import PageReferentiel from '../../components/PageReferentiel';
import {
  formaterParcours,
  OPTIONS_NIVEAUX,
  optionsParcoursFiltre,
} from '../../constantes';

const MODES = [
  { valeur: 'nr', label: 'Avec rattrapage' },
  { valeur: 'np', label: 'Avec projet' },
];

function libellesClasses(classes = []) {
  const libelles = new Set();
  let niveauUn = false;
  classes.forEach((classe) => {
    if (classe.niveau === 'L1') niveauUn = true;
    else libelles.add(`${classe.niveau} · ${formaterParcours(classe.parcours)}`);
  });
  if (niveauUn) libelles.add('L1 · PRO/ISSI');
  return [...libelles];
}

const CHAMPS = [
  { k: 'intitule', label: 'Intitulé', placeholder: 'Base de données' },
  {
    k: 'classes',
    label: 'Classes concernées',
    type: 'multi',
    menuDeroulant: true,
    menuClasse: 'pr-multi-menu-classes',
    menuLabel: 'Niveaux et parcours',
    source: 'classes',
    depuisLigne: 'classes_ids',
    selonFiltres: true,
    memeNiveau: true,
    regrouperNiveaux: true,
    aucunChoix: 'Aucun choix disponible pour cette année.',
  },
  { k: 'mode_evaluation', label: 'Mode d’évaluation', options: MODES, defaut: 'nr' },
];

const COLONNES = [
  { k: 'intitule', label: 'Intitulé' },
  {
    k: 'classes',
    label: 'Niveau · Parcours',
    rendu: (l) =>
      l.classes?.length ? (
        <div className="pr-badges">
          {libellesClasses(l.classes).map((libelle) => (
            <span key={libelle} className="pr-badge info">{libelle}</span>
          ))}
        </div>
      ) : (
        <span className="pr-gris">Aucune classe liée</span>
      ),
  },
  {
    k: 'mode_evaluation',
    label: 'Mode d’évaluation',
    rendu: (l) => (
      <span className={`pr-badge ${l.mode_evaluation === 'nr' ? 'rattrapage mode-evaluation-rattrapage' : 'info mode-evaluation-projet'}`}>
        {MODES.find((m) => m.valeur === l.mode_evaluation)?.label || l.mode_evaluation}
      </span>
    ),
  },
];

const FILTRES = [
  { k: 'niveau', label: 'Niveau', options: OPTIONS_NIVEAUX },
  { k: 'parcours', label: 'Parcours', options: optionsParcoursFiltre },
];

export default function Matieres() {
  return (
    <PageReferentiel
      ressource="matieres"
      ajouter="Ajouter une matière"
      champs={CHAMPS}
      colonnes={COLONNES}
      filtres={FILTRES}
    />
  );
}
