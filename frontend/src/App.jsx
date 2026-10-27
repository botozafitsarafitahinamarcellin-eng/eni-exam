import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AnneeProvider } from './context/AnneeContext';
import { ThemeProvider } from './context/ThemeContext';

import Login from './pages/Login';
import Accueil from './pages/Accueil';
import Annees from './pages/Annees';
import Planning from './pages/Planning';
import Affectation from './pages/Affectation';
import PageAVenir from './pages/PageAVenir';
import VueDirecte from './pages/VueDirecte';
import Decharges from './pages/Decharges';
import ListePresence from './pages/ListePresence';
import Profil from './pages/Profil';
import Enrolement from './pages/Enrolement';
import Statistiques from './pages/Statistiques';
import SuiviDecharges from './pages/SuiviDecharges';
import Layout from './components/Layout';

import Etudiants from './pages/referentiels/Etudiants';
import Matieres from './pages/referentiels/Matieres';
import Salles from './pages/referentiels/Salles';
import Enseignants from './pages/referentiels/Enseignants';
import Surveillants from './pages/referentiels/Surveillants';
import './responsive.css';

// Laisse passer seulement l'utilisateur connecté qui a le bon rôle
function Protege({ role, children }) {
  const { utilisateur } = useAuth();
  if (!utilisateur) return <Navigate to="/login" replace />;
  if (utilisateur.role !== role) return <Navigate to={`/${utilisateur.role}`} replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <AnneeProvider>
            <Routes>
            <Route path="/login" element={<Login />} />

            {/* Espace administrateur */}
            <Route
              path="/admin"
              element={
                <Protege role="admin">
                  <Layout />
                </Protege>
              }
            >
              <Route index element={<Accueil />} />

              {/* Référentiels : une page par bouton */}
              <Route path="referentiels">
                <Route index element={<Navigate to="etudiants" replace />} />
                <Route path="etudiants" element={<Etudiants />} />
                <Route path="matieres" element={<Matieres />} />
                <Route path="salles" element={<Salles />} />
                <Route path="enseignants" element={<Enseignants />} />
                <Route path="surveillants" element={<Surveillants />} />
              </Route>

              <Route path="sessions" element={<Annees />} />
              <Route path="planning" element={<Planning />} />
              <Route path="affectation" element={<Affectation />} />
              <Route path="enrolement" element={<Enrolement />} />
              <Route path="direct" element={<VueDirecte />} />
              <Route path="profil" element={<Profil />} />
              <Route path="rattrapage" element={<PageAVenir />} />
              <Route path="statistiques" element={<Statistiques />} />
            </Route>

            {/* Espace agent de scolarité */}
            <Route
              path="/scolarite"
              element={
                <Protege role="scolarite">
                  <Layout />
                </Protege>
              }
            >
              <Route index element={<Accueil />} />
              <Route path="decharge" element={<Decharges />} />
              <Route path="emargement" element={<ListePresence />} />
              <Route path="profil" element={<Profil />} />
              <Route path="suivi" element={<SuiviDecharges />} />
              <Route path="statistiques" element={<Statistiques />} />
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </AnneeProvider>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}