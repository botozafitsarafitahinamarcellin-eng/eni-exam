import { useEffect, useState } from 'react';
import api from '../services/api';

export default function Accueil() {
  const [stats, setStats] = useState(null);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    Promise.all([api.get('/etudiants'), api.get('/examens'), api.get('/salles')])
      .then(([e, x, s]) =>
        setStats({ etudiants: e.data.length, examens: x.data.length, salles: s.data.length })
      )
      .catch(() => setErreur('Impossible de charger les données.'));
  }, []);

  return (
    <>
      <h2>Tableau de bord</h2>
      {erreur && <div className="erreur">{erreur}</div>}
      {!stats && !erreur && <p>Chargement...</p>}
      {stats && (
        <div className="cartes">
          <div className="carte"><strong>{stats.etudiants}</strong><span>Étudiants</span></div>
          <div className="carte"><strong>{stats.examens}</strong><span>Examens planifiés</span></div>
          <div className="carte"><strong>{stats.salles}</strong><span>Salles</span></div>
        </div>
      )}
    </>
  );
}