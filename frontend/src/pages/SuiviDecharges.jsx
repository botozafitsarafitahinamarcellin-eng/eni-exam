import { useEffect, useMemo, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import {
  estParcoursL1Commun,
  libelleParcoursNiveau,
  NIVEAUX,
} from '../constantes';
import Notification from '../components/Notification';
import usePersistedState from '../usePersistedState';
import './Statistiques.css';
import './SuiviDecharges.css';

const COULEURS_ETATS = ['#238a57', '#e4a43b', '#aebbb3'];

function cleGroupe(examen) {
  const cle = [
    examen.session_id,
    examen.date_examen,
    examen.matiere_id,
    examen.niveau,
  ];
  if (examen.niveau !== 'L1' || !estParcoursL1Commun(examen.parcours)) cle.push(examen.parcours);
  return cle.join(':');
}

function construireCircuits(examens) {
  const groupes = new Map();
  examens
    .filter((examen) => examen.phase === 'terminee')
    .forEach((examen) => {
      const cle = cleGroupe(examen);
      if (!groupes.has(cle)) groupes.set(cle, []);
      groupes.get(cle).push(examen);
    });

  return [...groupes.values()].map((membres) => {
    membres.sort((a, b) => Number(a.id) - Number(b.id));
    const signatures = membres.reduce(
      (total, examen) => total + (Number(examen.etapes_signees) || 0),
      0
    );
    const attendues = membres.length + 2;
    const etat = signatures >= attendues
      ? 'terminé'
      : signatures > 0
        ? 'en cours'
        : 'à commencer';
    return {
      ...membres[0],
      membres,
      parcoursAffiche: libelleParcoursNiveau(membres[0].niveau, membres[0].parcours),
      signatures: Math.min(signatures, attendues),
      attendues,
      etat,
    };
  });
}

function etapeCourante(examen, ordre) {
  return (examen.decharge_etapes || []).find((etape) => Number(etape.ordre) === ordre);
}

function traiterSignature(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const contexte = canvas.getContext('2d', { willReadFrequently: true });
  if (!contexte) return null;
  contexte.drawImage(image, 0, 0);

  const imageData = contexte.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = imageData;
  let rougeFond = 0;
  let vertFond = 0;
  let bleuFond = 0;
  let pixelsFond = 0;
  const ajouterFond = (x, y) => {
    const index = (y * canvas.width + x) * 4;
    if (data[index + 3] <= 24) return;
    rougeFond += data[index];
    vertFond += data[index + 1];
    bleuFond += data[index + 2];
    pixelsFond += 1;
  };
  for (let x = 0; x < canvas.width; x += 1) {
    ajouterFond(x, 0);
    if (canvas.height > 1) ajouterFond(x, canvas.height - 1);
  }
  for (let y = 1; y < canvas.height - 1; y += 1) {
    ajouterFond(0, y);
    if (canvas.width > 1) ajouterFond(canvas.width - 1, y);
  }
  if (!pixelsFond) return null;
  const luminositeFond = (
    (rougeFond / pixelsFond) * 0.299
    + (vertFond / pixelsFond) * 0.587
    + (bleuFond / pixelsFond) * 0.114
  );
  let gauche = canvas.width;
  let haut = canvas.height;
  let droite = -1;
  let bas = -1;
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const index = (y * canvas.width + x) * 4;
      const luminositePixel = data[index] * 0.299
        + data[index + 1] * 0.587
        + data[index + 2] * 0.114;
      const densiteEncre = Math.max(0, luminositeFond - luminositePixel);
      if (data[index + 3] <= 24 || densiteEncre < 5) {
        data[index + 3] = 0;
        continue;
      }
      data[index] = 0;
      data[index + 1] = 0;
      data[index + 2] = 0;
      data[index + 3] = Math.min(255, Math.round((densiteEncre - 4) * 4));
      gauche = Math.min(gauche, x);
      haut = Math.min(haut, y);
      droite = Math.max(droite, x);
      bas = Math.max(bas, y);
    }
  }
  if (droite < gauche || bas < haut) return null;

  const marge = Math.max(3, Math.round(Math.max(droite - gauche + 1, bas - haut + 1) * 0.1));
  gauche = Math.max(0, gauche - marge);
  haut = Math.max(0, haut - marge);
  droite = Math.min(canvas.width - 1, droite + marge);
  bas = Math.min(canvas.height - 1, bas + marge);

  const largeur = droite - gauche + 1;
  const hauteur = bas - haut + 1;
  const recadrage = document.createElement('canvas');
  recadrage.width = largeur;
  recadrage.height = hauteur;
  const contexteRecadrage = recadrage.getContext('2d');
  if (!contexteRecadrage) return null;
  contexte.putImageData(imageData, 0, 0);
  contexteRecadrage.drawImage(canvas, gauche, haut, largeur, hauteur, 0, 0, largeur, hauteur);
  return recadrage.toDataURL('image/png');
}

function SignatureImage({ signature, signataire, t }) {
  const [signatureTraitee, setSignatureTraitee] = useState(null);
  useEffect(() => {
    let actif = true;
    const image = new Image();
    image.onload = () => {
      if (actif) setSignatureTraitee(traiterSignature(image) || signature);
    };
    image.onerror = () => {
      if (actif) setSignatureTraitee(signature);
    };
    image.src = signature;
    return () => { actif = false; };
  }, [signature]);

  if (!signatureTraitee) return null;
  return (
    <img
      className="sd-signature"
      src={signatureTraitee}
      alt={`${t('Signature de')} ${signataire || ''}`}
    />
  );
}

function formaterDateEtape(date, locale) {
  if (!date) return null;
  const valeur = new Date(date);
  if (Number.isNaN(valeur.getTime())) return null;
  return valeur.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function normaliserTitreSignataire(titre) {
  if (!titre) return '';
  const map = {
    Pr: 'PR',
    Professeur: 'PR',
    'Prof.': 'PR',
    Dr: 'DR',
    Docteur: 'DR',
    Mr: 'MR',
    Monsieur: 'MR',
    Mme: 'Mme',
    Madame: 'Mme',
  };
  const valeur = String(titre).trim();
  return map[valeur] || map[valeur.replace(/\.$/, '')] || valeur.toUpperCase().replace(/\.$/, '');
}

function extraireTitreEtNom(texte) {
  const normalise = String(texte || '').trim();
  if (!normalise) return { titre: '', nom: '' };
  const correspondance = normalise.match(/^(Pr|Dr|Mr|Mme|Professeur|Docteur|Monsieur|Madame)\s+(.+)$/i);
  if (correspondance) {
    return {
      titre: correspondance[1],
      nom: correspondance[2].trim(),
    };
  }
  return { titre: '', nom: normalise };
}

function formaterSignataire(signataire, titre) {
  const texte = String(signataire || '').trim();
  if (!texte) return '';

  const { titre: titreExistant, nom } = extraireTitreEtNom(texte);
  const nomNet = (nom || texte).trim();
  const titreCourant = normaliserTitreSignataire(titreExistant || titre);

  if (!nomNet) return '';
  if (!titreCourant) return nomNet;

  const nomSansTitre = extraireTitreEtNom(nomNet).nom || nomNet;
  return `${titreCourant} ${nomSansTitre}`;
}

function formaterPersonneAvecTitre(titre, nom) {
  const pieces = [normaliserTitreSignataire(titre), nom].filter(Boolean);
  return pieces.join(' ');
}

function CelluleEtape({ items, champ, t, locale, onSigner }) {
  return (
    <div className={`sd-cell-list ${items.length > 1 ? 'multiple' : ''}`}>
      {items.map((item) => {
        const { key, etape, ordre, libelleSignataire, examen } = item;
        return (
          <div className="sd-cell-item" key={key}>
            {champ === 'signataire' && (
              <>
                <strong>
                  {formaterSignataire(
                    etape?.signataire || '',
                    etape?.signataire_titre || examen?.enseignant_titre || examen?.surveillants?.[0]?.titre
                  ) || '—'}
                </strong>
                {etape?.signe_le && (
                  <time dateTime={etape.signe_le}>
                    {formaterDateEtape(etape.signe_le, locale)}
                  </time>
                )}
              </>
            )}
            {champ === 'paquets' && (
              <strong>{etape ? etape.copies_comptees : '—'}</strong>
            )}
            {champ === 'signature' && (etape?.signature ? (
              <SignatureImage signature={etape.signature} signataire={etape.signataire} t={t} />
            ) : (
              <button
                type="button"
                className="sd-signer-rapide"
                onClick={() => onSigner?.({ etape, ordre, libelleSignataire, examen })}
              >
                {t('Signer')}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default function SuiviDecharges() {
  const { t, language, locale } = useLanguage();
  const { annee } = useAnnee();
  const [examens, setExamens] = useState([]);
  const [anneeChargeeId, setAnneeChargeeId] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState(null);
  const [revision, setRevision] = useState(0);
  const [niveauFiltre, setNiveauFiltre] = usePersistedState('filtres:suivi:niveau', '');
  const [parcoursFiltre, setParcoursFiltre] = usePersistedState('filtres:suivi:parcours', '');
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [signatureRapide, setSignatureRapide] = useState(null);
  const [signatureRapideCompte, setSignatureRapideCompte] = useState('');
  const [signatureRapideChargement, setSignatureRapideChargement] = useState(false);
  const [signatureRapideAlerte, setSignatureRapideAlerte] = useState('');
  const filtreRef = useRef(null);
  const signatureRapideRef = useRef(null);
  const signaturePadRef = useRef(null);

  useEffect(() => {
    if (!filtresOuverts) return undefined;
    const fermerExterieur = (event) => {
      if (!filtreRef.current?.contains(event.target)) setFiltresOuverts(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setFiltresOuverts(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [filtresOuverts]);

  useEffect(() => {
    let actif = true;
    if (!annee?.id) {
      return () => { actif = false; };
    }

    api.get('/suivi', { params: { annee_id: annee.id } })
      .then(({ data }) => {
        if (!actif) return;
        setExamens(data);
        setAnneeChargeeId(annee.id);
        setErreur('');
      })
      .catch((e) => {
        if (actif) {
          setExamens([]);
          setAnneeChargeeId(annee.id);
          setErreur(e.response?.data?.erreur || 'Impossible de charger le suivi des décharges.');
        }
      })
      .finally(() => {
        if (actif) setChargement(false);
      });

    return () => { actif = false; };
  }, [annee?.id, revision]);

  const circuits = useMemo(() => (
    anneeChargeeId === annee?.id ? construireCircuits(examens) : []
  ), [annee?.id, anneeChargeeId, examens]);
  const niveauxDisponibles = NIVEAUX;
  const parcoursDisponibles = useMemo(() => {
    const parcours = new Map();
    circuits
      .filter((circuit) => !niveauFiltre || circuit.niveau === niveauFiltre)
      .forEach((circuit) => {
        const valeur = circuit.niveau === 'L1' && estParcoursL1Commun(circuit.parcours)
          ? 'PRO/ISII'
          : circuit.parcours;
        parcours.set(valeur, circuit.parcoursAffiche);
      });
    return [...parcours.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], locale));
  }, [circuits, locale, niveauFiltre]);
  const circuitsFiltres = useMemo(() => circuits.filter((circuit) => (
    (!niveauFiltre || circuit.niveau === niveauFiltre)
    && (!parcoursFiltre
      || (circuit.niveau === 'L1' && estParcoursL1Commun(circuit.parcours)
        ? 'PRO/ISII'
        : circuit.parcours) === parcoursFiltre)
  )), [circuits, niveauFiltre, parcoursFiltre]);
  const statistiques = useMemo(() => {
    const termines = circuits.filter((circuit) => circuit.etat === 'terminé').length;
    const enCours = circuits.filter((circuit) => circuit.etat === 'en cours').length;
    const aCommencer = circuits.filter((circuit) => circuit.etat === 'à commencer').length;
    const attendues = circuits.reduce((total, circuit) => total + circuit.attendues, 0);
    const signees = circuits.reduce((total, circuit) => total + circuit.signatures, 0);
    return {
      termines,
      enCours,
      aCommencer,
      attendues,
      signees,
      taux: attendues ? Math.round((signees * 100) / attendues) : 0,
    };
  }, [circuits]);

  const etats = useMemo(() => [
    { nom: t('Terminés'), nombre: statistiques.termines },
    { nom: t('En cours'), nombre: statistiques.enCours },
    { nom: t('À commencer'), nombre: statistiques.aCommencer },
  ], [statistiques, t]);

  const parNiveau = useMemo(() => {
    const niveaux = new Map();
    circuits.forEach((circuit) => {
      if (!niveaux.has(circuit.niveau)) {
        niveaux.set(circuit.niveau, { niveau: circuit.niveau, termines: 0, enCours: 0, aCommencer: 0 });
      }
      const ligne = niveaux.get(circuit.niveau);
      if (circuit.etat === 'terminé') ligne.termines += 1;
      else if (circuit.etat === 'en cours') ligne.enCours += 1;
      else ligne.aCommencer += 1;
    });
    return [...niveaux.values()].sort((a, b) => a.niveau.localeCompare(b.niveau, undefined, { numeric: true }));
  }, [circuits]);

  const parMois = useMemo(() => {
    const mois = new Map();
    circuits.forEach((circuit) => {
      const cle = circuit.date_examen.slice(0, 7);
      if (!mois.has(cle)) mois.set(cle, { mois: cle, circuits: 0, termines: 0 });
      const ligne = mois.get(cle);
      ligne.circuits += 1;
      if (circuit.etat === 'terminé') ligne.termines += 1;
    });
    const locale = { fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language] || 'fr-FR';
    return [...mois.values()]
      .sort((a, b) => a.mois.localeCompare(b.mois))
      .map((ligne) => ({
        ...ligne,
        libelle: new Date(`${ligne.mois}-01T00:00:00`).toLocaleDateString(locale, {
          month: 'short',
          year: '2-digit',
        }),
      }));
  }, [circuits, language]);

  useEffect(() => {
    if (!signatureRapide) return undefined;
    const canvas = signatureRapideRef.current;
    if (!canvas) return undefined;
    const pad = new SignaturePad(canvas, {
      backgroundColor: 'rgba(255,255,255,0)',
      penColor: '#1b1d3a',
      minWidth: 1.2,
      maxWidth: 2,
    });
    signaturePadRef.current = pad;
    setSignatureRapideCompte(String(signatureRapide.compte || ''));
    return () => {
      pad.off();
      pad.clear();
      signaturePadRef.current = null;
    };
  }, [signatureRapide]);

  async function signerRapide() {
    if (!signatureRapide || !signaturePadRef.current || signaturePadRef.current.isEmpty()) {
      setSignatureRapideAlerte(t('Tracez une signature avant d’enregistrer.'));
      return;
    }
    const compte = Number(signatureRapideCompte);
    if (!Number.isInteger(compte) || compte < 0) {
      setSignatureRapideAlerte(t('Le nombre d’enveloppes est invalide.'));
      return;
    }
    try {
      setSignatureRapideChargement(true);
      setSignatureRapideAlerte('');
      const chemin = signatureRapide.ordre === 1 && signatureRapide.examenId
        ? `/decharges/examen/${signatureRapide.examenId}/signer`
        : `/decharges/groupe/${signatureRapide.principalId}/signer`;
      const { data } = await api.post(chemin, {
        ordre: signatureRapide.ordre,
        examen_id: signatureRapide.examenId,
        enveloppes_comptees: compte,
        signature: signaturePadRef.current.toDataURL('image/png'),
      });
      setMessage({ type: 'ok', texte: t(data.message || 'Décharge signée et enregistrée.') });
      setSignatureRapide(null);
      setSignatureRapideCompte('');
      setRevision((actuelle) => actuelle + 1);
      setErreur('');
    } catch (erreur) {
      setSignatureRapideAlerte(t(erreur.response?.data?.erreur || 'Impossible d’enregistrer la signature.'));
    } finally {
      setSignatureRapideChargement(false);
    }
  }

  function ouvrirSignatureRapide(item, circuit) {
    const etape = item?.etape || {};
    const ordre = Number(item?.ordre ?? etape.ordre ?? 1);
    const examenId = item?.examen?.id || etape.examen_id || circuit?.membres?.[0]?.id || null;
    const principalId = circuit?.membres?.[0]?.id || examenId || null;
    const signataire = formaterSignataire(
      etape.signataire
        || item?.libelleSignataire
        || formaterPersonneAvecTitre(
          item?.examen?.surveillants?.[0]?.titre || item?.examen?.enseignant_titre,
          item?.examen?.surveillants?.[0]?.nom || item?.examen?.enseignant || ''
        )
        || '',
      etape?.signataire_titre || item?.examen?.enseignant_titre || item?.examen?.surveillants?.[0]?.titre
    );
    const compteDefaut = Number(etape.enveloppes_attendues ?? etape.enveloppes_comptees ?? 1);
    if (!examenId || !principalId) return;
    setSignatureRapide({
      examenId,
      principalId,
      ordre,
      signataire,
      compte: Number.isFinite(compteDefaut) && compteDefaut > 0 ? compteDefaut : 1,
      label: etape.etape === 'depot' ? t('Dépôt des copies') : etape.etape === 'remise' ? t('Remise au correcteur') : t('Retour des copies'),
    });
    setSignatureRapideAlerte('');
  }

  if (!annee?.id) {
    return <div className="st-page"><div className="st-vide">{t('Aucune année sélectionnée')}</div></div>;
  }

  return (
    <div className="st-page suivi-decharges-page">
      {message && (
        <Notification
          type={message.type}
          message={message.texte}
          onClose={() => setMessage(null)}
        />
      )}
      {erreur && (
        <Notification
          type="err"
          message={t(erreur)}
          onClose={() => setErreur('')}
          onRetry={() => {
            setErreur('');
            setChargement(true);
            setRevision((actuelle) => actuelle + 1);
          }}
        />
      )}
      <header className="st-entete">
        <span className="st-annee">{annee.libelle}</span>
      </header>

      {chargement || anneeChargeeId !== annee.id ? (
        <div className="st-vide">{t('Chargement…')}</div>
      ) : erreur ? null : circuits.length === 0 ? (
        <div className="st-vide">{t('Aucune décharge à suivre pour cette année.')}</div>
      ) : (
        <>
          <section className="st-cartes" aria-label={t('Résumé des décharges')}>
            <article className="st-carte">
              <span>{t('Circuits de décharge')}</span>
              <strong>{circuits.length}</strong>
              <small>{t('Examens terminés concernés')}</small>
            </article>
            <article className="st-carte">
              <span>{t('Circuits terminés')}</span>
              <strong>{statistiques.termines}</strong>
              <small>{t('Toutes les étapes sont signées')}</small>
            </article>
            <article className="st-carte">
              <span>{t('Circuits en cours')}</span>
              <strong>{statistiques.enCours}</strong>
              <small>{t('Au moins une étape est signée')}</small>
            </article>
            <article className="st-carte st-carte-accent">
              <span>{t('Avancement des signatures')}</span>
              <strong>{statistiques.taux}%</strong>
              <small>
                {statistiques.signees} / {statistiques.attendues} {t('étapes signées')}
                {` · ${statistiques.aCommencer} ${t('À commencer').toLocaleLowerCase()}`}
              </small>
            </article>
          </section>

          <section className="st-graphiques">
            <article className="st-graphique">
              <h4>{t('État des circuits')}</h4>
              <div className="st-chart st-chart-donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={etats}
                      dataKey="nombre"
                      nameKey="nom"
                      innerRadius="56%"
                      outerRadius="82%"
                      paddingAngle={3}
                    >
                      {etats.map((etat, index) => (
                        <Cell key={etat.nom} fill={COULEURS_ETATS[index]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="st-graphique">
              <h4>{t('État des décharges par niveau')}</h4>
              {parNiveau.length ? (
                <div className="st-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={parNiveau} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e9efeb" />
                      <XAxis dataKey="niveau" tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="termines" name={t('Terminés')} stackId="etat" fill={COULEURS_ETATS[0]} />
                      <Bar dataKey="enCours" name={t('En cours')} stackId="etat" fill={COULEURS_ETATS[1]} />
                      <Bar dataKey="aCommencer" name={t('À commencer')} stackId="etat" fill={COULEURS_ETATS[2]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucune donnée à afficher.')}</p>}
            </article>

            <article className="st-graphique st-large">
              <h4>{t('Avancement des décharges par mois')}</h4>
              {parMois.length ? (
                <div className="st-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={parMois} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e9efeb" />
                      <XAxis dataKey="libelle" tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="circuits" name={t('Circuits de décharge')} fill="#aebbb3" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="termines" name={t('Circuits terminés')} fill="#238a57" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucune donnée à afficher.')}</p>}
            </article>
          </section>

          <section className="sd-registre" aria-labelledby="sd-registre-titre">
            <div className="sd-registre-entete">
              <div>
                <h4 id="sd-registre-titre">{t('Registre des examens terminés')}</h4>
                <p>{t('Examens regroupés par matière, niveau et parcours.')}</p>
              </div>
              <span>{circuitsFiltres.length} / {circuits.length} {t('circuit(s)')}</span>
            </div>
            <div className="sd-filtre-conteneur" ref={filtreRef}>
              <button
                type="button"
                className={`sd-filtre-bouton ${niveauFiltre || parcoursFiltre ? 'actif' : ''}`}
                aria-label={t('Filtrer par niveau et parcours')}
                aria-expanded={filtresOuverts}
                aria-haspopup="dialog"
                onClick={() => setFiltresOuverts((ouvert) => !ouvert)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 6h16M7 12h10m-7 6h4" />
                  <circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
                  <circle cx="11" cy="18" r="1.5" fill="currentColor" stroke="none" />
                </svg>
                <span>{t('Filtrer')}</span>
                {(niveauFiltre || parcoursFiltre) && (
                  <span className="sd-filtre-compte">1</span>
                )}
                <svg
                  className={`sd-filtre-chevron ${filtresOuverts ? 'ouvert' : ''}`}
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m2.5 4.5 3.5 3 3.5-3" />
                </svg>
              </button>
              {filtresOuverts && (
                <div className="sd-filtres" role="dialog" aria-label={t('Filtres du tableau')}>
                  <label>
                    <span>{t('Niveau')}</span>
                    <select
                      value={niveauFiltre}
                      onChange={(event) => {
                        setNiveauFiltre(event.target.value);
                        setParcoursFiltre('');
                      }}
                    >
                      <option value="">{t('Tous les niveaux')}</option>
                      {niveauxDisponibles.map((niveau) => (
                        <option key={niveau} value={niveau}>{niveau}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>{t('Parcours')}</span>
                    <select
                      value={parcoursFiltre}
                      onChange={(event) => setParcoursFiltre(event.target.value)}
                    >
                      <option value="">{t('Tous les parcours')}</option>
                      {parcoursDisponibles.map(([valeur, libelle]) => (
                        <option key={valeur} value={valeur}>{libelle}</option>
                      ))}
                    </select>
                  </label>
                  {(niveauFiltre || parcoursFiltre) && (
                    <button
                      type="button"
                      className="sd-filtre-effacer"
                      onClick={() => {
                        setNiveauFiltre('');
                        setParcoursFiltre('');
                        setFiltresOuverts(false);
                      }}
                    >
                      {t('Tout effacer')}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="sd-tableau-defilement">
              <table className="sd-tableau">
                <colgroup>
                  <col className="sd-col-matiere" />
                  <col className="sd-col-date" />
                  <col className="sd-col-signataire" />
                  <col className="sd-col-paquets" />
                  <col className="sd-col-signature" />
                  <col className="sd-col-signataire" />
                  <col className="sd-col-paquets" />
                  <col className="sd-col-signature" />
                  <col className="sd-col-signataire" />
                  <col className="sd-col-paquets" />
                  <col className="sd-col-signature" />
                </colgroup>
                <thead>
                  <tr>
                    <th colSpan="2">{t('Examen')}</th>
                    <th colSpan="3">{t('Dépôt des copies')}</th>
                    <th colSpan="3">{t('Remise au correcteur')}</th>
                    <th colSpan="3">{t('Retour des copies')}</th>
                  </tr>
                  <tr>
                    <th>{t('Matière')}</th>
                    <th>{t('Date examen')}</th>
                    <th>{t('Surveillant')}</th>
                    <th>{t('Paquets')}</th>
                    <th>{t('Émargement')}</th>
                    <th>{t('Enseignant')}</th>
                    <th>{t('Paquets')}</th>
                    <th>{t('Émargement')}</th>
                    <th>{t('Enseignant')}</th>
                    <th>{t('Paquets')}</th>
                    <th>{t('Émargement')}</th>
                  </tr>
                </thead>
                <tbody>
                  {circuitsFiltres.map((circuit) => {
                    const depots = circuit.membres.map((examen) => ({
                      key: examen.id,
                      examen,
                      etape: etapeCourante(examen, 1),
                    }));
                    const examenPrincipal = circuit.membres[0];
                    const remise = etapeCourante(examenPrincipal, 2);
                    const retour = etapeCourante(examenPrincipal, 3);
                    const dateExamen = new Date(`${circuit.date_examen}T00:00:00`)
                      .toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });

                    return (
                      <tr key={cleGroupe(circuit)}>
                        <td className="sd-matiere">
                          <strong>{circuit.matiere}</strong>
                          <span>{circuit.niveau} {circuit.parcoursAffiche}</span>
                        </td>
                        <td>{dateExamen}</td>
                        <td>
                          <CelluleEtape
                            items={depots.map(({ key, etape, examen }) => ({
                              key,
                              etape: {
                                ...etape,
                                signataire: etape?.signataire || formaterPersonneAvecTitre(
                                  examen?.surveillants?.[0]?.titre,
                                  examen?.surveillants?.[0]?.nom
                                ),
                              },
                            }))}
                            champ="signataire"
                            t={t}
                            locale={locale}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={depots.map(({ key, etape }) => ({
                              key,
                              etape,
                            }))}
                            champ="paquets"
                            t={t}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={depots.map(({ key, etape, examen }) => ({
                              key,
                              etape,
                              ordre: 1,
                              libelleSignataire: formaterPersonneAvecTitre(
                                examen?.surveillants?.[0]?.titre,
                                examen?.surveillants?.[0]?.nom
                              ) || etape?.signataire || '',
                              examen,
                            }))}
                            champ="signature"
                            t={t}
                            onSigner={(item) => ouvrirSignatureRapide(item, circuit)}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{
                              key: 'remise',
                              etape: {
                                ...remise,
                                signataire: remise?.signataire || formaterPersonneAvecTitre(
                                  examenPrincipal?.enseignant_titre,
                                  examenPrincipal?.enseignant
                                ),
                              },
                            }]}
                            champ="signataire"
                            t={t}
                            locale={locale}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{ key: 'remise', etape: remise }]}
                            champ="paquets"
                            t={t}
                            locale={locale}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{
                              key: 'remise',
                              etape: remise,
                              ordre: 2,
                              libelleSignataire: formaterPersonneAvecTitre(
                                examenPrincipal?.enseignant_titre,
                                examenPrincipal?.enseignant
                              ) || remise?.signataire || '',
                              examen: examenPrincipal,
                            }]}
                            champ="signature"
                            t={t}
                            locale={locale}
                            onSigner={(item) => ouvrirSignatureRapide(item, circuit)}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{
                              key: 'retour',
                              etape: {
                                ...retour,
                                signataire: retour?.signataire || formaterPersonneAvecTitre(
                                  examenPrincipal?.enseignant_titre,
                                  examenPrincipal?.enseignant
                                ),
                              },
                            }]}
                            champ="signataire"
                            t={t}
                            locale={locale}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{ key: 'retour', etape: retour }]}
                            champ="paquets"
                            t={t}
                            locale={locale}
                          />
                        </td>
                        <td>
                          <CelluleEtape
                            items={[{
                              key: 'retour',
                              etape: retour,
                              ordre: 3,
                              libelleSignataire: formaterPersonneAvecTitre(
                                examenPrincipal?.enseignant_titre,
                                examenPrincipal?.enseignant
                              ) || retour?.signataire || '',
                              examen: examenPrincipal,
                            }]}
                            champ="signature"
                            t={t}
                            locale={locale}
                            onSigner={(item) => ouvrirSignatureRapide(item, circuit)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {!circuitsFiltres.length && (
                    <tr>
                      <td className="sd-tableau-vide" colSpan="11">
                        {t('Aucun examen ne correspond aux filtres.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {signatureRapide && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSignatureRapide(null);
          }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(21, 29, 33, 0.36)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 1200,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            style={{
              width: '100%', maxWidth: 460, background: '#f1f4f9', borderRadius: 18, padding: 20,
              boxShadow: '0 24px 80px rgba(15, 23, 42, 0.18)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5f7169', fontWeight: 700 }}>
                  {t('Signature rapide')}
                </div>
                <h4 style={{ margin: '4px 0 0', fontSize: 20 }}>{signatureRapide.label}</h4>
              </div>
              <button
                type="button"
                onClick={() => setSignatureRapide(null)}
                aria-label={t('Fermer')}
                style={{ border: 0, background: 'transparent', fontSize: 24, cursor: 'pointer', color: '#3c4d47' }}
              >
                ×
              </button>
            </div>

            <div style={{ marginTop: 16 }}>
              <label style={{ display: 'grid', gap: 8, fontSize: 14, color: '#1f2b2a', fontWeight: 600 }}>
                {t('Signataire')}
                <input
                  value={signatureRapide.signataire || ''}
                  readOnly
                  style={{ background: '#e8eef2', border: '1px solid #d5dde2', borderRadius: 10, padding: '10px 12px', fontSize: 14 }}
                />
              </label>
              <label style={{ display: 'grid', gap: 8, marginTop: 12, fontSize: 14, color: '#1f2b2a', fontWeight: 600 }}>
                {t('Enveloppes réellement comptées')}
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={signatureRapideCompte}
                  onChange={(event) => setSignatureRapideCompte(event.target.value)}
                  style={{ border: '1px solid #d5dde2', borderRadius: 10, padding: '10px 12px', fontSize: 14 }}
                />
              </label>
            </div>

            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontWeight: 600, color: '#1f2b2a' }}>{t('Signature')}</span>
                <button
                  type="button"
                  onClick={() => signaturePadRef.current?.clear()}
                  style={{ border: '1px solid #d5dde2', background: '#fff', borderRadius: 999, padding: '6px 10px', cursor: 'pointer' }}
                >
                  {t('Effacer')}
                </button>
              </div>
              <canvas
                ref={signatureRapideRef}
                width={380}
                height={140}
                style={{ width: '100%', height: 140, border: '2px solid #dfe8eb', borderRadius: 12, background: '#fff', touchAction: 'none' }}
              />
            </div>

            {signatureRapideAlerte && (
              <div style={{ marginTop: 12, color: '#c62828', fontSize: 13, fontWeight: 600 }}>{signatureRapideAlerte}</div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 18 }}>
              <button
                type="button"
                onClick={() => setSignatureRapide(null)}
                style={{ border: '1px solid #d5dde2', background: '#fff', borderRadius: 10, padding: '10px 14px', cursor: 'pointer' }}
              >
                {t('Annuler')}
              </button>
              <button
                type="button"
                onClick={signerRapide}
                disabled={signatureRapideChargement}
                style={{ border: 0, background: '#1a7d51', color: '#fff', borderRadius: 10, padding: '10px 16px', cursor: 'pointer', opacity: signatureRapideChargement ? 0.7 : 1 }}
              >
                {signatureRapideChargement ? t('Enregistrement…') : t('Signer')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
