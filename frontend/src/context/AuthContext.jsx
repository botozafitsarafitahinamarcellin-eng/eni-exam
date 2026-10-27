import { createContext, useCallback, useContext, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [utilisateur, setUtilisateur] = useState(() => {
    const sauvegarde = localStorage.getItem('utilisateur');
    return sauvegarde ? JSON.parse(sauvegarde) : null;
  });

  async function connexion(identifiant, mot_de_passe, role) {
    const { data } = await api.post('/auth/login', { identifiant, mot_de_passe, role });
    localStorage.setItem('token', data.token);
    localStorage.setItem('utilisateur', JSON.stringify(data.utilisateur));
    setUtilisateur(data.utilisateur);
    return data.utilisateur;
  }

  async function modifierProfil(changements) {
    const { data } = await api.put('/auth/me', changements);
    synchroniserUtilisateur(data.utilisateur);
    return data.utilisateur;
  }

  const synchroniserUtilisateur = useCallback((profil) => {
    localStorage.setItem('utilisateur', JSON.stringify(profil));
    setUtilisateur(profil);
  }, []);

  function deconnexion() {
    localStorage.removeItem('token');
    localStorage.removeItem('utilisateur');
    setUtilisateur(null);
  }

  return (
    <AuthContext.Provider value={{ utilisateur, connexion, modifierProfil, synchroniserUtilisateur, deconnexion }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);