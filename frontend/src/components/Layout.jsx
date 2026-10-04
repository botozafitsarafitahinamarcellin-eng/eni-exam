import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MENUS } from '../menus';

export default function Layout() {
  const { utilisateur, deconnexion } = useAuth();
  const base = `/${utilisateur.role}`;
  const espace = utilisateur.role === 'admin' ? 'Administrateur' : 'Agent de scolarité';

  return (
    <div className="appli">
      <aside className="menu">
        <div className="logo">eni-exam</div>
        <nav>
          {MENUS[utilisateur.role].map((m) => (
            <NavLink key={m.chemin} to={`${base}/${m.chemin}`} end={m.chemin === ''}>
              {m.titre}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="contenu">
        <header className="entete">
          <span>
            {utilisateur.nom} <small>({espace})</small>
          </span>
          <button className="bouton-clair" onClick={deconnexion}>
            Déconnexion
          </button>
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}