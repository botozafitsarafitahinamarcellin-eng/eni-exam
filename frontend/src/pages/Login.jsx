import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { utilisateur, connexion } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('admin');
  const [identifiant, setIdentifiant] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [chargement, setChargement] = useState(false);

  if (utilisateur) return <Navigate to={`/${utilisateur.role}`} replace />;

  async function envoyer(e) {
    e.preventDefault();
    setErreur('');
    setChargement(true);
    try {
      const u = await connexion(identifiant.trim(), motDePasse, role);
      navigate(`/${u.role}`, { replace: true });
    } catch (err) {
      setErreur(err.response?.data?.erreur || 'Impossible de joindre le serveur.');
    } finally {
      setChargement(false);
    }
  }

  return (
    <div className="connexion">
      <form className="carte-connexion" onSubmit={envoyer}>
        <h1>eni-exam</h1>
        <p className="sous-titre">Sécurisation des examens et des présences</p>

        <div className="choix-role">
          <button
            type="button"
            className={role === 'admin' ? 'actif' : ''}
            onClick={() => setRole('admin')}
          >
            Administrateur
          </button>
          <button
            type="button"
            className={role === 'scolarite' ? 'actif' : ''}
            onClick={() => setRole('scolarite')}
          >
            Agent de scolarité
          </button>
        </div>

        <label>
          Identifiant
          <input value={identifiant} onChange={(e) => setIdentifiant(e.target.value)} autoFocus />
        </label>
        <label>
          Mot de passe
          <input
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </label>

        {erreur && <div className="erreur">{erreur}</div>}

        <button className="bouton" type="submit" disabled={!identifiant || !motDePasse || chargement}>
          {chargement ? 'Connexion...' : 'Se connecter'}
        </button>
      </form>
    </div>
  );
}