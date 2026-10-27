import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import Notification from '../components/Notification';
import '../components/PageReferentiel.css';
import './Profil.css';

const INITIAL = {
  nom: '',
  identifiant: '',
  mot_de_passe_actuel: '',
  nouveau_mot_de_passe: '',
  confirmation_mot_de_passe: '',
};

function ChampMotDePasse({ name, label, autoComplete, value, onChange, visible, onToggle, disabled, minLength, maxLength }) {
  const { t } = useLanguage();
  return (
    <div className="profil-champ">
      <label htmlFor={name}>{t(label)}</label>
      <span className="profil-mot-de-passe">
        <input
          id={name}
          type={visible ? 'text' : 'password'}
          name={name}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          disabled={disabled}
        />
        <button
          type="button"
          className="profil-mot-de-passe-toggle"
          aria-label={t(visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe')}
          title={t(visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe')}
          aria-pressed={visible}
          onClick={onToggle}
          disabled={disabled}
        >
          {visible ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3 3 18 18" />
              <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
              <path d="M9.9 5.2A11.5 11.5 0 0 1 12 5c5.5 0 9 7 9 7a15 15 0 0 1-2.1 2.9" />
              <path d="M6.2 6.2C3.9 7.8 3 12 3 12s3.5 7 9 7a10 10 0 0 0 3.2-.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </span>
    </div>
  );
}

export default function Profil() {
  const { t } = useLanguage();
  const { utilisateur, modifierProfil, synchroniserUtilisateur } = useAuth();
  const { hash } = useLocation();
  const photoInputRef = useRef(null);
  const [champs, setChamps] = useState(INITIAL);
  const [photoProfil, setPhotoProfil] = useState('');
  const [photoModifiee, setPhotoModifiee] = useState('');
  const [visibiliteMdp, setVisibiliteMdp] = useState({});
  const [chargement, setChargement] = useState(true);
  const [enregistrement, setEnregistrement] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (hash !== '#profil-securite') return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('profil-securite')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hash]);

  useEffect(() => {
    let actif = true;
    async function chargerProfil() {
      try {
        const { data } = await api.get('/auth/me');
        if (actif) {
          synchroniserUtilisateur(data.utilisateur);
          setPhotoProfil(data.utilisateur.photo_profil || '');
          setChamps((actuels) => ({
            ...actuels,
            nom: data.utilisateur.nom || '',
            identifiant: data.utilisateur.identifiant || '',
          }));
        }
      } catch (erreur) {
        if (actif) {
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger le profil.',
          });
        }
      } finally {
        if (actif) setChargement(false);
      }
    }
    chargerProfil();
    return () => { actif = false; };
  }, [synchroniserUtilisateur]);

  function modifierChamp(event) {
    const { name, value } = event.target;
    setChamps((actuels) => ({ ...actuels, [name]: value }));
  }

  async function choisirPhoto(event) {
    const fichier = event.target.files?.[0];
    event.target.value = '';
    if (!fichier) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(fichier.type)) {
      setMessage({ type: 'err', texte: 'Format de photo non pris en charge.' });
      return;
    }
    if (fichier.size > 10 * 1024 * 1024) {
      setMessage({ type: 'err', texte: 'La photo ne peut pas dépasser 10 Mo.' });
      return;
    }

    const url = URL.createObjectURL(fichier);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const facteur = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * facteur));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * facteur));
      const contexte = canvas.getContext('2d');
      if (!contexte) throw new Error('Canvas indisponible.');
      contexte.fillStyle = '#fff';
      contexte.fillRect(0, 0, canvas.width, canvas.height);
      contexte.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL('image/jpeg', 0.82);
      if (photo.length > 700_000) {
        setMessage({ type: 'err', texte: 'La photo est trop volumineuse après traitement.' });
        return;
      }
      setPhotoProfil(photo);
      setPhotoModifiee(photo);
      setMessage(null);
    } catch {
      setMessage({ type: 'err', texte: 'Impossible de lire cette photo.' });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function enregistrer(event) {
    event.preventDefault();
    setMessage(null);
    if (champs.nouveau_mot_de_passe &&
        champs.nouveau_mot_de_passe !== champs.confirmation_mot_de_passe) {
      setMessage({ type: 'err', texte: 'La confirmation du nouveau mot de passe ne correspond pas.' });
      return;
    }

    setEnregistrement(true);
    try {
      await modifierProfil({
        nom: champs.nom,
        identifiant: champs.identifiant,
        ...(photoModifiee ? { photo_profil: photoModifiee } : {}),
        mot_de_passe_actuel: champs.mot_de_passe_actuel,
        nouveau_mot_de_passe: champs.nouveau_mot_de_passe,
      });
      setPhotoModifiee('');
      setChamps((actuels) => ({
        ...actuels,
        mot_de_passe_actuel: '',
        nouveau_mot_de_passe: '',
        confirmation_mot_de_passe: '',
      }));
      setMessage({ type: 'ok', texte: 'Votre profil a été mis à jour.' });
    } catch (erreur) {
      setMessage({
        type: 'err',
        texte: erreur.response?.data?.erreur || 'La mise à jour du profil a échoué.',
      });
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <div className="pr profil-page">
      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={t(message.texte)}
          onClose={() => setMessage(null)}
        />
      )}

      <header className="profil-entete">
        <div className="profil-entete-identite">
          <span className="profil-entete-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="4" />
              <path d="M5 21a7 7 0 0 1 14 0" />
            </svg>
          </span>
          <div>
            <span className="profil-entete-sur-titre">{t('ESPACE PERSONNEL')}</span>
            <h2>{t('Profil utilisateur')}</h2>
            <p>{t('Gérez vos informations, votre photo et la sécurité de votre compte.')}</p>
          </div>
        </div>
        <span className="profil-session">
          <i aria-hidden="true" />
          {t('Session connectée')}
        </span>
      </header>

      <form className="profil-formulaire" onSubmit={enregistrer}>
        <section className="profil-section">
          <div className="profil-section-titre">
            <div>
              <h4>{t('Informations personnelles')}</h4>
            </div>
          </div>
          <div className="profil-resume">
            <div className="profil-photo-actions">
              <input
                ref={photoInputRef}
                className="profil-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={choisirPhoto}
                disabled={chargement || enregistrement}
                aria-label={t('Photo du profil')}
              />
              <button
                type="button"
                className="profil-photo-zone"
                onClick={() => photoInputRef.current?.click()}
                disabled={chargement || enregistrement}
                aria-label={t(photoProfil ? 'Modifier la photo' : 'Ajouter une photo')}
              >
                <span className={`profil-avatar ${photoProfil || utilisateur?.photo_profil || utilisateur?.photo ? 'avec-photo' : ''}`}>
                  {photoProfil || utilisateur?.photo_profil || utilisateur?.photo ? (
                    <img src={photoProfil || utilisateur.photo_profil || utilisateur.photo} alt="" />
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  )}
                </span>
                <span className="profil-photo-zone-texte">
                  <strong>{t(photoProfil ? 'Modifier la photo' : 'Ajouter une photo')}</strong>
                  <small>{t('Cliquer pour choisir une photo')}</small>
                </span>
                <span className="profil-photo-camera" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 5h-4L8 8H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-3z" />
                    <circle cx="12" cy="14" r="3" />
                  </svg>
                </span>
              </button>
            </div>
            <div>
              <strong>{champs.nom || utilisateur?.nom}</strong>
              <span>{champs.identifiant || utilisateur?.identifiant}</span>
              <small>{t(utilisateur?.role === 'admin' ? 'Administrateur' : 'Agent de scolarité')}</small>
            </div>
          </div>
          <label className="profil-champ">
            <span>{t('Nom complet')}</span>
            <input
              name="nom"
              value={champs.nom}
              onChange={modifierChamp}
              autoComplete="name"
              maxLength={100}
              required
              disabled={chargement || enregistrement}
            />
          </label>
          <label className="profil-champ">
            <span>{t('Identifiant de connexion')}</span>
            <input
              name="identifiant"
              value={champs.identifiant}
              onChange={modifierChamp}
              autoComplete="username"
              minLength={3}
              maxLength={50}
              required
              disabled={chargement || enregistrement}
            />
          </label>
          <div className="profil-champ profil-role">
            <span>{t('Rôle')}</span>
            <strong>{t(utilisateur?.role === 'admin' ? 'Administrateur' : 'Agent de scolarité')}</strong>
          </div>
        </section>

        <section className="profil-section" id="profil-securite" tabIndex={-1}>
          <div className="profil-section-titre">
            <div>
              <h4>{t('Sécurité')}</h4>
            </div>
          </div>
          <ChampMotDePasse
            name="mot_de_passe_actuel"
            label="Mot de passe actuel"
            autoComplete="current-password"
            value={champs.mot_de_passe_actuel}
            onChange={modifierChamp}
            visible={Boolean(visibiliteMdp.mot_de_passe_actuel)}
            onToggle={() => setVisibiliteMdp((actuel) => ({ ...actuel, mot_de_passe_actuel: !actuel.mot_de_passe_actuel }))}
            disabled={chargement || enregistrement}
          />
          <ChampMotDePasse
            name="nouveau_mot_de_passe"
            label="Nouveau mot de passe"
            autoComplete="new-password"
            value={champs.nouveau_mot_de_passe}
            onChange={modifierChamp}
            visible={Boolean(visibiliteMdp.nouveau_mot_de_passe)}
            onToggle={() => setVisibiliteMdp((actuel) => ({ ...actuel, nouveau_mot_de_passe: !actuel.nouveau_mot_de_passe }))}
            disabled={chargement || enregistrement}
            minLength={8}
            maxLength={72}
          />
          <ChampMotDePasse
            name="confirmation_mot_de_passe"
            label="Confirmer le nouveau mot de passe"
            autoComplete="new-password"
            value={champs.confirmation_mot_de_passe}
            onChange={modifierChamp}
            visible={Boolean(visibiliteMdp.confirmation_mot_de_passe)}
            onToggle={() => setVisibiliteMdp((actuel) => ({ ...actuel, confirmation_mot_de_passe: !actuel.confirmation_mot_de_passe }))}
            disabled={chargement || enregistrement}
          />
        </section>

        <section className="profil-section profil-apercu">
          <div className="profil-section-titre">
            <div>
              <h4>{t('Aperçu du compte')}</h4>
              <p>{t('Résumé des informations associées à votre compte.')}</p>
            </div>
          </div>
          <dl className="profil-detail-liste">
            <div>
              <dt>{t('Nom complet')}</dt>
              <dd>{champs.nom || utilisateur?.nom || '—'}</dd>
            </div>
            <div>
              <dt>{t('Identifiant de connexion')}</dt>
              <dd>{champs.identifiant || utilisateur?.identifiant || '—'}</dd>
            </div>
            <div>
              <dt>{t('Rôle')}</dt>
              <dd>{t(utilisateur?.role === 'admin' ? 'Administrateur' : 'Agent de scolarité')}</dd>
            </div>
            <div>
              <dt>{t('Photo du profil')}</dt>
              <dd>{photoProfil || utilisateur?.photo_profil || utilisateur?.photo ? t('Photo ajoutée') : t('Aucune photo')}</dd>
            </div>
          </dl>
        </section>

        <section className="profil-section profil-conseils">
          <div className="profil-section-titre">
            <div>
              <h4>{t('Conseils de sécurité')}</h4>
              <p>{t('Quelques gestes simples pour protéger votre compte.')}</p>
            </div>
          </div>
          <ul className="profil-conseils-liste">
            <li>{t('Choisissez un mot de passe long et difficile à deviner.')}</li>
            <li>{t('Ne partagez jamais votre identifiant ni votre mot de passe.')}</li>
            <li>{t('Pour changer de mot de passe, renseignez d’abord le mot de passe actuel.')}</li>
          </ul>
        </section>

        <div className="profil-actions">
          <button type="submit" className="pr-btn" disabled={chargement || enregistrement}>
            {t(enregistrement ? 'Enregistrement…' : 'Enregistrer les modifications')}
          </button>
        </div>
      </form>
    </div>
  );
}
