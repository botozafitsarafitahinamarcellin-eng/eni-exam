import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import RouteProtegee from './components/RouteProtegee';
import Layout from './components/Layout';
import Login from './pages/Login';
import Accueil from './pages/Accueil';
import PageAVenir from './pages/PageAVenir';
import { MENUS } from './menus';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          {['admin', 'scolarite'].map((role) => (
            <Route
              key={role}
              path={`/${role}`}
              element={
                <RouteProtegee role={role}>
                  <Layout />
                </RouteProtegee>
              }
            >
              <Route index element={<Accueil />} />
              {MENUS[role]
                .filter((m) => m.chemin)
                .map((m) => (
                  <Route key={m.chemin} path={m.chemin} element={<PageAVenir titre={m.titre} />} />
                ))}
            </Route>
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}