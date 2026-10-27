import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';

const ThemeContext = createContext(null);
const CLE_THEME = 'theme-eni-exam';
const CLE_THEMES_PAR_ROLE = `${CLE_THEME}:par-role`;

function lireThemes(role) {
  try {
    const themes = JSON.parse(localStorage.getItem(CLE_THEMES_PAR_ROLE) || '{}');
    if (themes && typeof themes === 'object' && typeof themes[role] === 'string') return themes;

    const ancienTheme = localStorage.getItem(CLE_THEME);
    return ancienTheme === 'dark' || ancienTheme === 'light'
      ? { ...themes, [role]: ancienTheme }
      : themes;
  } catch {
    return {};
  }
}

export function ThemeProvider({ children }) {
  const { utilisateur } = useAuth();
  const role = utilisateur?.role || 'visiteur';
  const [themes, setThemes] = useState(() => lireThemes(role));
  const theme = themes[role] === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(CLE_THEMES_PAR_ROLE, JSON.stringify(themes));
  }, [theme, themes]);

  const valeur = useMemo(() => ({
    theme,
    modeSombre: theme === 'dark',
    definirModeSombre: (actif) => setThemes((actuels) => ({
      ...actuels,
      [role]: actif ? 'dark' : 'light',
    })),
  }), [role, theme]);

  return <ThemeContext.Provider value={valeur}>{children}</ThemeContext.Provider>;
}

// The hook is colocated with its provider to keep the context private.
// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const contexte = useContext(ThemeContext);
  if (!contexte) throw new Error('useTheme doit être utilisé dans ThemeProvider.');
  return contexte;
}
