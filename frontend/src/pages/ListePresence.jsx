import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import logoEni from '../assets/Logo circulaire ENI sur fond transparent.png?inline';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import Notification from '../components/Notification';
import {
  libelleParcours,
  libelleParcoursNiveau,
  estParcoursL1Commun,
  formaterMatricule,
  NIVEAUX,
  PARCOURS_PAR_NIVEAU,
} from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import '../components/PageReferentiel.css';
import './ListePresence.css';

const LARGEURS_COLONNES_AVEC_PROJET = [20, 50, 24, 24, 23, 23, 18];
const TOTAL_LARGEURS_COLONNES_AVEC_PROJET = LARGEURS_COLONNES_AVEC_PROJET
  .reduce((total, largeur) => total + largeur, 0);

function dateLocale(date, locale) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function nomFichier(valeur) {
  return String(valeur || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .split('')
    .map((caractere) => caractere.charCodeAt(0) < 32 ? '-' : caractere)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '') || 'liste';
}

function normaliserRecherche(valeur) {
  return String(valeur ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr')
    .trim();
}

function emplacementsSignatures(examen, examensSession) {
  const examensMatiere = examensSession
    .filter((autre) => Number(autre.session_id) === Number(examen.session_id)
      && Number(autre.matiere_id) === Number(examen.matiere_id)
      && autre.date_examen === examen.date_examen
      && autre.heure_debut === examen.heure_debut
      && autre.heure_fin === examen.heure_fin
      && autre.niveau === examen.niveau
      && (examen.niveau === 'L1' && estParcoursL1Commun(examen.parcours)
        ? estParcoursL1Commun(autre.parcours)
        : autre.parcours === examen.parcours))
    .sort((a, b) => String(a.salle || '').localeCompare(String(b.salle || ''), 'fr', {
      numeric: true,
      sensitivity: 'base',
    }));

  return examensMatiere.flatMap((autre) => {
    const surveillants = Array.isArray(autre.surveillants) ? autre.surveillants : [];
    return surveillants.map((surveillant) => ({
      id: `surveillant-${autre.id}-${surveillant.id}`,
      salle: autre.salle,
      nom: [surveillant.titre, surveillant.nom].filter(Boolean).join(' '),
    }));
  });
}

function libelleParcoursExamen(examen) {
  return examen.niveau === 'L1'
    ? libelleParcours(examen.parcours)
    : libelleParcoursNiveau(examen.niveau, examen.parcours);
}

function libelleClasseExamen(examen) {
  return [examen.niveau, libelleParcoursExamen(examen), examen.groupe]
    .filter(Boolean)
    .join(' ');
}

function estEtudiantExterne(etudiant, examen) {
  return Number(etudiant.classe_id) !== Number(examen.classe_id);
}

function comparerEtudiants(a, b, examen) {
  return Number(estEtudiantExterne(a, examen)) - Number(estEtudiantExterne(b, examen))
    || -String(a.matricule || '').localeCompare(String(b.matricule || ''), 'fr', {
      numeric: true,
      sensitivity: 'base',
    });
}

function calculerNoteFinale(mode, ligne) {
    if (mode === 'nr') {
      if (ligne.note_rattrapage != null) return ligne.note_rattrapage;
      return ligne.present && ligne.note_normale != null ? ligne.note_normale : null;
    }
    if (ligne.present && ligne.note_normale != null && ligne.note_projet != null) {
      return Math.round(((ligne.note_normale + ligne.note_projet) / 2) * 100) / 100;
    }
    return null;
}

function libelleClasseEtudiant(etudiant) {
  const parcours = etudiant.niveau === 'L1'
    ? libelleParcours(etudiant.parcours)
    : libelleParcoursNiveau(etudiant.niveau, etudiant.parcours);
  return [etudiant.niveau, parcours, etudiant.groupe && `G${etudiant.groupe}`]
    .filter(Boolean)
    .join(' · ');
}

function pdfListe(examen, presence, feuille, anneeLibelle, locale, t, signatures) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const marge = 14;
  const largeur = pdf.internal.pageSize.getWidth() - marge * 2;
  const hauteur = pdf.internal.pageSize.getHeight();
  const avecProjet = feuille.examen.mode_evaluation === 'np';
  const colonnes = avecProjet
    ? [
      { titre: 'N°', largeur: LARGEURS_COLONNES_AVEC_PROJET[0] },
      { titre: 'NOM ET PRÉNOMS', largeur: LARGEURS_COLONNES_AVEC_PROJET[1] },
      { titre: 'Émargement', largeur: LARGEURS_COLONNES_AVEC_PROJET[2], groupe: 'Note normale' },
      { titre: 'NOTE', largeur: LARGEURS_COLONNES_AVEC_PROJET[3], groupe: 'Note normale' },
      { titre: 'Émargement', largeur: LARGEURS_COLONNES_AVEC_PROJET[4], groupe: 'Note de projet' },
      { titre: 'NOTE', largeur: LARGEURS_COLONNES_AVEC_PROJET[5], groupe: 'Note de projet' },
      { titre: 'Note finale', largeur: LARGEURS_COLONNES_AVEC_PROJET[6], finale: true },
    ]
    : [
      { titre: 'N°', largeur: 20 },
      { titre: 'NOM ET PRÉNOMS', largeur: 56 },
      { titre: 'Émargement', largeur: 26, groupe: 'Note normale' },
      { titre: 'NOTE', largeur: 25, groupe: 'Note normale' },
      { titre: 'Émargement', largeur: 26, groupe: 'Note de rattrapage' },
      { titre: 'NOTE', largeur: 29, groupe: 'Note de rattrapage' },
    ];
  const notesParEtudiant = new Map(
    (feuille.etudiants || []).map((ligne) => [Number(ligne.etudiant_id), ligne])
  );
  const etudiants = [...presence.liste].sort((a, b) => comparerEtudiants(a, b, examen));
  const pagesEtudiants = [
    etudiants.slice(0, 20),
    ...Array.from(
      { length: Math.ceil(Math.max(0, etudiants.length - 20) / 27) },
      (_, index) => etudiants.slice(20 + index * 27, 20 + (index + 1) * 27)
    ),
  ].filter((page) => page.length);
  if (!pagesEtudiants.length) pagesEtudiants.push([]);

  function dessinerCellule(x, y, w, h, texte, options = {}) {
    pdf.setDrawColor(120, 120, 120);
    pdf.setLineWidth(0.2);
    if (options.fond) {
      pdf.setFillColor(...options.fond);
      pdf.rect(x, y, w, h, 'FD');
    } else {
      pdf.rect(x, y, w, h);
    }
    if (!texte) return;
    pdf.setFont('helvetica', options.gras ? 'bold' : 'normal');
    pdf.setFontSize(options.taille || 7);
    pdf.setTextColor(35, 35, 35);
    const lignes = pdf.splitTextToSize(String(texte), w - (options.centre ? 4 : 3));
    const hauteurLigne = (options.taille || 7) * 0.4;
    const texteY = y + h / 2 - ((lignes.length - 1) * hauteurLigne) / 2 + hauteurLigne * 0.35;
    pdf.text(lignes, options.centre ? x + w / 2 : x + 1.5, texteY, {
      align: options.centre ? 'center' : 'left',
    });
  }

  function entete() {
    let y = marge;
    pdf.addImage(logoEni, 'PNG', marge, y + 1, 16, 16);
    pdf.setFont('times', 'bold');
    pdf.setTextColor(15, 15, 15);
    pdf.setFontSize(10);
    pdf.text(t('ÉCOLE NATIONALE D’INFORMATIQUE'), marge + largeur / 2, y + 3, { align: 'center' });
    pdf.setFontSize(12);
    pdf.text(t('LISTE DE NOTES ET D’ÉMARGEMENT'), marge + largeur / 2, y + 9, { align: 'center' });
    pdf.setFont('times', 'normal');
    pdf.setFontSize(8);
    pdf.text(`${t('Parcours').toLocaleUpperCase(locale)} : ${libelleClasseExamen(examen)}`, marge + largeur / 2, y + 14, { align: 'center' });
    pdf.setFont('times', 'italic');
    pdf.setFontSize(8);
    pdf.text(`${t('Année universitaire')} : ${anneeLibelle}`, marge + largeur / 2, y + 19, { align: 'center' });
    pdf.setFontSize(7);
    pdf.text(t('Effectif'), marge + largeur - 1, y + 4, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(String(presence.liste.length), marge + largeur - 1, y + 11, { align: 'right' });
    pdf.line(marge + largeur - 10, y + 13, marge + largeur - 1, y + 13);
    pdf.setDrawColor(45, 45, 45);
    pdf.setLineWidth(0.25);
    pdf.line(marge, y + 23, marge + largeur, y + 23);
    y += 27;

    const libelleSession = `${t(examen.type_session === 'rattrapage' ? 'Rattrapage' : 'Normale')} ${examen.semestre || ''}`;
    const xEpreuve = marge + largeur * 0.72;
    pdf.setFont('times', 'bold');
    pdf.setFontSize(6.5);
    pdf.text(t('SESSION'), marge, y + 3.5);
    pdf.text(libelleSession, marge + 24, y + 3.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.text(`${t('Salle')} N°`, marge, y + 10);
    pdf.setFont('helvetica', 'normal');
    pdf.text(String(examen.salle || '—'), marge + 24, y + 10);
    pdf.setFont('times', 'italic');
    pdf.setFontSize(19);
    pdf.text(String(examen.matiere || '—'), marge + largeur / 2, y + 8, {
      align: 'center',
      maxWidth: largeur * 0.42,
    });
    pdf.setFont('times', 'bold');
    pdf.setFontSize(6.5);
    pdf.text(`${t('Épreuve')} :`, xEpreuve, y + 6.5);
    pdf.setFont('times', 'italic');
    pdf.setFontSize(9);
    pdf.text(
      String(examen.matiere || '—'),
      xEpreuve + 22 + (marge + largeur - xEpreuve - 22) / 2,
      y + 6.5,
      { align: 'center', maxWidth: marge + largeur - xEpreuve - 22 }
    );
    pdf.setDrawColor(45, 45, 45);
    pdf.setLineWidth(0.25);
    pdf.line(marge, y + 14, marge + largeur, y + 14);
    y += 17;

    const etapes = [
      ['correction', 'Correction'],
      ['depouillement', 'Dépouillement'],
      ['transcription', 'Transcription'],
    ];
    const largeurEtape = largeur / etapes.length;
    etapes.forEach(([cle, libelle], index) => {
      const xEtape = marge + index * largeurEtape;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.text(t(libelle), xEtape + largeurEtape / 2 - 4, y + 4, { align: 'right' });
      pdf.rect(xEtape + largeurEtape / 2, y + 1, 4, 4);
      if (feuille.examen[cle]) {
        pdf.setFont('helvetica', 'bold');
        pdf.text('×', xEtape + largeurEtape / 2 + 2, y + 4.2, { align: 'center' });
      }
    });
    pdf.line(marge, y + 8, marge + largeur, y + 8);
    y += 11;

    y += 10;

    return enteteTableau(y);
  }

  function enteteTableau(y) {
    const xColonne = colonnes.map((_, index) => (
      marge + colonnes.slice(0, index).reduce((total, precedente) => total + precedente.largeur, 0)
    ));
    dessinerCellule(xColonne[0], y, colonnes[0].largeur, 10, t(colonnes[0].titre), {
      gras: true, centre: true, taille: 6.5,
    });
    dessinerCellule(xColonne[1], y, colonnes[1].largeur, 10, t(colonnes[1].titre), {
      gras: true, centre: true, taille: 6.5,
    });
    for (let index = 2; index < colonnes.length;) {
      const colonne = colonnes[index];
      if (colonne.finale) {
        dessinerCellule(xColonne[index], y, colonne.largeur, 10, t(colonne.titre), {
          gras: true, centre: true, taille: 6.5,
        });
        index += 1;
        continue;
      }
      const groupe = colonne.groupe;
      let fin = index + 1;
      while (fin < colonnes.length && colonnes[fin].groupe === groupe) fin += 1;
      const largeurGroupe = colonnes.slice(index, fin).reduce((total, item) => total + item.largeur, 0);
      dessinerCellule(xColonne[index], y, largeurGroupe, 5, t(groupe), {
        gras: true, centre: true, taille: 6.5,
      });
      index = fin;
    }
    colonnes.slice(2).forEach((colonne, index) => {
      if (colonne.finale) return;
      const colonneIndex = index + 2;
      dessinerCellule(
        xColonne[colonneIndex],
        y + 5,
        colonne.largeur,
        5,
        t(colonne.titre).toLocaleUpperCase(locale),
        { gras: true, centre: true, taille: 6 }
      );
    });
    return y + 10;
  }

  let y = 0;
  pagesEtudiants.forEach((pageEtudiants, pageIndex) => {
    if (pageIndex > 0) pdf.addPage();
    y = pageIndex === 0 ? entete() : enteteTableau(marge);
    pageEtudiants.forEach((etudiant) => {
      const matricule = formaterMatricule(etudiant.matricule, etudiant.parcours);
      const nomAvecClasse = estEtudiantExterne(etudiant, examen)
        ? `${etudiant.nom || ''}\n${libelleClasseEtudiant(etudiant)}`
        : String(etudiant.nom || '');
      pdf.setFont('times', 'normal');
      pdf.setFontSize(6.5);
      const lignesNom = pdf.splitTextToSize(nomAvecClasse, colonnes[1].largeur - 4);
      const hauteurLigne = Math.max(5, lignesNom.length * 2.8 + 1.5);
      const notes = notesParEtudiant.get(Number(etudiant.etudiant_id || etudiant.id));
      const colonnePresence = colonnes.findIndex((colonne) => (
        colonne.groupe === 'Note normale' && colonne.titre === 'Émargement'
      ));

      let x = marge;
      colonnes.forEach((colonne, colonneIndex) => {
        const marquePresence = colonneIndex === colonnePresence
          ? etudiant.present ? t('Présent') : 'ABS'
          : '';
        const matriculeDansCellule = colonneIndex === 0;
        dessinerCellule(
          x,
          y,
          colonne.largeur,
          hauteurLigne,
          matriculeDansCellule
            ? matricule
            : colonne.finale && notes?.note_finale != null
            ? String(notes.note_finale)
            : marquePresence,
          matriculeDansCellule || colonne.finale || marquePresence
            ? {
              gras: matriculeDansCellule || colonne.finale || Boolean(marquePresence),
              centre: true,
              taille: colonne.finale ? 7 : 6.5,
            }
            : {}
        );
        if (colonneIndex === 1) {
          const texte = lignesNom;
          pdf.setFont('times', 'normal');
          pdf.setFontSize(6.5);
          pdf.setTextColor(25, 25, 25);
          const texteY = y + (hauteurLigne - (texte.length - 1) * 2.8) / 2 + 1;
          pdf.text(texte, x + 2, texteY, {
            align: 'left',
            lineHeightFactor: 1.05,
            maxWidth: colonne.largeur - 4,
          });
        }
        x += colonne.largeur;
      });
      y += hauteurLigne;
    });
  });

  const nomsSurveillants = signatures.map((signature) => (
    `${signature.nom}${signature.salle ? ` (${t('Salle')} ${signature.salle})` : ''}`
  ));
  const libelleSignatures = nomsSurveillants.length
    ? nomsSurveillants.join(' · ')
    : t('Signature du surveillant');
  pdf.setFontSize(6);
  const lignesSignatures = pdf.splitTextToSize(libelleSignatures, largeur - 8);
  const hauteurCadreSignature = Math.max(22, 8 + lignesSignatures.length * 3);
  const hauteurSignatures = 6 + hauteurCadreSignature + 2;
  const piedY = y + 5;
  if (piedY + hauteurSignatures > hauteur - marge) {
    pdf.addPage();
    y = marge;
  } else {
    y = piedY;
  }
  pdf.setDrawColor(130, 130, 130);
  pdf.line(marge, y, marge + largeur, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(70, 70, 70);
  pdf.text(`${t('Liste éditée le')} ${new Date().toLocaleString(locale)}`, marge, y + 3);
  const hautSignature = y + 6;
  pdf.setDrawColor(150, 150, 150);
  pdf.rect(marge + 1, hautSignature, largeur - 2, hauteurCadreSignature);
  pdf.setFontSize(6);
  pdf.text(lignesSignatures, marge + 4, hautSignature + 4);
  pdf.setDrawColor(185, 185, 185);
  pdf.line(marge + 4, hautSignature + hauteurCadreSignature - 3, marge + largeur - 4, hautSignature + hauteurCadreSignature - 3);
  return pdf;
}

export default function ListePresence() {
  const { t, locale } = useLanguage();
  const { annee, semestre, sessions } = useAnnee();
  const [examens, setExamens] = useState([]);
  const [examenIdChoisi, setExamenId] = useState('');
  const [typeSession, setTypeSession] = usePersistedState('filtres:liste-presence:session', 'normale');
  const [sessionMenuOuvert, setSessionMenuOuvert] = useState(false);
  const [detail, setDetail] = useState(null);
  const [feuilleNotes, setFeuilleNotes] = useState(null);
  const [notesErreurExamenId, setNotesErreurExamenId] = useState(null);
  const [brouillonsNotes, setBrouillonsNotes] = useState({});
  const [etatNotes, setEtatNotes] = useState({});
  const [chargementExamens, setChargementExamens] = useState(true);
  const [recherche, setRecherche] = usePersistedState('filtres:liste-presence:recherche', '');
  usePageSearch(setRecherche);
  const [niveauExport, setNiveauExport] = usePersistedState('filtres:liste-presence:niveau', '');
  const [parcoursExport, setParcoursExport] = usePersistedState('filtres:liste-presence:parcours', '');
  const [groupeExport, setGroupeExport] = usePersistedState('filtres:liste-presence:groupe', '');
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [telechargement, setTelechargement] = useState('');
  const [message, setMessage] = useState(null);
  const filtresRef = useRef(null);
  const sessionMenuRef = useRef(null);

  useEffect(() => {
    if (!filtresOuverts) return undefined;
    const fermerExterieur = (event) => {
      if (!filtresRef.current?.contains(event.target)) setFiltresOuverts(false);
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
    if (!sessionMenuOuvert) return undefined;
    const fermerExterieur = (event) => {
      if (!sessionMenuRef.current?.contains(event.target)) setSessionMenuOuvert(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setSessionMenuOuvert(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [sessionMenuOuvert]);

  const sessionsSemestre = sessions.filter((session) => session.semestre === semestre);
  const sessionActive = sessionsSemestre.find((session) => session.type === typeSession);
  const examensSession = useMemo(
    () => sessionActive
      ? examens.filter((examen) => Number(examen.session_id) === Number(sessionActive.id))
      : [],
    [examens, sessionActive]
  );
  const examensTermines = useMemo(
    () => examensSession.filter((examen) => examen.phase === 'terminee'),
    [examensSession]
  );
  const examenId = examensSession.some((examen) => String(examen.id) === examenIdChoisi)
    ? examenIdChoisi
    : String(examensSession[0]?.id || '');
  const examenActif = examensSession.find((examen) => String(examen.id) === examenId);
  const signaturesActives = useMemo(
    () => (examenActif ? emplacementsSignatures(examenActif, examensSession) : []),
    [examenActif, examensSession]
  );
  const detailActif = examenActif && detail?.examen.id === examenActif.id ? detail : null;
  const feuilleNotesActive = examenActif && feuilleNotes?.examen.id === examenActif.id
    ? feuilleNotes
    : null;
  const chargementNotes = Boolean(examenId)
    && !feuilleNotesActive
    && notesErreurExamenId !== Number(examenId);
  const colonnesNotes = feuilleNotesActive
    ? feuilleNotesActive.examen.mode_evaluation === 'np'
      ? [
        { type: 'normale', champ: 'note_normale', libelle: 'Note normale' },
        { type: 'projet', champ: 'note_projet', libelle: 'Note de projet' },
        { type: 'finale', champ: 'note_finale', libelle: 'Note finale', finale: true },
      ]
      : [
        { type: 'normale', champ: 'note_normale', libelle: 'Note normale' },
        { type: 'rattrapage', champ: 'note_rattrapage', libelle: 'Note de rattrapage' },
      ]
    : [];
  const notesParEtudiant = useMemo(
    () => new Map((feuilleNotesActive?.etudiants || []).map((ligne) => [ligne.etudiant_id, ligne])),
    [feuilleNotesActive]
  );
  const listeEtudiants = useMemo(
    () => [...(detailActif?.liste || [])].sort(
      (a, b) => comparerEtudiants(a, b, detailActif.examen)
    ),
    [detailActif]
  );
  const pagesEtudiants = useMemo(() => {
    const pages = [];
    const premierLot = listeEtudiants.slice(0, 20);
    if (premierLot.length) pages.push(premierLot);
    for (let debut = 20; debut < listeEtudiants.length; debut += 27) {
      pages.push(listeEtudiants.slice(debut, debut + 27));
    }
    return pages;
  }, [listeEtudiants]);
  const presents = detailActif?.liste.filter((etudiant) => etudiant.present).length || 0;
  const examenTermine = ['cloture', 'terminee'].includes(detailActif?.phase);
  const absents = examenTermine ? (detailActif?.liste.length || 0) - presents : 0;
  const enAttente = (detailActif?.liste.length || 0) - presents - absents;
  const niveauxExport = NIVEAUX;
  const niveauExportActif = niveauxExport.includes(niveauExport) ? niveauExport : '';
  const parcoursExportables = niveauExportActif
    ? PARCOURS_PAR_NIVEAU[niveauExportActif] || []
    : [];
  const parcoursExportActif = parcoursExportables.includes(parcoursExport) ? parcoursExport : '';
  const groupesExportables = useMemo(
    () => [...new Set(examensTermines
      .filter((examen) => (!niveauExportActif || examen.niveau === niveauExportActif)
        && (!parcoursExportActif || examen.parcours === parcoursExportActif))
      .map((examen) => examen.groupe)
      .filter(Boolean))].sort(),
    [examensTermines, niveauExportActif, parcoursExportActif]
  );
  const groupeExportActif = groupesExportables.includes(groupeExport) ? groupeExport : '';
  const examensTelechargeables = useMemo(
    () => {
      const termes = normaliserRecherche(recherche).split(/\s+/).filter(Boolean);
      return examensTermines.filter((examen) => (!niveauExportActif || examen.niveau === niveauExportActif)
        && (!parcoursExportActif || examen.parcours === parcoursExportActif)
        && (!groupeExportActif || examen.groupe === groupeExportActif)
        && termes.every((terme) => normaliserRecherche(examen.matiere).includes(terme)));
    },
    [examensTermines, groupeExportActif, niveauExportActif, parcoursExportActif, recherche]
  );
  const examensNiveauExport = useMemo(
    () => examensTermines.filter((examen) => examen.niveau === niveauExportActif),
    [examensTermines, niveauExportActif]
  );

  useEffect(() => {
    let actif = true;
    async function charger() {
      setChargementExamens(true);
      try {
        const { data } = await api.get('/examens', {
          params: { annee_id: annee.id },
        });
        if (!actif) return;
        const tries = [...data].sort((a, b) =>
          `${b.date_examen}${b.heure_debut}`.localeCompare(`${a.date_examen}${a.heure_debut}`)
        );
        setExamens(tries);
        setExamenId((actuel) => tries.some((examen) => String(examen.id) === actuel)
          ? actuel
          : String(tries[0]?.id || ''));
      } catch (erreur) {
        if (actif) {
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger les examens.',
          });
        }
      } finally {
        if (actif) setChargementExamens(false);
      }
    }
    if (!annee?.id) return () => { actif = false; };
    charger();
    return () => { actif = false; };
  }, [annee?.id]);

  useEffect(() => {
    let actif = true;
    if (!examenId) return () => { actif = false; };
    let actualisation;

    async function chargerListe() {
      try {
        const { data } = await api.get(`/presences/examen/${examenId}`);
        if (actif) {
          setDetail(data);
          if (!['a_venir', 'en_cours'].includes(data.phase)) {
            window.clearInterval(actualisation);
          }
        }
      } catch (erreur) {
        if (actif) {
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger la liste des présences.',
          });
        }
      }
    }

    chargerListe();
    actualisation = window.setInterval(chargerListe, 30_000);
    return () => {
      actif = false;
      window.clearInterval(actualisation);
    };
  }, [examenId]);

  useEffect(() => {
    let actif = true;
    if (!examenId) return () => { actif = false; };

    async function chargerNotes() {
      try {
        const { data } = await api.get(`/notes/examen/${examenId}`);
        if (actif) {
          setFeuilleNotes(data);
          setNotesErreurExamenId(null);
        }
      } catch (erreur) {
        if (actif) {
          setNotesErreurExamenId(Number(examenId));
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger les notes.',
          });
        }
      }
    }
    chargerNotes();
    return () => { actif = false; };
  }, [examenId]);

  async function enregistrerNote(etudiant, type, champ) {
    const cle = `${examenId}:${etudiant.etudiant_id}:${type}`;
    if (!Object.prototype.hasOwnProperty.call(brouillonsNotes, cle)) return;
    const brut = brouillonsNotes[cle];
    const valeur = brut === '' ? null : Number(brut);
    if (brut !== '' && (!Number.isFinite(valeur) || valeur < 0 || valeur > 20)) {
      setMessage({ type: 'err', texte: 'La note doit être comprise entre 0 et 20.' });
      return;
    }
    const existante = feuilleNotesActive?.etudiants.find((ligne) => ligne.etudiant_id === etudiant.etudiant_id)?.[champ];
    if ((valeur === null && existante == null) || (valeur !== null && existante != null && Number(existante) === valeur)) {
      setBrouillonsNotes((brouillons) => {
        const prochains = { ...brouillons };
        delete prochains[cle];
        return prochains;
      });
      return;
    }

    setEtatNotes((etats) => ({ ...etats, [cle]: 'saving' }));
    try {
      await api.put(`/notes/examen/${examenId}/etudiant/${etudiant.etudiant_id}`, {
        type_epreuve: type,
        valeur,
      });
      setFeuilleNotes((feuille) => {
        if (!feuille || Number(feuille.examen.id) !== Number(examenId)) return feuille;
        return {
          ...feuille,
          etudiants: feuille.etudiants.map((ligne) => (
            ligne.etudiant_id === etudiant.etudiant_id
              ? {
                ...ligne,
                [champ]: valeur,
                note_finale: calculerNoteFinale(feuille.examen.mode_evaluation, {
                  ...ligne,
                  [champ]: valeur,
                }),
              }
              : ligne
          )),
        };
      });
      setBrouillonsNotes((brouillons) => {
        const prochains = { ...brouillons };
        delete prochains[cle];
        return prochains;
      });
      setEtatNotes((etats) => ({ ...etats, [cle]: 'saved' }));
    } catch (erreur) {
      setEtatNotes((etats) => ({ ...etats, [cle]: 'error' }));
      setMessage({
        type: 'err',
        texte: erreur.response?.data?.erreur || 'Impossible d’enregistrer la note.',
      });
    }
  }

  async function chargerDonneesExport(examen) {
    const [{ data: presence }, { data: feuille }] = await Promise.all([
      api.get(`/presences/examen/${examen.id}`),
      api.get(`/notes/examen/${examen.id}`),
    ]);
    return { presence, feuille };
  }

  function nomPdfExamen(examen) {
    const classe = `${examen.niveau} ${libelleParcoursExamen(examen)} ${examen.groupe}`;
    const typeSecondeNote = examen.mode_evaluation === 'np' ? 'Projet' : 'Rattrapage';
    return `${nomFichier(classe)} - ${nomFichier(examen.matiere)} - Normale et ${nomFichier(typeSecondeNote)}`;
  }

  async function telechargerExamenPdf(examen) {
    setTelechargement(`pdf-${examen.id}`);
    try {
      const { presence, feuille } = await chargerDonneesExport(examen);
      const pdf = pdfListe(
        examen,
        presence,
        feuille,
        annee.libelle,
        locale,
        t,
        emplacementsSignatures(examen, examensSession)
      );
      pdf.save(`${nomPdfExamen(examen)}.pdf`);
    } catch (erreur) {
      setMessage({
        type: 'err',
        texte: erreur.response?.data?.erreur || 'Impossible de télécharger la liste.',
      });
    } finally {
      setTelechargement('');
    }
  }

  async function imprimerExamenPdf(examen) {
    setMessage(null);
    const fenetreImpression = window.open('', '_blank');
    if (!fenetreImpression) {
      setMessage({ type: 'err', texte: 'Autorisez les fenêtres contextuelles pour imprimer la liste.' });
      return;
    }

    fenetreImpression.document.write('<!doctype html><title>Préparation du PDF…</title><p>Préparation du PDF…</p>');
    fenetreImpression.document.close();
    setTelechargement(`impression-${examen.id}`);
    try {
      const { presence, feuille } = await chargerDonneesExport(examen);
      const pdf = pdfListe(
        examen,
        presence,
        feuille,
        annee.libelle,
        locale,
        t,
        emplacementsSignatures(examen, examensSession)
      );
      pdf.autoPrint({ variant: 'non-conform' });
      const url = pdf.output('bloburl');
      fenetreImpression.location.href = url;
      fenetreImpression.focus();
      const surveillerFermeture = window.setInterval(() => {
        if (fenetreImpression.closed) {
          window.clearInterval(surveillerFermeture);
          URL.revokeObjectURL(url);
        }
      }, 1000);
    } catch (erreur) {
      fenetreImpression.close();
      setMessage({
        type: 'err',
        texte: erreur.response?.data?.erreur || 'Impossible de préparer l’impression de la liste.',
      });
    } finally {
      setTelechargement('');
    }
  }

  async function telechargerZipNiveau() {
    if (!niveauExportActif || !examensNiveauExport.length) return;
    setTelechargement('zip');
    try {
      const zip = new JSZip();
      const prefixeClasse = parcoursExportActif && groupeExportActif
        ? `${niveauExportActif} ${libelleParcours(parcoursExportActif)} ${groupeExportActif}`
        : niveauExportActif;
      const occurrences = new Map();
      examensNiveauExport.forEach((examen) => {
        const base = nomPdfExamen(examen);
        occurrences.set(base, (occurrences.get(base) || 0) + 1);
      });
      let index = 0;
      const ouvriers = Array.from(
        { length: Math.min(4, examensNiveauExport.length) },
        async () => {
          while (index < examensNiveauExport.length) {
            const examen = examensNiveauExport[index];
            index += 1;
            const { presence, feuille } = await chargerDonneesExport(examen);
            const pdf = pdfListe(
              examen,
              presence,
              feuille,
              annee.libelle,
              locale,
              t,
              emplacementsSignatures(examen, examensSession)
            );
            const base = nomPdfExamen(examen);
            const suffixe = occurrences.get(base) > 1 ? ` - ${nomFichier(examen.date_examen)}` : '';
            zip.file(`${base}${suffixe}.pdf`, pdf.output('arraybuffer'));
          }
        }
      );
      const resultats = await Promise.allSettled(ouvriers);
      const resultatEchoue = resultats.find((resultat) => resultat.status === 'rejected');
      if (resultatEchoue) throw resultatEchoue.reason;
      const fichier = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const url = URL.createObjectURL(fichier);
      const lien = document.createElement('a');
      lien.href = url;
      lien.download = `Listes ${nomFichier(prefixeClasse)} - ${nomFichier(annee.libelle)}.zip`;
      document.body.append(lien);
      lien.click();
      lien.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (erreur) {
      setMessage({
        type: 'err',
        texte: erreur.response?.data?.erreur || 'Impossible de créer le ZIP des listes.',
      });
    } finally {
      setTelechargement('');
    }
  }

  if (!annee?.id) {
    return (
      <div className="pr liste-presences">
        <div className="lp-vide">{t('Aucune année sélectionnée')}</div>
      </div>
    );
  }

  return (
    <div className="pr liste-presences">
      {message && (
        <div className="lp-ne-pas-imprimer">
          <Notification
            key={`${message.type}-${message.texte}`}
            type={message.type}
            message={t(message.texte)}
            onClose={() => setMessage(null)}
          />
        </div>
      )}

      <section className="lp-section">
        <div className="lp-outils lp-ne-pas-imprimer">
          <svg className="lp-recherche-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <label className="lp-recherche">
            <input
              type="search"
              value={recherche}
              onChange={(event) => setRecherche(event.target.value)}
              placeholder={t('Rechercher une matière…')}
              aria-label={t('Rechercher par matière')}
            />
          </label>
        </div>

        {!chargementExamens && sessionsSemestre.length > 0 && (
          <div className="lp-export lp-ne-pas-imprimer">
            <div className="lp-export-liste-entete">
              <div>
                <strong>{t('Examens disponibles')}</strong>
                <span>{examensTelechargeables.length} {t('examen(s)')}</span>
              </div>
              <div className="lp-export-liste-actions">
                <div className="lp-session-selecteur tb-action tb-selecteur" ref={sessionMenuRef}>
                  <button
                    type="button"
                    className="tb-selecteur-declencheur"
                    aria-label={t('Choisir une session')}
                    aria-haspopup="dialog"
                    aria-expanded={sessionMenuOuvert}
                    onClick={() => setSessionMenuOuvert((ouvert) => !ouvert)}
                  >
                    <span>
                      <small>{t('Session')}</small>
                      <strong>{t(typeSession === 'normale' ? 'Normale' : 'Rattrapage')}</strong>
                    </span>
                    <span className="tb-selecteur-chevron">
                      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m2.5 4.5 3.5 3 3.5-3" />
                      </svg>
                    </span>
                  </button>
                  {sessionMenuOuvert && (
                    <div className="tb-popover tb-selection-menu lp-session-menu" role="dialog" aria-label={t('Choisir une session')}>
                      <b>{t('Choisir une session')}</b>
                      <div className="tb-profil-actions">
                        {['normale', 'rattrapage'].map((valeur) => (
                          <button
                            type="button"
                            key={valeur}
                            className="tb-selection-option"
                            aria-pressed={typeSession === valeur}
                            onClick={() => {
                              setTypeSession(valeur);
                              setSessionMenuOuvert(false);
                            }}
                          >
                            <span>{t(valeur === 'normale' ? 'Normale' : 'Rattrapage')}</span>
                            {typeSession === valeur && <small>{t('Active')}</small>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="pr-btn lp-export-zip"
                  onClick={telechargerZipNiveau}
                  disabled={!niveauExportActif || !examensNiveauExport.length || Boolean(telechargement)}
                  title={telechargement === 'zip'
                    ? t('Préparation du ZIP…')
                    : niveauExportActif
                      ? `${t('Télécharger toutes les listes de')} ${niveauExportActif} (${examensNiveauExport.length})`
                      : t('Choisissez un niveau pour créer le ZIP')}
                  aria-label={telechargement === 'zip'
                    ? t('Préparation du ZIP…')
                    : niveauExportActif
                      ? `${t('Télécharger toutes les listes de')} ${niveauExportActif} (${examensNiveauExport.length})`
                      : t('Choisissez un niveau pour créer le ZIP')}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12m-4-4 4 4 4-4" />
                    <path d="M5 17v4h14v-4" />
                  </svg>
                  <span>{t('Télécharger ZIP')}</span>
                </button>
                <div className="lp-export-filtres-conteneur" ref={filtresRef}>
                  <button
                    type="button"
                    className={`lp-export-filtres-bouton ${niveauExportActif || parcoursExportActif || groupeExportActif ? 'actif' : ''}`}
                    aria-label={t('Filtrer les examens')}
                    title={t('Filtrer les examens')}
                    aria-haspopup="dialog"
                    aria-expanded={filtresOuverts}
                    onClick={() => setFiltresOuverts((ouvert) => !ouvert)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 6h16M7 12h10m-7 6h4" />
                      <circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none" />
                      <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
                      <circle cx="11" cy="18" r="1.5" fill="currentColor" stroke="none" />
                    </svg>
                    <span>{t('Filtrer')}</span>
                    {(niveauExportActif || parcoursExportActif || groupeExportActif) && (
                      <span className="lp-export-filtres-compte">
                        {[niveauExportActif, parcoursExportActif, groupeExportActif].filter(Boolean).length}
                      </span>
                    )}
                  </button>
                  {filtresOuverts && (
                    <div className="lp-export-filtres-menu" role="dialog" aria-label={t('Filtres des examens')}>
                      <strong className="lp-export-filtres-titre">{t('Filtres')}</strong>
                      <label>
                        <span>{t('Niveau')}</span>
                        <select
                          value={niveauExportActif}
                          onChange={(event) => {
                            setNiveauExport(event.target.value);
                            setParcoursExport('');
                            setGroupeExport('');
                          }}
                          disabled={Boolean(telechargement)}
                        >
                          <option value="">{t('Tous les niveaux')}</option>
                          {niveauxExport.map((niveau) => <option value={niveau} key={niveau}>{niveau}</option>)}
                        </select>
                      </label>
                      <label>
                        <span>{t('Parcours')}</span>
                        <select
                          value={parcoursExportActif}
                          onChange={(event) => {
                            setParcoursExport(event.target.value);
                            setGroupeExport('');
                          }}
                          disabled={!niveauExportActif || Boolean(telechargement)}
                        >
                          <option value="">{t('Tous les parcours')}</option>
                          {parcoursExportables.map((parcours) => <option value={parcours} key={parcours}>{libelleParcours(parcours)}</option>)}
                        </select>
                      </label>
                      <label>
                        <span>{t('Groupe')}</span>
                        <select
                          value={groupeExportActif}
                          onChange={(event) => setGroupeExport(event.target.value)}
                          disabled={!parcoursExportActif || Boolean(telechargement)}
                        >
                          <option value="">{t('Tous les groupes')}</option>
                          {groupesExportables.map((groupe) => <option value={groupe} key={groupe}>{groupe}</option>)}
                        </select>
                      </label>
                      {(niveauExportActif || parcoursExportActif || groupeExportActif) && (
                        <button
                          type="button"
                          onClick={() => {
                            setNiveauExport('');
                            setParcoursExport('');
                            setGroupeExport('');
                          }}
                        >
                          {t('Tout effacer')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {examensTelechargeables.length ? (
              <div className="lp-export-examens">
                {examensTelechargeables.map((examen) => (
                  <div className={`lp-export-examen ${String(examen.id) === examenId ? 'selectionne' : ''}`} key={examen.id}>
                    <button
                      type="button"
                      className="lp-export-examen-selection"
                      aria-pressed={String(examen.id) === examenId}
                      aria-label={`${t('Afficher la liste de présence')} ${examen.matiere} ${examen.niveau} ${libelleParcoursExamen(examen)} ${examen.groupe}`}
                      onClick={() => {
                        setExamenId(String(examen.id));
                        setMessage(null);
                      }}
                    >
                      <span className="lp-export-date" aria-hidden="true">
                        <strong>{new Date(`${examen.date_examen}T00:00:00`).toLocaleDateString(locale, { day: '2-digit' })}</strong>
                        <span>{new Date(`${examen.date_examen}T00:00:00`).toLocaleDateString(locale, { month: 'short' })}</span>
                      </span>
                      <span className="lp-export-examen-infos">
                        <strong>{examen.matiere}</strong>
                        <span>{dateLocale(examen.date_examen, locale)}</span>
                      </span>
                      <span className="lp-export-classe">
                        <span>{examen.niveau}</span>
                        <span>{libelleParcoursExamen(examen)}</span>
                        <span>{examen.groupe}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`lp-export-pdf ${telechargement === `pdf-${examen.id}` ? 'en-cours' : ''}`}
                      onClick={() => telechargerExamenPdf(examen)}
                      disabled={Boolean(telechargement)}
                      title={telechargement === `pdf-${examen.id}` ? t('Préparation…') : t('Télécharger PDF')}
                      aria-label={`${t('Télécharger en PDF')} ${examen.matiere} ${examen.niveau} ${libelleParcoursExamen(examen)} ${examen.groupe}`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {telechargement === `pdf-${examen.id}`
                          ? <><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" /></>
                          : <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M5 17v4h14v-4" /></>}
                      </svg>
                    </button>
                    <button
                      type="button"
                      className={`lp-export-imprimer ${telechargement === `impression-${examen.id}` ? 'en-cours' : ''}`}
                      onClick={() => imprimerExamenPdf(examen)}
                      disabled={Boolean(telechargement)}
                      title={`${t(telechargement === `impression-${examen.id}` ? 'Préparation…' : 'Imprimer la liste')} · ${examen.matiere}`}
                      aria-label={`${t('Imprimer la liste')} ${examen.matiere} ${examen.niveau} ${libelleParcoursExamen(examen)} ${examen.groupe}`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                        <path d="M6 14h12v7H6zM18 12h.01" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="lp-export-vide">
                {t(recherche.trim()
                  ? 'Aucune matière ne correspond à la recherche.'
                  : 'Aucun examen ne correspond à ces filtres.')}
              </div>
            )}
          </div>
        )}

        {chargementExamens ? (
          <div className="lp-vide">{t('Chargement des examens…')}</div>
        ) : examens.length === 0 ? (
          <div className="lp-vide">{t('Aucun examen n’est enregistré pour cette année.')}</div>
        ) : examensSession.length === 0 ? (
          <div className="lp-vide">{t('Aucun examen n’est enregistré pour cette session.')}</div>
        ) : examenId && !detailActif ? (
          <div className="lp-vide">{t('Chargement de la liste de présence…')}</div>
        ) : detailActif ? (
          <>
            <div className="lp-document">
              <div className="lp-document-entete">
                <img className="lp-document-marque" src={logoEni} alt={t('Logo de l’ENI')} />
                <div className="lp-document-titre">
                  <span className="lp-surtitre">{t('ÉCOLE NATIONALE D’INFORMATIQUE')}</span>
                  <h4>{t('LISTE DE NOTES ET D’ÉMARGEMENT')}</h4>
                  <span className="lp-document-parcours">{t('Parcours').toLocaleUpperCase(locale)} : {libelleClasseExamen(detailActif.examen)}</span>
                  <span>{t('Année universitaire')} : <strong>{annee.libelle}</strong></span>
                </div>
                <div className="lp-document-numero">
                  <span>{t('Effectif')}</span>
                  <strong>{detailActif.liste.length}</strong>
                </div>
              </div>

              <div className="lp-document-infos">
                <div className="lp-document-session-salle">
                  <div><span>{t('Session')}</span><strong>{t(detailActif.examen.type_session === 'rattrapage' ? 'Rattrapage' : 'Normale')} {detailActif.examen.semestre}</strong></div>
                  <div><span>{t('Salle')} N°</span><strong>{detailActif.examen.salle}</strong></div>
                </div>
                <div className="lp-document-matiere" aria-label={t('Épreuve')}>
                  {detailActif.examen.matiere}
                </div>
                <div className="lp-document-epreuve"><span>{t('Épreuve')} :</span><strong>{detailActif.examen.matiere}</strong></div>
              </div>

              <div className="lp-etapes-document" aria-label={t('Étapes de traitement')}>
                {[
                  ['correction', 'Correction'],
                  ['depouillement', 'Dépouillement'],
                  ['transcription', 'Transcription'],
                ].map(([cle, libelle]) => (
                  <div className="lp-etape-document" key={cle}>
                    <span>{t(libelle)}</span>
                    <span className={`lp-etape-case ${feuilleNotesActive?.examen[cle] ? 'faite' : ''}`} aria-label={t(feuilleNotesActive?.examen[cle] ? 'Terminé' : 'À faire')}>
                      {feuilleNotesActive?.examen[cle] ? '×' : ''}
                    </span>
                  </div>
                ))}
              </div>

              <div className="lp-table-conteneur">
                {chargementNotes && <div className="lp-note-aide">{t('Chargement des notes…')}</div>}
                {(pagesEtudiants.length ? pagesEtudiants : [[]]).map((pageEtudiants, pageIndex) => (
                <table className={`lp-table lp-table-page${pageIndex === 0 ? ' premiere' : ''}`} key={pageIndex}>
                  <colgroup>
                    {(colonnesNotes.some((colonne) => colonne.finale)
                      ? LARGEURS_COLONNES_AVEC_PROJET.map(
                        (largeur) => (largeur / TOTAL_LARGEURS_COLONNES_AVEC_PROJET) * 100
                      )
                      : colonnesNotes.length > 1
                        ? [10, 22, 17, 17, 17, 17]
                        : [10, 37, 29, 24]
                    ).map((largeur, index) => (
                      <col key={index} style={{ width: `${largeur}%` }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="lp-no" rowSpan="2">N°</th>
                      <th className="lp-nom-entete" rowSpan="2">{t('Nom et prénom')}</th>
                      {colonnesNotes.map((colonne) => (
                        colonne.finale
                          ? <th className="lp-groupe-entete lp-note-finale-entete" rowSpan="2" key={colonne.type}>{t(colonne.libelle)}</th>
                          : <th className="lp-groupe-entete" colSpan="2" key={colonne.type}>{t(colonne.libelle)}</th>
                      ))}
                    </tr>
                    <tr>
                      {colonnesNotes.filter((colonne) => !colonne.finale).map((colonne) => (
                        <Fragment key={colonne.type}>
                          <th>{t('Émargement')}</th>
                          <th>{t('Note')}</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageEtudiants.map((etudiant) => (
                      <tr key={etudiant.etudiant_id}>
                        <td className="lp-no">{formaterMatricule(etudiant.matricule, etudiant.parcours)}</td>
                        <td className="lp-nom">
                          <span>{etudiant.nom}</span>
                          {estEtudiantExterne(etudiant, detailActif.examen) && (
                            <small className="lp-classe-externe">{libelleClasseEtudiant(etudiant)}</small>
                          )}
                        </td>
                        {colonnesNotes.map((colonne) => {
                          const cle = `${examenId}:${etudiant.etudiant_id}:${colonne.type}`;
                          const ligneNotes = notesParEtudiant.get(etudiant.etudiant_id);
                          const valeur = Object.prototype.hasOwnProperty.call(brouillonsNotes, cle)
                            ? brouillonsNotes[cle]
                            : ligneNotes?.[colonne.champ] ?? '';
                          const etat = etatNotes[cle];
                          if (colonne.finale) {
                            return (
                              <td className="lp-note-cellule lp-note-finale" key={colonne.type}>
                                {valeur === '' ? '—' : valeur}
                              </td>
                            );
                          }
                          return (
                            <Fragment key={colonne.type}>
                              <td className="lp-emargement">
                                {colonne.type === 'normale' && (
                                  <span className={`lp-statut ${etudiant.present ? 'present' : examenTermine ? 'absent' : 'attente'}`}>
                                    {t(etudiant.present ? 'Présent' : examenTermine ? 'Absent' : 'En attente')}
                                  </span>
                                )}
                                {colonne.type !== 'normale' && etudiant.present && (
                                  <span className="lp-signature-ligne" aria-hidden="true" />
                                )}
                              </td>
                              <td className="lp-note-cellule">
                                <input
                                  className="lp-note-input"
                                  type="number"
                                  min="0"
                                  max="20"
                                  step="0.01"
                                  value={valeur}
                                  disabled
                                  aria-label={`${t(colonne.libelle)} / 20 — ${etudiant.nom}`}
                                  onChange={(event) => {
                                    setBrouillonsNotes((brouillons) => ({ ...brouillons, [cle]: event.target.value }));
                                    setEtatNotes((etats) => {
                                      const prochains = { ...etats };
                                      delete prochains[cle];
                                      return prochains;
                                    });
                                  }}
                                  onBlur={() => enregistrerNote(etudiant, colonne.type, colonne.champ)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') event.currentTarget.blur();
                                  }}
                                />
                                {etat && (
                                  <small className={`lp-note-etat ${etat}`}>
                                    {t(etat === 'saving' ? 'Enregistrement…' : etat === 'saved' ? 'Enregistré' : 'Échec')}
                                  </small>
                                )}
                              </td>
                            </Fragment>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                ))}
                {!listeEtudiants.length && <div className="lp-vide">{t('Aucun étudiant n’est inscrit à cet examen.')}</div>}
              </div>
              <div className="lp-pied">
                <span className="lp-pied-date">
                  {t('Liste éditée le')} {new Date().toLocaleString(locale)}
                </span>
                <div className="lp-signatures-surveillants">
                  <div className="lp-signature-surveillant">
                    <div className="lp-signature-identites">
                      {signaturesActives.map((signature) => (
                        <span className="lp-signature-identite" key={signature.id}>
                          <strong>{signature.nom}</strong>
                          {signature.salle && <span>{t('Salle')} {signature.salle}</span>}
                        </span>
                      ))}
                    </div>
                    <span className="lp-signature-espace" aria-hidden="true" />
                  </div>
                </div>
              </div>
            </div>
            <div className="lp-bas-page lp-ne-pas-imprimer">
              {listeEtudiants.length} {t('étudiant(s) affiché(s)')} · {presents} {t('présent(s)')} · {absents} {t('absent(s)')} · {enAttente} {t('en attente')}
            </div>
          </>
        ) : (
          <div className="lp-vide">{t('Aucun examen sélectionné.')}</div>
        )}
      </section>
    </div>
  );
}
