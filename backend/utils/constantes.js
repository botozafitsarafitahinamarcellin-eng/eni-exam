const PARCOURS_PAR_NIVEAU = {
  L1: ['PRO', 'IG'],
  L2: ['GB', 'SR', 'IG'],
  L3: ['GB', 'SR', 'IG'],
  M1: ['SR', 'GB', 'IG', 'OCC', 'GID'],
  M2: ['SR', 'GB', 'IG', 'OCC', 'GID'],
};

module.exports = {
  NIVEAUX: ['L1', 'L2', 'L3', 'M1', 'M2'],
  PARCOURS: [...new Set(Object.values(PARCOURS_PAR_NIVEAU).flat())],
  PARCOURS_PAR_NIVEAU,
  MODES: ['nr', 'np'], // nr : normale + rattrapage, np : normale + projet
};