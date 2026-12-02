import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api',
});

// Ajoute automatiquement le token à chaque requête
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Session expirée : retour à la connexion
api.interceptors.response.use(
  (reponse) => reponse,
  (erreur) => {
    const estConnexion = erreur.config?.url?.includes('/auth/login');
    if (erreur.response?.status === 401 && !estConnexion) {
      localStorage.removeItem('token');
      localStorage.removeItem('utilisateur');
      window.location.href = '/';
    }
    return Promise.reject(erreur);
  }
);

export default api;