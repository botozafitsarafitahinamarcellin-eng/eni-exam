// Niveaux, parcours et groupes de l'ENI
export const NIVEAUX = ['L1', 'L2', 'L3', 'M1', 'M2'];

const LIBELLES_PARCOURS = {
  IG: 'ISII',
  GB: 'ILSI',
  SR: 'ISRI',
  PRO: 'PRO',
  Pro: 'PRO',
};

export const libelleParcours = (parcours) => LIBELLES_PARCOURS[parcours] || parcours;
export const formaterMatricule = (matricule, parcours) => {
  const numero = String(matricule || '').trim();
  const estISII = ['IG', 'ISII'].includes(String(parcours || '').toUpperCase());
  return estISII && numero && !/\s+H-F$/i.test(numero) ? `${numero} H-F` : numero;
};
export const libelleParcoursNiveau = (niveau, parcours) => (
  niveau === 'L1' && estParcoursL1Commun(parcours)
    ? 'PRO/ISSI'
    : libelleParcours(parcours)
);
export const formaterParcours = (texte) => String(texte ?? '')
  .replace(/\b(IG|GB|SR|PRO|Pro)\b/g, (code) => libelleParcours(code));

export const PARCOURS_PAR_NIVEAU = {
  L1: ['PRO', 'IG', 'MDI'],
  L2: ['GB', 'SR', 'IG', 'MDI'],
  L3: ['GB', 'SR', 'IG', 'MDI'],
  M1: ['SR', 'GB', 'IG', 'OCC', 'GID'],
  M2: ['SR', 'GB', 'IG', 'OCC', 'GID'],
};

export const PARCOURS_L1_COMMUNS = ['PRO', 'IG'];
export const estParcoursL1Commun = (parcours) => {
  const code = String(parcours || '').toUpperCase();
  return PARCOURS_L1_COMMUNS.includes(code === 'ISII' ? 'IG' : code)
    || ['PRO/ISSI', 'PRO/ISII'].includes(code);
};

// tous les parcours possibles (utilisé quand aucun niveau n'est choisi dans les filtres)
export const TOUS_PARCOURS = [...new Set(Object.values(PARCOURS_PAR_NIVEAU).flat())];

// Chaque niveau a 2 groupes. La valeur enregistrée est G1 ou G2.
export const GROUPES = [
  { valeur: 'G1', label: 'Groupe 1' },
  { valeur: 'G2', label: 'Groupe 2' },
];

export const OPTIONS_NIVEAUX = NIVEAUX.map((n) => ({ valeur: n, label: n }));

// parcours possibles pour un niveau donné (liste vide si aucun niveau)
export const optionsParcours = (valeurs) =>
  (PARCOURS_PAR_NIVEAU[valeurs.niveau] || []).map((p) => ({ valeur: p, label: libelleParcours(p) }));

// idem pour les filtres : tous les parcours si aucun niveau n'est choisi
export const optionsParcoursFiltre = (valeurs) =>
  (valeurs.niveau ? PARCOURS_PAR_NIVEAU[valeurs.niveau] : TOUS_PARCOURS)
    .map((p) => ({ valeur: p, label: libelleParcours(p) }));

export const optionsParcoursEtudiant = (valeurs) =>
  optionsParcours(valeurs);

export const optionsParcoursFiltreEtudiants = (valeurs) =>
  optionsParcoursFiltre(valeurs);

// Une couleur par niveau (dans une salle, chaque classe a un niveau différent : les couleurs ne se mélangent pas)
export const COULEURS_NIVEAU = {
  L1: { fond: '#E8F0FA', trait: '#4A86C5', texte: '#1F4B7A' },
  L2: { fond: '#E3F6EC', trait: '#12A874', texte: '#0B6B4C' },
  L3: { fond: '#EFE9FB', trait: '#7B5CD6', texte: '#4B33A0' },
  M1: { fond: '#FDEAE4', trait: '#DE4B26', texte: '#9E3217' },
  M2: { fond: '#FDE8EF', trait: '#D6457A', texte: '#8F2350' },
};