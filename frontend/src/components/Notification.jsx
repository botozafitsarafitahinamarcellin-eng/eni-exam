import { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { formaterParcours } from '../constantes';
import './Notification.css';

export default function Notification({ type = 'ok', message, details = [], onClose, onRetry }) {
  const [fermeture, setFermeture] = useState(false);
  const { t } = useLanguage();
  const erreur = type === 'err' || type === 'error' || type === 'crit';

  useEffect(() => {
    if (fermeture) return undefined;
    const minuterie = window.setTimeout(() => setFermeture(true), erreur ? 2000 : 1000);
    return () => window.clearTimeout(minuterie);
  }, [erreur, fermeture]);

  useEffect(() => {
    if (!fermeture) return undefined;
    const minuterie = window.setTimeout(() => onClose?.(), 180);
    return () => window.clearTimeout(minuterie);
  }, [fermeture, onClose]);

  function fermer() {
    setFermeture(true);
  }

  function action() {
    if (onRetry) onRetry();
    fermer();
  }

  return (
    <aside
      className={`notification ${erreur ? 'erreur' : 'succes'} ${fermeture ? 'fermeture' : ''}`}
      role={erreur ? 'alert' : 'status'}
      aria-live={erreur ? 'assertive' : 'polite'}
    >
      <div className="notification-contenu">
        <button type="button" className="notification-fermer" onClick={fermer} aria-label="Fermer la notification">
          ×
        </button>
        <span className="notification-icone" aria-hidden="true">
          {erreur ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4m0 4h.01" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12 4 4L19 6" />
            </svg>
          )}
        </span>
        <h3>{t(erreur ? 'Erreur !' : 'Terminé !')}</h3>
        <p>{t(formaterParcours(message))}</p>
        {details.length > 0 && (
          <ul>
            {details.map((detail, index) => <li key={`${detail}-${index}`}>{t(formaterParcours(detail))}</li>)}
          </ul>
        )}
        <button type="button" className="notification-action" onClick={action}>
          {t(onRetry ? 'Réessayer' : 'Fermer')}
        </button>
      </div>
    </aside>
  );
}