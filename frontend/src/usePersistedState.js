import { useEffect, useState } from 'react';

function lireValeur(cle, valeurInitiale) {
  try {
    const stockee = localStorage.getItem(cle);
    return stockee === null ? valeurInitiale : JSON.parse(stockee);
  } catch {
    return valeurInitiale;
  }
}

export default function usePersistedState(cle, valeurInitiale) {
  const [valeur, setValeur] = useState(() => lireValeur(cle, valeurInitiale));

  useEffect(() => {
    try {
      localStorage.setItem(cle, JSON.stringify(valeur));
    } catch {
      // Storage may be unavailable in private or restricted browsing contexts.
    }
  }, [cle, valeur]);

  return [valeur, setValeur];
}