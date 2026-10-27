import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';

const AnneeContext = createContext(null);
const CLE = 'annee-choisie';
const CLE_PREFERENCES = 'preferences-annee-par-role';
const CLE_SEMESTRES = 'semestres-choisis';

function lirePreferences(role) {
  try {
    const preferences = JSON.parse(localStorage.getItem(CLE_PREFERENCES) || '{}');
    const preferenceRole = preferences?.[role];
    if (
      preferences
      && typeof preferences === 'object'
      && preferenceRole
      && typeof preferenceRole === 'object'
      && preferenceRole.semestres
      && typeof preferenceRole.semestres === 'object'
    ) return preferences;

    const legacyId = Number(localStorage.getItem(CLE));
    const anciensSemestres = JSON.parse(localStorage.getItem(CLE_SEMESTRES) || '{}');
    const anneeId = Number.isInteger(legacyId) && legacyId > 0 ? legacyId : null;
    return {
      ...preferences,
      [role]: {
        anneeId,
        semestres: anciensSemestres && typeof anciensSemestres === 'object' ? anciensSemestres : {},
      },
    };
  } catch {
    return { [role]: { anneeId: null, semestres: {} } };
  }
}

export function AnneeProvider({ children }) {
  const { utilisateur } = useAuth();
  const connecte = !!utilisateur;
  const role = utilisateur?.role || 'visiteur';
  const [annees, setAnnees] = useState([]);
  const [preferences, setPreferences] = useState(() => lirePreferences(role));
  const preferencesRef = useRef(preferences);
  const [chargement, setChargement] = useState(false);

  const preferenceRole = preferences[role] || { anneeId: null, semestres: {} };
  const anneeId = preferenceRole.anneeId;
  const semestresChoisis = preferenceRole.semestres;
  const mettreAJourPreferences = useCallback((roleCible, miseAJour) => {
    const actuelles = preferencesRef.current;
    const preferenceActuelle = actuelles[roleCible] || { anneeId: null, semestres: {} };
    const preferenceSuivante = typeof miseAJour === 'function'
      ? miseAJour(preferenceActuelle)
      : miseAJour;
    const suivantes = { ...actuelles, [roleCible]: preferenceSuivante };
    preferencesRef.current = suivantes;
    setPreferences(suivantes);
  }, []);

  const choisir = useCallback((id) => {
    const selection = Number(id);
    const anneeIdSuivante = Number.isInteger(selection) && selection > 0 ? selection : null;
    mettreAJourPreferences(role, (actuelle) => ({ ...actuelle, anneeId: anneeIdSuivante }));
  }, [mettreAJourPreferences, role]);

  const semestre = semestresChoisis[anneeId] || 'S1';
  const choisirSemestre = useCallback((valeur) => {
    if (!anneeId || !['S1', 'S2'].includes(valeur)) return;
    mettreAJourPreferences(role, (actuelle) => ({
      ...actuelle,
      semestres: { ...actuelle.semestres, [anneeId]: valeur },
    }));
  }, [anneeId, mettreAJourPreferences, role]);

  const recharger = useCallback(async () => {
    if (!connecte) return;
    setChargement(true);
    try {
      const { data } = await api.get('/annees');
      setAnnees(data);
      const preferenceActuelle = preferencesRef.current[role] || { anneeId: null, semestres: {} };
      const selectionExiste = preferenceActuelle.anneeId
        && data.some((a) => Number(a.id) === Number(preferenceActuelle.anneeId));
      if (!selectionExiste) {
        const auj = new Date().toISOString().slice(0, 10);
        const courante = data.find((a) => a.date_debut <= auj && auj <= a.date_fin) || data[0];
        mettreAJourPreferences(role, (actuelle) => ({
          ...actuelle,
          anneeId: courante ? Number(courante.id) : null,
        }));
      }
    } catch {
      setAnnees([]);
    } finally {
      setChargement(false);
    }
  }, [connecte, mettreAJourPreferences, role]);

  useEffect(() => {
    recharger();
  }, [recharger]);

  useEffect(() => {
    try {
      localStorage.setItem(CLE_PREFERENCES, JSON.stringify(preferences));
    } catch {
      // Keep the academic year usable when browser storage is unavailable.
    }
  }, [preferences]);

  const annee = useMemo(
    () => annees.find((a) => Number(a.id) === Number(anneeId)) || null,
    [annees, anneeId]
  );

  const valeur = useMemo(
    () => ({ annees, annee, semestre, sessions: annee?.sessions || [], choisir, choisirSemestre, recharger, chargement }),
    [annees, annee, semestre, choisir, choisirSemestre, recharger, chargement]
  );

  return <AnneeContext.Provider value={valeur}>{children}</AnneeContext.Provider>;
}

export const useAnnee = () => useContext(AnneeContext);