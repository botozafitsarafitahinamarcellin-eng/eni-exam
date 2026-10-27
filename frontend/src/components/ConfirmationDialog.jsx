import { useState } from 'react';
import './ConfirmationDialog.css';

export default function ConfirmationDialog({
  type = 'delete',
  title,
  message,
  confirmLabel = 'Supprimer',
  cancelLabel = 'Annuler',
  className = '',
  onCancel,
  onConfirm,
}) {
  const [enCours, setEnCours] = useState(false);
  const deconnexion = type === 'logout';
  const avertissement = type === 'warning';

  async function confirmer() {
    setEnCours(true);
    try {
      await onConfirm();
      onCancel();
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="confirmation-fond" onMouseDown={(e) => e.target === e.currentTarget && !enCours && onCancel()}>
      <section
        className={`confirmation-dialog ${deconnexion ? 'deconnexion' : avertissement ? 'avertissement' : 'suppression'} ${className}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmation-titre"
        aria-describedby="confirmation-message"
      >
        <button type="button" className="confirmation-fermer" aria-label="Fermer" onClick={onCancel} disabled={enCours}>
          ×
        </button>
        <span className="confirmation-icone" aria-hidden="true">
          {deconnexion ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5M21 12H9" />
            </svg>
          ) : avertissement ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18M8 6V4h8v2m-10 0 1 14h10l1-14M10 11v5m4-5v5" />
            </svg>
          )}
        </span>
        <h2 id="confirmation-titre">{title}</h2>
        <p id="confirmation-message">{message}</p>
        <div className="confirmation-actions">
          <button type="button" className="confirmation-annuler" onClick={onCancel} disabled={enCours}>
            {cancelLabel}
          </button>
          <button type="button" className="confirmation-confirmer" onClick={confirmer} disabled={enCours}>
            {enCours ? 'Patientez…' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}