const PARCOURS_PAR_NIVEAU = {
  L1: ['PRO', 'IG', 'MDI'],
  L2: ['GB', 'SR', 'IG', 'MDI'],
  L3: ['GB', 'SR', 'IG', 'MDI'],
  M1: ['SR', 'GB', 'IG', 'OCC', 'GID'],
  M2: ['SR', 'GB', 'IG', 'OCC', 'GID'],
};

const PARCOURS_L1_COMMUNS = ['PRO', 'IG'];
const estParcoursL1Commun = (parcours) => {
  const code = String(parcours || '').toUpperCase();
  return PARCOURS_L1_COMMUNS.includes(code === 'ISII' ? 'IG' : code)
    || ['PRO/ISSI', 'PRO/ISII'].includes(code);
};

module.exports = {
  NIVEAUX: ['L1', 'L2', 'L3', 'M1', 'M2'],
  PARCOURS: [...new Set(Object.values(PARCOURS_PAR_NIVEAU).flat())],
  PARCOURS_PAR_NIVEAU,
  PARCOURS_L1_COMMUNS,
  estParcoursL1Commun,
  MODES: ['nr', 'np'], // nr : normale + rattrapage, np : normale + projet
};