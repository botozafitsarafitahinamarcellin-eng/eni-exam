import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import logoEni from '../assets/Logo circulaire ENI sur fond transparent.png';
import LanguageSelector from '../components/LanguageSelector';

const ICONES = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
};

function Icone({ nom }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONES[nom] }}
    />
  );
}

export default function Login() {
  const { utilisateur, connexion } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const [role, setRole] = useState('admin');
  const [identifiant, setIdentifiant] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [voir, setVoir] = useState(false);
  const [erreur, setErreur] = useState('');
  const [chargement, setChargement] = useState(false);

  // La maquette affiche la connexion en pleine page, sans marge
  useEffect(() => {
    document.body.classList.add('isLogin');
    return () => document.body.classList.remove('isLogin');
  }, []);

  if (utilisateur) return <Navigate to={`/${utilisateur.role}`} replace />;

  async function envoyer(e) {
    e.preventDefault();
    setErreur('');
    setChargement(true);
    try {
      const u = await connexion(identifiant.trim(), motDePasse, role);
      navigate(`/${u.role}`, { replace: true });
    } catch (err) {
      const message = err.response?.status === 401
        ? 'Veuillez vérifier votre adresse e-mail et votre mot de passe.'
        : err.response?.data?.erreur || 'Impossible de joindre le serveur.';
      setErreur(t(message));
    } finally {
      setChargement(false);
    }
  }

  return (
    <>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <clipPath id="lgcurve" clipPathUnits="objectBoundingBox">
          <path d="M0,0 H.99 C.99,.12 .88,.24 .86,.35 C.84,.48 .9,.59 .9,.72 C.9,.84 .86,.95 .83,1 H0 Z" />
        </clipPath>
      </svg>

      <div className="lgx">
        <LanguageSelector language={language} setLanguage={setLanguage} t={t} variant="login" />
        <div
          className="ph"
          style={{ backgroundImage: "url('/login.jpeg')" }}
          role="img"
          aria-label="École Nationale d'Informatique"
        />

        <div className="fm">
          <form className="fi" onSubmit={envoyer}>
            <div className="brand">
              <div className="logo">
                <img src={logoEni} alt="Logo de l’ENI" />
                <span>eni-exam</span>
                <i aria-hidden="true" />
              </div>
              <p>{t('Examens sécurisés')}</p>
            </div>

            <div className="seg" role="group" aria-label={t('Espace')}>
              <button type="button" aria-pressed={role === 'admin'} onClick={() => setRole('admin')}>
                {t('Administrateur')}
              </button>
              <button type="button" aria-pressed={role === 'scolarite'} onClick={() => setRole('scolarite')}>
                {t('Agent de scolarité')}
              </button>
            </div>

            <div className="form">
              <label className="f">
                <span>{t('Email')}</span>
                <div className="ipt">
                  <Icone nom="user" />
                  <input
                    autoComplete="username"
                    placeholder={role === 'admin' ? 'admin' : 'scolarite'}
                    value={identifiant}
                    onChange={(e) => setIdentifiant(e.target.value)}
                  />
                </div>
              </label>

              <label className="f">
                <span>{t('Mot de passe')}</span>
                <div className="ipt pw">
                  <Icone nom="lock" />
                  <input
                    type={voir ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={t('Saisir le mot de passe')}
                    value={motDePasse}
                    onChange={(e) => setMotDePasse(e.target.value)}
                  />
                  <button type="button" aria-label={t('Afficher le mot de passe')} onClick={() => setVoir(!voir)}>
                    <Icone nom="eye" />
                  </button>
                </div>
              </label>

              <div className="opt">
                <label>
                  <input type="checkbox" /> {t('Se souvenir de moi')}
                </label>
                <a href="#" onClick={(e) => e.preventDefault()}>
                  {t('Mot de passe oublié ?')}
                </a>
              </div>

              <button className="sub" disabled={!identifiant.trim() || !motDePasse || chargement}>
                {t(chargement ? 'Connexion…' : 'Se connecter')}
              </button>
              {erreur && <p className="login-erreur" role="alert">{erreur}</p>}
            </div>

            <div className="ft">{t('École Nationale d’Informatique')}</div>
          </form>
        </div>
      </div>
    </>
  );
}