import { useEffect, useRef, useState } from 'react';
import './LanguageSelector.css';

const LANGUES = [
  { code: 'fr', nom: 'Français' },
  { code: 'en', nom: 'English' },
  { code: 'mg', nom: 'Malagasy' },
];

function Drapeau({ code }) {
  if (code === 'fr') {
    return (
      <svg className="langue-drapeau" viewBox="0 0 24 16" aria-hidden="true">
        <path fill="#002395" d="M0 0h8v16H0z" />
        <path fill="#fff" d="M8 0h8v16H8z" />
        <path fill="#ed2939" d="M16 0h8v16h-8z" />
      </svg>
    );
  }

  if (code === 'en') {
    return (
      <svg className="langue-drapeau" viewBox="0 0 24 16" aria-hidden="true">
        <path fill="#012169" d="M0 0h24v16H0z" />
        <path stroke="#fff" strokeWidth="4" d="m0 0 24 16M24 0 0 16" />
        <path stroke="#c8102e" strokeWidth="1.5" d="m0 0 24 16M24 0 0 16" />
        <path stroke="#fff" strokeWidth="6" d="M12 0v16M0 8h24" />
        <path stroke="#c8102e" strokeWidth="3" d="M12 0v16M0 8h24" />
      </svg>
    );
  }

  return (
    <svg className="langue-drapeau" viewBox="0 0 24 16" aria-hidden="true">
      <path fill="#fff" d="M0 0h8v16H0z" />
      <path fill="#fc3d32" d="M8 0h16v8H8z" />
      <path fill="#007e3a" d="M8 8h16v8H8z" />
    </svg>
  );
}

export default function LanguageSelector({ language, setLanguage, t, variant = 'app' }) {
  const [ouvert, setOuvert] = useState(false);
  const racineRef = useRef(null);
  const langueActuelle = LANGUES.find((langue) => langue.code === language) || LANGUES[0];

  useEffect(() => {
    if (!ouvert) return undefined;
    const fermerExterieur = (event) => {
      if (!racineRef.current?.contains(event.target)) setOuvert(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setOuvert(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [ouvert]);

  return (
    <div
      className={`language-select ${variant === 'login' ? 'language-select-login' : 'language-select-app'}`}
      ref={racineRef}
    >
      {variant === 'login' && <span className="language-select-label">{t('Langue')}</span>}
      <button
        type="button"
        className="language-select-trigger"
        aria-label={t('Langue')}
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        onClick={() => setOuvert((etat) => !etat)}
      >
        <Drapeau code={langueActuelle.code} />
        <span>{langueActuelle.code.toUpperCase()}</span>
        <svg className="language-select-chevron" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m2 4 4 4 4-4" />
        </svg>
      </button>
      {ouvert && (
        <div className="language-select-menu" role="listbox" aria-label={t('Langue')}>
          {LANGUES.map((langue) => (
            <button
              key={langue.code}
              type="button"
              className="language-select-option"
              role="option"
              aria-selected={langue.code === language}
              onClick={() => {
                setLanguage(langue.code);
                setOuvert(false);
              }}
            >
              <Drapeau code={langue.code} />
              <span>{langue.code.toUpperCase()}</span>
              <span className="language-select-name">{langue.nom}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
