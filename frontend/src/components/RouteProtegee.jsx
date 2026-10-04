import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Réserve une page à un rôle : sinon retour à la connexion ou à son propre espace
export default function RouteProtegee({ role, children }) {
  const { utilisateur } = useAuth();
  if (!utilisateur) return <Navigate to="/" replace />;
  if (utilisateur.role !== role) return <Navigate to={`/${utilisateur.role}`} replace />;
  return children;
}