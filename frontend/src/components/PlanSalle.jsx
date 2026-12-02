import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { jsPDF } from 'jspdf';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import { formaterMatricule, libelleParcours } from '../constantes';
import Notification from './Notification';
import ConfirmationDialog from './ConfirmationDialog';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import './PageReferentiel.css';
import './PlanSalle.css';

const BASE = '/repartition';
const MAX_CLASSES = 4;

const couleur = () => ({ fond: '#edf2ee', trait: '#c9d5cd', texte: '#52665a' });
const nomClasse = (c) => `${c.niveau} ${libelleParcours(c.parcours)} ${c.groupe}`;
const classeNiveau = (niveau) => `niveau-${String(niveau || '').toLowerCase()}`;
function texteErreur(e) {
  const msg = e.response?.data?.erreur;
  if (e.response?.status === 404 && /^route introuvable/i.test(msg || '')) {
    return 'Route introuvable.';
  }
  return msg || 'Impossible de joindre le serveur.';
}

// Petite étiquette de classe, de la couleur de son niveau
function EtiquetteClasse({ c }) {
  return (
    <span className={`ps-classe ${classeNiveau(c.niveau)}`}>
      {nomClasse(c)}
      <small>{c.effectif}</small>
    </span>
  );
}

function cotePorte({ x, y }) {
  if (x === 0) return 'gauche';
  if (x === 100) return 'droite';
  if (y === 0) return 'haut';
  return 'bas';
}

function paireTablesPresDeLaPorte(elementSalle, tablesPlan, colonnes, position, point) {
  if (!elementSalle || !tablesPlan.length) return null;
  const cote = cotePorte(position);
  const vertical = cote === 'gauche' || cote === 'droite';
  const nombreRangees = Math.ceil(tablesPlan.length / colonnes);
  const candidats = [];
  for (let avant = 0; avant < tablesPlan.length - 1; avant++) {
    const apres = vertical ? avant + colonnes : avant + 1;
    if (apres >= tablesPlan.length) continue;
    const colonne = avant % colonnes;
    const rangee = Math.floor(avant / colonnes);
    if (vertical) {
      const colonnesLigne = Math.min(colonnes, tablesPlan.length - rangee * colonnes);
      const estColonneBord = cote === 'gauche' ? colonne === 0 : colonne === colonnesLigne - 1;
      if (!estColonneBord) continue;
    } else if (cote === 'haut' ? rangee !== 0 : Math.floor(apres / colonnes) !== nombreRangees - 1) {
      continue;
    }

    const elementAvant = elementSalle.querySelector(`[data-table-index="${avant}"]`);
    const elementApres = elementSalle.querySelector(`[data-table-index="${apres}"]`);
    if (!elementAvant || !elementApres) continue;
    const rectAvant = elementAvant.getBoundingClientRect();
    const rectApres = elementApres.getBoundingClientRect();
    const milieuX = (rectAvant.left + rectAvant.right + rectApres.left + rectApres.right) / 4;
    const milieuY = (rectAvant.top + rectAvant.bottom + rectApres.top + rectApres.bottom) / 4;
    const distance = vertical ? Math.abs(point.y - milieuY) : Math.abs(point.x - milieuX);
    candidats.push({ avant, apres, direction: vertical ? 'verticale' : 'horizontale', colonne, rangee, distance });
  }
  return candidats.sort((a, b) => a.distance - b.distance)[0] || null;
}

function paireTablesPorte(nombreTables, colonnes, position) {
  if (nombreTables < 2) return null;
  const rangees = Math.ceil(nombreTables / colonnes);
  const cote = cotePorte(position);
  if (cote === 'gauche' || cote === 'droite') {
    if (rangees < 2) return null;
    const rangee = Math.min(rangees - 2, Math.round((position.y / 100) * (rangees - 2)));
    const nbColsCommunes = Math.min(
      colonnes,
      nombreTables - rangee * colonnes,
      nombreTables - (rangee + 1) * colonnes
    );
    if (nbColsCommunes < 1) return null;
    const colonne = cote === 'gauche' ? 0 : nbColsCommunes - 1;
    return {
      avant: rangee * colonnes + colonne,
      apres: (rangee + 1) * colonnes + colonne,
      direction: 'verticale',
      colonne,
      rangee,
    };
  }
  const rangee = cote === 'haut' ? 0 : rangees - 1;
  const colsDansRangee = Math.min(colonnes, nombreTables - rangee * colonnes);
  if (colsDansRangee < 2) return null;
  const colonne = Math.min(colsDansRangee - 2, Math.round((position.x / 100) * (colsDansRangee - 2)));
  const avant = rangee * colonnes + colonne;
  return { avant, apres: avant + 1, direction: 'horizontale', rangee };
}

function TableSalle({ table, index, classeParId, className = '' }) {
  const placesParClasse = new Map();
  table.places.forEach((place) => {
    if (!placesParClasse.has(place.classe_id)) placesParClasse.set(place.classe_id, []);
    placesParClasse.get(place.classe_id).push(place);
  });

  return (
    <div className={`ps-table ${table.places.length ? '' : 'vide'} ${className}`} data-table-index={index}>
      <span className="ps-table-num">{table.numero}</span>
      <div className="ps-numeros">
        {[...placesParClasse.entries()].map(([classeId, places]) => (
          <div className="ps-classe-numeros" key={classeId}>
            {places.map((p) => {
              const c = classeParId.get(p.classe_id);
              const col = couleur(c?.niveau);
              const matricule = formaterMatricule(p.matricule, c?.parcours);
              return (
                <span
                  key={`${p.classe_id}-${p.rang}`}
                  className={`ps-num ${p.rang > 1 ? 'second' : ''}`}
                  style={{ '--fond': col.fond, '--trait': col.trait, color: col.texte }}
                  title={c ? `${nomClasse(c)} · n° ${matricule}` : matricule}
                >
                  {matricule}
                </span>
              );
            })}
          </div>
        ))}
        {!table.places.length && <span className="ps-libre">libre</span>}
      </div>
    </div>
  );
}

function porteRotation(cote) {
  return { gauche: 0, droite: 180, haut: -90, bas: 90 }[cote];
}

function Porte({ cote }) {
  return (
    <svg viewBox="0 0 80 100" aria-hidden="true" style={{ transform: `rotate(${porteRotation(cote)}deg)` }}>
      <rect x="0" y="20" width="9" height="72" rx="2" fill="#87948c" />
      <circle cx="4.5" cy="58" r="1.8" fill="#f2f5f3" />
      <path d="M9 20 A70 70 0 0 1 79 90" fill="none" stroke="#87948c" strokeWidth="2" strokeDasharray="4 4" />
      <path d="M0 92 H80" stroke="#cbd6cf" strokeWidth="2" />
    </svg>
  );
}

export default function PlanSalle() {
  const { t, locale } = useLanguage();
  const { annee } = useAnnee();
  const anneeId = annee?.id;

  const [donnees, setDonnees] = useState({ salles: [], sansSalle: [], surveillantsLibres: [] });
  const [examens, setExamens] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [salleId, setSalleId] = useState(null); // salle dont on voit le plan
  const [plan, setPlan] = useState(null);
  const [recherche, setRecherche] = usePersistedState('filtres:plan-salle:recherche', '');
  usePageSearch(setRecherche);
  const [filtreSalles, setFiltreSalles] = useState('toutes');
  const [filtreClasse, setFiltreClasse] = useState('');
  const [filtresClasseOuverts, setFiltresClasseOuverts] = useState(false);
  const [confirmationRepartitionOuverte, setConfirmationRepartitionOuverte] = useState(false);
  const [tout, setTout] = useState(false);
  const [editionSalleId, setEditionSalleId] = useState(null);
  const [surveillantsSelection, setSurveillantsSelection] = useState([]);
  const [responsableSelection, setResponsableSelection] = useState('');
  const [menuResponsablesOuvert, setMenuResponsablesOuvert] = useState(false);
  const [positionMenuResponsables, setPositionMenuResponsables] = useState(null);
  const [info, setInfo] = useState(null); // { type, texte, details }
  const [occupe, setOccupe] = useState(false);
  const [exportEnCours, setExportEnCours] = useState(false);
  const [largeurEcran, setLargeurEcran] = useState(() => window.innerWidth);
  const [pairePorteMesuree, setPairePorteMesuree] = useState(null);
  const planRef = useRef(null);
  const salleRef = useRef(null);
  const aDefile = useRef(null);
  const responsableMenuRef = useRef(null);
  const responsableBoutonRef = useRef(null);
  const responsablesListeRef = useRef(null);
  const filtresClasseRef = useRef(null);

  useLayoutEffect(() => {
    if (!menuResponsablesOuvert) return undefined;
    const actualiserPosition = () => {
      const bouton = responsableBoutonRef.current;
      if (!bouton) return;
      const rect = bouton.getBoundingClientRect();
      const marge = 12;
      const espaceBas = window.innerHeight - rect.bottom - marge;
      const espaceHaut = rect.top - marge;
      const ouvrirVersHaut = espaceBas < 150 && espaceHaut > espaceBas;
      const hauteurMax = Math.max(100, Math.min(220, ouvrirVersHaut ? espaceHaut : espaceBas));
      const largeur = Math.min(rect.width, window.innerWidth - marge * 2);
      const gauche = Math.min(Math.max(marge, rect.left), window.innerWidth - largeur - marge);
      setPositionMenuResponsables({
        position: 'fixed',
        left: gauche,
        width: largeur,
        maxHeight: hauteurMax,
        top: ouvrirVersHaut ? Math.max(marge, rect.top - 5 - hauteurMax) : rect.bottom + 5,
      });
    };
    actualiserPosition();
    window.addEventListener('resize', actualiserPosition);
    window.addEventListener('scroll', actualiserPosition, true);
    return () => {
      window.removeEventListener('resize', actualiserPosition);
      window.removeEventListener('scroll', actualiserPosition, true);
    };
  }, [menuResponsablesOuvert, surveillantsSelection.length]);

  useEffect(() => {
    if (!menuResponsablesOuvert) return undefined;
    const fermerExterieur = (event) => {
      if (!responsableMenuRef.current?.contains(event.target)
        && !responsablesListeRef.current?.contains(event.target)) {
        setMenuResponsablesOuvert(false);
      }
    };
    document.addEventListener('pointerdown', fermerExterieur);
    return () => document.removeEventListener('pointerdown', fermerExterieur);
  }, [menuResponsablesOuvert]);

  useEffect(() => {
    if (!filtresClasseOuverts) return undefined;
    const fermerExterieur = (event) => {
      if (!filtresClasseRef.current?.contains(event.target)) setFiltresClasseOuverts(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    return () => document.removeEventListener('pointerdown', fermerExterieur);
  }, [filtresClasseOuverts]);

  function actualiserPairePorte(position, clientX, clientY) {
    const paire = paireTablesPresDeLaPorte(
      salleRef.current,
      tablesPlan,
      colonnesAffichees,
      position,
      { x: clientX, y: clientY }
    );
    setPairePorteMesuree(paire);
    return paire;
  }

  useEffect(() => {
    const actualiserLargeur = () => setLargeurEcran(window.innerWidth);
    window.addEventListener('resize', actualiserLargeur);
    return () => window.removeEventListener('resize', actualiserLargeur);
  }, []);

  const charger = useCallback(async () => {
    if (!anneeId) {
      setDonnees({ salles: [], sansSalle: [], surveillantsLibres: [] });
      setExamens([]);
      setChargement(false);
      return true;
    }
    try {
      const params = { annee_id: anneeId };
      const [{ data }, { data: examensAnnee }, { data: surveillantsAnnee }] = await Promise.all([
        api.get(BASE, { params }),
        api.get('/examens', { params }),
        api.get('/ref/surveillants', { params }),
      ]);
      const titreParSurveillant = new Map(
        surveillantsAnnee.map((surveillant) => [Number(surveillant.id), surveillant.titre])
      );
      setDonnees({
        ...data,
        salles: data.salles.map((salle) => ({
          ...salle,
          surveillants: salle.surveillants.map((surveillant) => ({
            ...surveillant,
            titre: surveillant.titre || titreParSurveillant.get(Number(surveillant.id)),
          })),
        })),
        surveillantsLibres: data.surveillantsLibres.map((surveillant) => ({
          ...surveillant,
          titre: surveillant.titre || titreParSurveillant.get(Number(surveillant.id)),
        })),
      });
      // La liste PDF doit refléter les séances planifiées dans un EDT,
      // pas les anciens examens saisis hors EDT.
      setExamens(examensAnnee.filter((examen) => examen.edt_id));
      return true;
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
      return false;
    } finally {
      setChargement(false);
    }
  }, [anneeId, t]);

  // changement d'année : on repart de zéro
  useEffect(() => {
    setSalleId(null);
    setPlan(null);
    setInfo(null);
    setChargement(true);
    charger();
  }, [charger]);

  const chargerPlan = useCallback(async () => {
    if (!salleId) {
      setPlan(null);
      return true;
    }
    try {
      const { data } = await api.get(`${BASE}/salles/${salleId}/plan`);
      setPlan(data);
      return true;
    } catch (e) {
      setPlan(null);
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
      return false;
    }
  }, [salleId, t]);

  useEffect(() => {
    chargerPlan();
  }, [chargerPlan]);

  // quand un plan s'ouvre, on descend jusqu'à lui (une seule fois par salle)
  useEffect(() => {
    if (!salleId) aDefile.current = null;
  }, [salleId]);
  useEffect(() => {
    if (plan && planRef.current && aDefile.current !== plan.salle.id) {
      aDefile.current = plan.salle.id;
      planRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [plan]);

  const { salles, sansSalle, surveillantsLibres } = donnees;
  const classesDisponibles = useMemo(() => {
    const parId = new Map();
    salles.forEach((salle) => salle.classes.forEach((classe) => {
      parId.set(String(classe.id), classe);
    }));
    return [...parId.entries()].sort(([, a], [, b]) => nomClasse(a).localeCompare(nomClasse(b), locale));
  }, [locale, salles]);
  const sallesFiltrees = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase('fr');
    return salles.filter((salle) => {
      const estOccupee = salle.classes.length > 0;
      const sansSurveillant = estOccupee && !salle.surveillants?.length;
      if (filtreSalles === 'occupees' && !estOccupee) return false;
      if (filtreSalles === 'vides' && estOccupee) return false;
      if (filtreSalles === 'sans-surveillant' && !sansSurveillant) return false;
      if (filtreClasse && !salle.classes.some((classe) => String(classe.id) === filtreClasse)) return false;
      if (!terme) return true;
      return [salle.nom, ...salle.classes.map(nomClasse), ...(salle.surveillants || []).map((sv) => sv.nom)]
        .join(' ')
        .toLocaleLowerCase('fr')
        .includes(terme);
    });
  }, [filtreClasse, filtreSalles, recherche, salles]);
  const surveillantsAnnee = useMemo(() => [
    ...salles.flatMap((salle) => (salle.surveillants || []).map((surveillant) => ({
      ...surveillant,
      salle_actuelle: salle.nom,
      salle_actuelle_id: salle.id,
    }))),
    ...(surveillantsLibres || []).map((surveillant) => ({ ...surveillant, salle_actuelle: null })),
  ], [salles, surveillantsLibres]);
  const survAffectes = salles.reduce((n, s) => n + (s.surveillants?.length || 0), 0);
  const sallesOccupees = salles.filter((salle) => salle.classes.length > 0).length;
  const sallesSansSurveillant = salles.filter(
    (salle) => salle.classes.length > 0 && !salle.surveillants?.length
  ).length;
  const classesPlacees = salles.reduce((total, salle) => total + salle.classes.length, 0);
  const tauxRemplissage = salles.length
    ? Math.round((classesPlacees / (salles.length * MAX_CLASSES)) * 100)
    : 0;

  function telechargerListeSurveillants() {
    try {
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const marge = 28;
      const largeur = pdf.internal.pageSize.getWidth();
      const hauteur = pdf.internal.pageSize.getHeight();
      const largeurTableau = largeur - marge * 2;
      const largeursColonnes = [30, 53, 30, 20, 34, largeurTableau - 167];
      const entetes = [t('Salle'), t('Classe'), t('Session'), t('Semestre'), t('Horaire'), t('Surveillant')];
      const nomAnnee = String(annee?.libelle || anneeId)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[<>:"/\\|?*]/g, '-');

      let positionY = 0;
      const limiteBas = hauteur - 17;
      const lignes = examens.flatMap((examen) =>
        (examen.surveillants || []).map((surveillant) => ({
          dateCle: String(examen.date_examen).slice(0, 10),
          salle: examen.salle,
          classe: nomClasse(examen),
          session: t(examen.type_session === 'rattrapage' ? 'Rattrapage' : 'Normale'),
          semestre: String(examen.semestre || '').match(/\d+/)?.[0]
            ? `S${String(examen.semestre).match(/\d+/)[0]}`
            : String(examen.semestre || '—'),
          horaire: `${examen.heure_debut} - ${examen.heure_fin}`.replace(/:/g, 'h'),
          surveillant: surveillant.nom,
        }))
      );
      const groupesParDate = lignes.reduce((groupes, ligne) => {
        const groupe = groupes.get(ligne.dateCle) || [];
        groupe.push(ligne);
        groupes.set(ligne.dateCle, groupe);
        return groupes;
      }, new Map());
      const groupes = [...groupesParDate.entries()].sort(([dateA], [dateB]) => dateA.localeCompare(dateB));
      const dateDuJour = new Date().toLocaleDateString('sv-SE');
      const prochainJour = groupes.find(([dateCle]) => dateCle >= dateDuJour)?.[0];

      const entetePage = () => {
        pdf.setTextColor(26, 40, 32);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(19);
        pdf.text(t('Liste des surveillants'), marge, 16);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(105, 120, 111);
        pdf.text(`${t('Année scolaire')} ${annee?.libelle || anneeId}`, marge, 24);
        pdf.setDrawColor(207, 222, 211);
        pdf.setLineWidth(0.5);
        pdf.line(marge, 30, largeur - marge, 30);
        pdf.setDrawColor(31, 138, 87);
        pdf.setLineWidth(1.2);
        pdf.line(marge, 30, marge + 28, 30);
        positionY = 40;
      };

      const enteteDate = (dateCle, nombre, suite = false) => {
        const libelleDate = new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(new Date(`${dateCle}T00:00:00`));
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(13);
        pdf.setTextColor(26, 40, 32);
        const dateTitre = libelleDate.charAt(0).toLocaleUpperCase(locale) + libelleDate.slice(1);
        pdf.text(dateTitre, marge, positionY + 7);
        if (!suite && dateCle === prochainJour) {
          const largeurTitre = pdf.getTextWidth(dateTitre);
          pdf.setFontSize(7.5);
          const libelleProchain = t('Prochain jour');
          const largeurProchain = pdf.getTextWidth(libelleProchain) + 8;
          pdf.setFillColor(20, 25, 22);
          pdf.roundedRect(marge + largeurTitre + 4, positionY, largeurProchain, 8, 4, 4, 'F');
          pdf.setTextColor(255, 255, 255);
          pdf.text(libelleProchain, marge + largeurTitre + 4 + largeurProchain / 2, positionY + 5.3, { align: 'center' });
        }
        const libelleNombre = suite
          ? t('Suite')
          : `${nombre} ${t(nombre > 1 ? 'surveillants' : 'surveillant')}`;
        pdf.setFontSize(8.5);
        const largeurBadge = pdf.getTextWidth(libelleNombre) + 8;
        pdf.setDrawColor(105, 105, 105);
        pdf.setLineWidth(0.3);
        pdf.roundedRect(largeur - marge - largeurBadge, positionY - 1, largeurBadge, 8, 4, 4, 'S');
        pdf.setTextColor(25, 35, 29);
        pdf.text(libelleNombre, largeur - marge - largeurBadge / 2, positionY + 4.5, { align: 'center' });
        positionY += 12;
        const debutTableau = positionY;
        pdf.setTextColor(30, 39, 33);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        let positionX = marge;
        entetes.forEach((titre, index) => {
          pdf.text(titre, positionX + 3, positionY + 6);
          positionX += largeursColonnes[index];
        });
        pdf.setDrawColor(65, 65, 65);
        pdf.setLineWidth(0.3);
        pdf.line(marge, positionY + 10, largeur - marge, positionY + 10);
        positionY += 11;
        pdf.setTextColor(35, 52, 43);
        pdf.setFont('helvetica', 'normal');
        return debutTableau;
      };

      entetePage();
      if (!groupes.length) {
        pdf.setFillColor(245, 247, 246);
        pdf.roundedRect(marge, positionY, largeurTableau, 25, 3, 3, 'F');
        pdf.setTextColor(107, 122, 116);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(11);
        pdf.text(t('Aucun surveillant affecté aux examens.'), largeur / 2, positionY + 15, { align: 'center' });
      }

      groupes.forEach(([dateCle, lignesDuJour]) => {
        if (positionY + 36 > limiteBas) {
          pdf.addPage();
          entetePage();
        }
        let debutTableau = enteteDate(dateCle, lignesDuJour.length);
        lignesDuJour.forEach((ligne, index) => {
          const cellules = [ligne.salle, ligne.classe, ligne.session, ligne.semestre, ligne.horaire]
            .map((valeur, colonne) => pdf.splitTextToSize(String(valeur || '—'), largeursColonnes[colonne] - 6));
          const nomSurveillant = String(ligne.surveillant || '—');
          const lignesNom = pdf.splitTextToSize(nomSurveillant, largeursColonnes[5] - 17);
          const hauteurLigne = Math.max(15, Math.max(...cellules.map((cellule) => cellule.length), lignesNom.length) * 5 + 7);
          if (positionY + hauteurLigne > limiteBas) {
            pdf.setDrawColor(75, 75, 75);
            pdf.setLineWidth(0.35);
            pdf.roundedRect(marge, debutTableau, largeurTableau, positionY - debutTableau, 3, 3, 'S');
            pdf.addPage();
            entetePage();
            debutTableau = enteteDate(dateCle, lignesDuJour.length, true);
          }
          if (index % 2 === 1) {
            pdf.setFillColor(247, 249, 247);
            pdf.rect(marge, positionY, largeurTableau, hauteurLigne, 'F');
          }
          let positionX = marge;
          cellules.forEach((cellule, colonne) => {
            pdf.setFont('helvetica', colonne === 0 || colonne === 4 ? 'bold' : 'normal');
            pdf.setFontSize(9.5);
            pdf.setTextColor(...(colonne === 1 ? [91, 101, 95] : [22, 30, 25]));
            const debutTexte = positionY + (hauteurLigne - (cellule.length - 1) * 5) / 2 + 1.5;
            pdf.text(cellule, positionX + 3, debutTexte, { lineHeightFactor: 1.15 });
            positionX += largeursColonnes[colonne];
          });
          const centreY = positionY + hauteurLigne / 2;
          const initiale = nomSurveillant.trim().charAt(0).toLocaleUpperCase(locale) || '—';
          pdf.setDrawColor(90, 90, 90);
          pdf.setLineWidth(0.3);
          pdf.circle(positionX + 7, centreY, 3.7, 'S');
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.5);
          pdf.setTextColor(20, 26, 22);
          pdf.text(initiale, positionX + 7, centreY + 1.3, { align: 'center' });
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9.5);
          const debutNom = centreY + 1.5 - (lignesNom.length - 1) * 2.5;
          pdf.text(lignesNom, positionX + 14, debutNom, { lineHeightFactor: 1.15 });
          pdf.setDrawColor(200, 200, 200);
          pdf.setLineWidth(0.25);
          pdf.line(marge, positionY + hauteurLigne, largeur - marge, positionY + hauteurLigne);
          positionY += hauteurLigne;
        });
        pdf.setDrawColor(75, 75, 75);
        pdf.setLineWidth(0.35);
        pdf.roundedRect(marge, debutTableau, largeurTableau, positionY - debutTableau, 3, 3, 'S');
        positionY += 7;
      });

      for (let page = 1; page <= pdf.getNumberOfPages(); page += 1) {
        pdf.setPage(page);
        pdf.setDrawColor(225, 233, 228);
        pdf.line(marge, hauteur - 11, largeur - marge, hauteur - 11);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(107, 122, 116);
        pdf.text(`${groupes.length} ${t('date(s)')} - ${lignes.length} ${t('surveillant(s)')}`, marge, hauteur - 6);
        pdf.text(`${page} / ${pdf.getNumberOfPages()}`, largeur - marge, hauteur - 6, { align: 'right' });
      }

      pdf.save(`surveillants-${nomAnnee}.pdf`);
    } catch (e) {
      console.error(e);
      setInfo({ type: 'err', texte: t('Impossible de télécharger la liste.') });
    }
  }
  function repartir() {
    if (tout) {
      setConfirmationRepartitionOuverte(true);
      return;
    }
    executerRepartition();
  }

  async function executerRepartition() {
    setOccupe(true);
    setInfo(null);
    try {
      const { data } = await api.post(`${BASE}/hasard`, { tout, annee_id: anneeId });
      await charger();
      await chargerPlan();
      const details = [
        ...data.sansSalle.map((c) => `${c.nom} (${c.effectif} étudiants) : ${c.raison}.`),
        ...data.nonPlaces.map((n) => `${n.salle} · ${n.classe} : ${n.manque} étudiant(s) sans table.`),
      ];
      setInfo({
        type: details.length ? 'err' : 'ok',
        texte:
          `${data.placees.length} classe(s) placée(s) dans les salles.` +
          (details.length ? '' : ' Les plans des tables sont prêts.'),
        details,
      });
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
    } finally {
      setOccupe(false);
    }
  }

  function ouvrirEditionSurveillants(salle) {
    const selection = salle.surveillants || [];
    setMenuResponsablesOuvert(false);
    setEditionSalleId(salle.id);
    setSurveillantsSelection(selection.map((surveillant) => surveillant.id));
    setResponsableSelection(String(selection.find((surveillant) => surveillant.responsable_decharge)?.id || ''));
  }

  async function enregistrerSurveillants(event) {
    event.preventDefault();
    if (!editionSalleId) return;
    if (surveillantsSelection.length && !responsableSelection) {
      setInfo({ type: 'err', texte: t('Choisir un responsable.') });
      responsableBoutonRef.current?.focus();
      return;
    }
    setOccupe(true);
    setInfo(null);
    try {
      const { data } = await api.put(`${BASE}/salles/${editionSalleId}/surveillants`, {
        annee_id: anneeId,
        surveillant_ids: surveillantsSelection,
        responsable_id: responsableSelection ? Number(responsableSelection) : null,
      });
      setEditionSalleId(null);
      const donneesActualisees = await charger();
      const planActualise = await chargerPlan();
      if (!donneesActualisees || !planActualise) return;
      setInfo({
        type: 'ok',
        texte: data.salles_sources?.length
          ? `Affectation enregistrée. Les surveillants ont été déplacés depuis : ${data.salles_sources.map((salle) => salle.nom).join(', ')}.`
          : 'Surveillants de la salle enregistrés.',
      });
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
    } finally {
      setOccupe(false);
    }
  }

  async function recalculer() {
    const idSalle = plan?.salle?.id;
    if (!Number.isInteger(Number(idSalle)) || Number(idSalle) < 1) {
      setInfo({ type: 'err', texte: 'Sélectionnez une salle avant de recalculer le plan.' });
      return;
    }
    setOccupe(true);
    setInfo(null);
    try {
      const { data } = await api.post(`${BASE}/salles/${idSalle}/plan/recalculer`);
      setPlan(data);
      await charger();
      const details = data.nonPlaces.map((n) => `${n.classe} : ${n.manque} étudiant(s) sans table.`);
      setInfo({
        type: details.length ? 'err' : 'ok',
        texte: 'Plan recalculé.',
        details,
      });
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
    } finally {
      setOccupe(false);
    }
  }

  async function changerColonnes(valeur) {
    const n = Number(valeur);
    const idSalle = plan?.salle?.id;
    if (!idSalle || !Number.isInteger(n) || n < 1 || n > 30) return;
    try {
      await api.put(`${BASE}/salles/${idSalle}/colonnes`, { colonnes: n });
      await chargerPlan();
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
    }
  }

  function coordonneesPorte(clientX, clientY) {
    const rect = salleRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    const ecarts = [
      { cote: 'gauche', distance: x },
      { cote: 'droite', distance: 100 - x },
      { cote: 'haut', distance: y },
      { cote: 'bas', distance: 100 - y },
    ];
    const cote = ecarts.reduce((proche, bord) => bord.distance < proche.distance ? bord : proche).cote;
    return {
      x: cote === 'gauche' ? 0 : cote === 'droite' ? 100 : Math.round(Math.max(5, Math.min(95, x)) * 100) / 100,
      y: cote === 'haut' ? 0 : cote === 'bas' ? 100 : Math.round(Math.max(5, Math.min(95, y)) * 100) / 100,
    };
  }

  function deplacerPorte(event) {
    const pointeur = coordonneesPorte(event.clientX, event.clientY);
    if (!pointeur) return null;
    const coordonnees = pointeur;
    setPlan((actuel) => (
      actuel
        ? { ...actuel, salle: { ...actuel.salle, porte_x: coordonnees.x, porte_y: coordonnees.y } }
        : actuel
    ));
    return coordonnees;
  }

  async function enregistrerPorte(position) {
    if (!position) return;
    try {
      await api.put(`${BASE}/salles/${salleId}/porte`, position);
    } catch (e) {
      setInfo({ type: 'err', texte: t(texteErreur(e)) });
      await chargerPlan();
    }
  }

  function commencerDeplacementPorte(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function poursuivreDeplacementPorte(event) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      const position = deplacerPorte(event);
      if (position) actualiserPairePorte(position, event.clientX, event.clientY);
    }
  }

  function terminerDeplacementPorte(event) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const position = deplacerPorte(event) || positionPorte(plan.salle);
    actualiserPairePorte(position, event.clientX, event.clientY);
    enregistrerPorte(position);
  }

  function deplacerPorteClavier(event) {
    const pas = event.shiftKey ? 5 : 1;
    const positionActuelle = positionPorte(plan.salle);
    const cote = cotePorte(positionActuelle);
    const pasSuivant = {
      gauche: { ArrowUp: { y: -pas }, ArrowDown: { y: pas } },
      droite: { ArrowUp: { y: -pas }, ArrowDown: { y: pas } },
      haut: { ArrowLeft: { x: -pas }, ArrowRight: { x: pas } },
      bas: { ArrowLeft: { x: -pas }, ArrowRight: { x: pas } },
    }[cote][event.key];
    if (!pasSuivant) return;
    event.preventDefault();
    const position = { ...positionActuelle, ...pasSuivant };
    if (position.x !== 0 && position.x !== 100) position.x = Math.max(5, Math.min(95, position.x));
    if (position.y !== 0 && position.y !== 100) position.y = Math.max(5, Math.min(95, position.y));
    setPlan((actuel) => ({
      ...actuel,
      salle: { ...actuel.salle, porte_x: position.x, porte_y: position.y },
    }));
    const rect = salleRef.current?.getBoundingClientRect();
    if (rect) {
      actualiserPairePorte(
        position,
        rect.left + (position.x / 100) * rect.width,
        rect.top + (position.y / 100) * rect.height
      );
    }
    enregistrerPorte(position);
  };

  function positionPorte(planSalle) {
    if (planSalle.porte_x !== null && planSalle.porte_x !== undefined &&
        planSalle.porte_y !== null && planSalle.porte_y !== undefined) {
      return { x: Number(planSalle.porte_x), y: Number(planSalle.porte_y) };
    }
    return {
      x: planSalle.porte === 'droite' ? 100 : 0,
      y: 75,
    };
  }

  function telechargerPdf() {
    if (!plan) return;
    setExportEnCours(true);
    try {
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const largeur = pdf.internal.pageSize.getWidth();
      const hauteur = pdf.internal.pageSize.getHeight();
      const marge = 9;
      const largeurUtile = largeur - marge * 2;
      const espace = 1.5;
      const couleurs = [
        [245, 245, 245],
        [235, 235, 235],
        [250, 250, 250],
        [240, 240, 240],
      ];
      const classeParIdPdf = new Map(plan.classes.map((classe) => [classe.id, classe]));
      const positionPortePdf = positionPorte(plan.salle);

      function dessinerPorte(left, top, width, height, cote) {
        const x = left;
        const y = top;
        const verticale = height >= width;
        const centreX = x + width / 2;
        const centreY = y + height / 2;
        const rayon = (verticale ? height : width) * 0.42;
        const interieur = cote === 'gauche' || cote === 'haut' ? 1 : -1;
        const charniereX = verticale ? centreX + interieur * width * 0.35 : centreX;
        const charniereY = verticale ? centreY : centreY + interieur * height * 0.35;

        pdf.setDrawColor(30, 30, 30);
        pdf.setLineWidth(0.35);
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(x, y, width, height, 0.6, 0.6, 'FD');
        pdf.setLineWidth(0.3);
        pdf.line(
          charniereX,
          charniereY,
          charniereX + (verticale ? interieur * rayon : 0),
          charniereY + (verticale ? 0 : interieur * rayon)
        );

        const angleDebut = verticale
          ? (cote === 'gauche' ? -90 : 90)
          : (cote === 'haut' ? 180 : 0);
        const angleSens = verticale ? 1 : -1;
        let precedent = null;
        for (let i = 0; i <= 12; i++) {
          const angle = ((angleDebut + angleSens * 90 * (i / 12)) * Math.PI) / 180;
          const point = {
            x: charniereX + rayon * Math.cos(angle),
            y: charniereY + rayon * Math.sin(angle),
          };
          if (precedent) pdf.line(precedent.x, precedent.y, point.x, point.y);
          precedent = point;
        }
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5.5);
        pdf.setTextColor(0, 0, 0);
        if (cote === 'gauche') {
          pdf.text(t('Porte'), x - 2, charniereY + 1.8, { align: 'right' });
        } else if (cote === 'droite') {
          pdf.text(t('Porte'), x + width + 2, charniereY + 1.8);
        } else if (cote === 'haut') {
          pdf.text(t('Porte'), centreX, y - 2, { align: 'center' });
        } else {
          pdf.text(t('Porte'), centreX, y + height + 4, { align: 'center' });
        }
      }

      const hauteurEntete = 20;
      const yEntete = 8;
      const largeurStat = 18;
      const espaceStat = 2;
      const xStats = marge + largeurUtile - largeurStat * 2 - espaceStat - 2;
      pdf.setDrawColor(55, 55, 55);
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(marge, yEntete, largeurUtile, hauteurEntete, 2, 2, 'FD');
      pdf.setFillColor(35, 35, 35);
      pdf.roundedRect(marge, yEntete, 2, hauteurEntete, 1, 1, 'F');
      pdf.setTextColor(0, 0, 0);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(15);
      pdf.text(`Plan de ${plan.salle.nom}`, marge + 5, yEntete + 8);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`Porte ${cotePorte(positionPortePdf)} · Tableau en haut`, marge + 5, yEntete + 14);
      [
        { x: xStats, titre: 'TABLES', valeur: String(plan.salle.capacite) },
        { x: xStats + largeurStat + espaceStat, titre: 'ÉTUDIANTS', valeur: String(plan.places.length) },
      ].forEach(({ x, titre, valeur }) => {
        pdf.setDrawColor(100, 100, 100);
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(x, yEntete + 3, largeurStat, 14, 1.5, 1.5, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(5);
        pdf.setTextColor(0, 0, 0);
        pdf.text(titre, x + largeurStat / 2, yEntete + 7, { align: 'center' });
        pdf.setFontSize(9);
        pdf.setTextColor(0, 0, 0);
        pdf.text(valeur, x + largeurStat / 2, yEntete + 14, { align: 'center' });
      });

      const effectifsParClasse = new Map();
      plan.places.forEach((place) => {
        effectifsParClasse.set(place.classe_id, (effectifsParClasse.get(place.classe_id) || 0) + 1);
      });
      const debutLegende = yEntete + hauteurEntete + 4;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(0, 0, 0);
      pdf.text('CLASSES', marge, debutLegende + 3);

      let xLegende = marge + 17;
      let yLegende = debutLegende;
      const finLegende = marge + largeurUtile;
      plan.classes.forEach((classe, index) => {
        const libelle = `${nomClasse(classe)} (${effectifsParClasse.get(classe.id) || 0})`;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6);
        const largeurEtiquette = Math.min(pdf.getTextWidth(libelle) + 8, largeurUtile - 20);
        if (xLegende + largeurEtiquette > finLegende) {
          xLegende = marge + 17;
          yLegende += 6;
        }
        pdf.setDrawColor(130, 130, 130);
        pdf.setFillColor(...couleurs[index % couleurs.length]);
        pdf.roundedRect(xLegende, yLegende, largeurEtiquette, 4.5, 0.6, 0.6, 'FD');
        pdf.setTextColor(0, 0, 0);
        pdf.text(libelle, xLegende + 4, yLegende + 3);
        xLegende += largeurEtiquette + 2;
      });

      const yTableau = yLegende + 7;
      const largeurTableau = Math.min(48, largeurUtile * 0.3);
      const xTableau = marge + (largeurUtile - largeurTableau) / 2;
      pdf.setDrawColor(55, 55, 55);
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(xTableau, yTableau, largeurTableau, 5, 0.8, 0.8, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(0, 0, 0);
      pdf.text('TABLEAU', marge + largeurUtile / 2, yTableau + 3.3, { align: 'center' });

      const debutGrille = yTableau + 8;
      const hauteurGrille = hauteur - debutGrille - 7;
      const nombreTables = Math.max(1, tablesPlan.length);
      const colonnes = Math.max(
        1,
        Math.min(nombreTables, Number(plan.salle.colonnes) || Math.round(Math.sqrt((nombreTables * largeurUtile) / hauteurGrille)))
      );
      const lignes = Math.ceil(nombreTables / colonnes);
      const pairePortePdf = paireTablesPorte(tablesPlan.length, colonnes, positionPortePdf);
      const passageHorizontal = pairePortePdf?.direction === 'horizontale';
      const largeurPassage = passageHorizontal ? Math.min(7, largeurUtile / colonnes * 0.3) : 0;
      const largeurCarteBase = (largeurUtile - espace * (colonnes - 1) - largeurPassage) / colonnes;
      const hauteurCarte = (hauteurGrille - espace * (lignes - 1)) / lignes;
      const hauteurTitre = Math.min(4, hauteurCarte * 0.24);

      const porteX = marge + (positionPortePdf.x / 100) * largeurUtile;
      const porteY = debutGrille + (positionPortePdf.y / 100) * hauteurGrille;
      const porteHorizontale = positionPortePdf.y === 0 || positionPortePdf.y === 100;
      const largeurPorte = porteHorizontale ? 14 : 6;
      const hauteurPorte = porteHorizontale ? 6 : 12;

      tablesPlan.forEach((table, index) => {
        const colonneTable = index % colonnes;
        const rangeeTable = Math.floor(index / colonnes);
        const decalagePassage = passageHorizontal &&
          rangeeTable === Math.floor(pairePortePdf.avant / colonnes) &&
          index > pairePortePdf.avant
          ? largeurPassage
          : 0;
        const largeurCarte = largeurCarteBase;
        const margeCarte = Math.min(1.2, largeurCarte * 0.06, hauteurCarte * 0.06);
        const x = marge + colonneTable * (largeurCarteBase + espace) + decalagePassage;
        const y = debutGrille + rangeeTable * (hauteurCarte + espace);
        pdf.setDrawColor(70, 70, 70);
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(x, y, largeurCarte, hauteurCarte, 0.8, 0.8, 'FD');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(Math.max(4, Math.min(7, hauteurTitre * 1.7)));
        pdf.setTextColor(0, 0, 0);
        pdf.text(`T${table.numero}`, x + margeCarte, y + Math.min(hauteurTitre - 0.2, hauteurTitre * 0.75));
        pdf.setDrawColor(120, 120, 120);
        pdf.line(x + margeCarte, y + hauteurTitre, x + largeurCarte - margeCarte, y + hauteurTitre);

        if (!table.places.length) {
          pdf.setFont('helvetica', 'italic');
          pdf.setFontSize(Math.max(3.5, Math.min(6, hauteurCarte * 0.2)));
          pdf.setTextColor(80, 80, 80);
          pdf.text('Libre', x + margeCarte, y + hauteurTitre + Math.max(2, hauteurCarte * 0.2));
          return;
        }

        const colonnesPlaces = largeurCarte >= 17 ? 2 : 1;
        const largeurPlace = (largeurCarte - margeCarte * 2 - (colonnesPlaces - 1) * 0.6) / colonnesPlaces;
        const placesParClasse = new Map();
        table.places.forEach((place) => {
          if (!placesParClasse.has(place.classe_id)) placesParClasse.set(place.classe_id, []);
          placesParClasse.get(place.classe_id).push(place);
        });
        const lignesPlaces = [...placesParClasse.values()].reduce(
          (total, places) => total + Math.ceil(places.length / colonnesPlaces),
          0
        );
        const hauteurPlace = Math.max(1.5, (hauteurCarte - hauteurTitre - margeCarte * 2) / lignesPlaces);
        const hauteurEtiquette = Math.max(2, Math.min(4, hauteurPlace * 0.9));
        const taillePolice = Math.max(5, Math.min(9, hauteurEtiquette * 1.9));

        let lignePlace = 0;
        placesParClasse.forEach((places) => {
          places.forEach((place, indexPlace) => {
            const colonnePlace = indexPlace % colonnesPlaces;
            const etiquetteX = x + margeCarte + colonnePlace * (largeurPlace + 0.6);
            const etiquetteY = y + hauteurTitre + margeCarte + lignePlace * hauteurPlace;
            pdf.setFont('helvetica', 'bold');
            pdf.setTextColor(0, 0, 0);
            const matricule = formaterMatricule(place.matricule, classeParIdPdf.get(place.classe_id)?.parcours);
            let taillePoliceEtiquette = taillePolice;
            pdf.setFontSize(taillePoliceEtiquette);
            while (pdf.getTextWidth(matricule) > largeurPlace - 2 && taillePoliceEtiquette > 1.5) {
              taillePoliceEtiquette = Math.max(1.5, taillePoliceEtiquette - 0.5);
              pdf.setFontSize(taillePoliceEtiquette);
            }
            const largeurNumero = Math.min(largeurPlace, pdf.getTextWidth(matricule) + 2);
            pdf.setDrawColor(110, 110, 110);
            pdf.setFillColor(255, 255, 255);
            pdf.roundedRect(etiquetteX, etiquetteY, largeurNumero, hauteurEtiquette, 0.35, 0.35, 'FD');
            const baseline = etiquetteY + hauteurEtiquette / 2 + (taillePoliceEtiquette * 0.3528 * 0.3);
            pdf.text(matricule, etiquetteX + 1, Math.min(etiquetteY + hauteurEtiquette - 0.15, baseline));
            if (colonnePlace === colonnesPlaces - 1 || indexPlace === places.length - 1) lignePlace += 1;
          });
        });
      });

      if (passageHorizontal) {
        const rangeePorte = Math.floor(pairePortePdf.avant / colonnes);
        const colonnePorte = pairePortePdf.avant % colonnes;
        const xPassage = marge + colonnePorte * (largeurCarteBase + espace) +
          largeurCarteBase + espace;
        const yPassage = debutGrille + rangeePorte * (hauteurCarte + espace) + hauteurCarte * 0.25;
        pdf.setDrawColor(100, 100, 100);
        pdf.setFillColor(245, 245, 245);
        pdf.roundedRect(xPassage, yPassage, largeurPassage, hauteurCarte * 0.5, 0.6, 0.6, 'FD');
      }

      if (pairePortePdf?.direction === 'verticale') {
        const yPassage = debutGrille + (pairePortePdf.rangee + 1) * hauteurCarte +
          pairePortePdf.rangee * espace;
        const debutColonnePassage = Math.max(0, Math.min(pairePortePdf.colonne, colonnes - 1));
        const largeurPassage = largeurCarteBase;
        const xPassage = marge + debutColonnePassage * (largeurCarteBase + espace);
        pdf.setDrawColor(100, 100, 100);
        pdf.setFillColor(245, 245, 245);
        pdf.roundedRect(xPassage, yPassage, largeurPassage, espace, 0.5, 0.5, 'FD');
      }

      pdf.setDrawColor(55, 55, 55);
      pdf.rect(marge, debutGrille, largeurUtile, hauteurGrille, 'S');
      dessinerPorte(
        porteX - largeurPorte / 2,
        porteY - hauteurPorte / 2,
        largeurPorte,
        hauteurPorte,
        cotePorte(positionPortePdf)
      );

      const nomFichier = `plan-${plan.salle.nom}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '');
      pdf.save(`${nomFichier || 'salle'}.pdf`);
    } catch (e) {
      setInfo({ type: 'err', texte: `${t('Impossible de générer le PDF :')} ${e.message}` });
    } finally {
      setExportEnCours(false);
    }
  }

  // ---------- le plan : les étudiants de chaque table ----------
  const classeParId = useMemo(() => new Map((plan?.classes || []).map((c) => [c.id, c])), [plan]);

  const tablesPlan = useMemo(() => {
    if (!plan) return [];
    const ordre = new Map(plan.classes.map((c, i) => [c.id, i]));
    const parTable = new Map();
    plan.places.forEach((p) => {
      if (!parTable.has(p.numero)) parTable.set(p.numero, []);
      parTable.get(p.numero).push(p);
    });
    return Array.from({ length: plan.salle.capacite }, (_, i) => ({
      numero: i + 1,
      places: (parTable.get(i + 1) || [])
        .slice()
        .sort((a, b) => ordre.get(a.classe_id) - ordre.get(b.classe_id) || a.rang - b.rang),
    }));
  }, [plan]);
  const positionPortePlan = useMemo(
    () => plan ? positionPorte(plan.salle) : { x: 12, y: 75 },
    [plan]
  );
  const colonnesAffichees = plan
    ? largeurEcran <= 520
      ? 2
      : largeurEcran <= 760
        ? 3
        : largeurEcran <= 1024
          ? Math.min(plan.salle.colonnes, 5)
          : plan.salle.colonnes
    : 1;
  const pairePortePlan = paireTablesPorte(tablesPlan.length, colonnesAffichees, positionPortePlan);
  const paireAffichee = pairePorteMesuree || pairePortePlan;
  const rangeesTablesPlan = Array.from(
    { length: Math.ceil(tablesPlan.length / colonnesAffichees) },
    (_, index) => tablesPlan.slice(index * colonnesAffichees, (index + 1) * colonnesAffichees)
  );

  useEffect(() => {
    if (!plan) return undefined;
    const frame = requestAnimationFrame(() => {
      const rect = salleRef.current?.getBoundingClientRect();
      if (!rect) return;
      const position = positionPortePlan;
      const paire = paireTablesPresDeLaPorte(
        salleRef.current,
        tablesPlan,
        colonnesAffichees,
        position,
        {
          x: rect.left + (position.x / 100) * rect.width,
          y: rect.top + (position.y / 100) * rect.height,
        }
      );
      setPairePorteMesuree((actuelle) =>
        actuelle?.avant === paire?.avant && actuelle?.apres === paire?.apres ? actuelle : paire
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [
    plan,
    positionPortePlan,
    colonnesAffichees,
    tablesPlan,
  ]);

  if (!anneeId) {
    return (
      <div className="pr">
        <div className="pr-msg err">
          {t('Aucune année sélectionnée')}
        </div>
      </div>
    );
  }

  return (
    <div className="pr ps">
      <header className="ps-entete">
        <div className="ps-actions">
          <label className="ps-case">
            <input type="checkbox" checked={tout} onChange={(e) => setTout(e.target.checked)} />
            <span className="ps-interrupteur" aria-hidden="true" />
            {t('Replacer les classes déjà placées')}
          </label>
          <button
            className="pr-btn ps-action-secondaire"
            onClick={telechargerListeSurveillants}
            disabled={occupe || survAffectes === 0}
            title={t('Télécharger la liste des surveillants en PDF')}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="m7 10 5 5 5-5M12 15V3" />
            </svg>
            {t('Liste des surveillants (PDF)')}
          </button>
          <button className="pr-btn ps-action-principale" onClick={repartir} disabled={occupe || !salles.length}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
            {t(occupe ? 'Répartition…' : 'Répartir les classes')}
          </button>
        </div>
      </header>

      <section className="ps-indicateurs" aria-label={t('Résumé des affectations')}>
        <article className="ps-indicateur">
          <span className="ps-indicateur-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v15M2 20h20M9 20v-5h6v5M8 7h.01M12 7h.01M16 7h.01M8 11h.01M12 11h.01M16 11h.01" /></svg>
          </span>
          <div><strong>{sallesOccupees}<small> / {salles.length}</small></strong><span>{t('Salles occupées')}</span></div>
        </article>
        <article className="ps-indicateur">
          <span className="ps-indicateur-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7M8 11h7" /></svg>
          </span>
          <div><strong>{classesPlacees}<small> {t('classes placées')}</small></strong><span>{salles.length - sallesOccupees} {t('salles encore libres')}</span></div>
        </article>
        <article className="ps-indicateur">
          <span className="ps-indicateur-icone ps-indicateur-icone-taux" aria-hidden="true">{tauxRemplissage}%</span>
          <div><strong>{tauxRemplissage}%</strong><span>{t('Remplissage global')}</span></div>
        </article>
        <article className={`ps-indicateur ${sallesSansSurveillant ? 'alerte' : ''}`}>
          <span className="ps-indicateur-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.8 20h18.4L12 3ZM12 9v5M12 17h.01" /></svg>
          </span>
          <div><strong>{sallesSansSurveillant}</strong><span>{t('Salles sans surveillant')}</span></div>
        </article>
      </section>

      {/* ---------- recherche des salles ---------- */}
      <div className="pr-barre ps-barre-recherche">
        <label className="pr-recherche-conteneur ps-recherche" aria-label={t('Rechercher une salle, une classe ou un surveillant…')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            className="pr-recherche"
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder={t('Rechercher une salle, une classe ou un surveillant…')}
          />
        </label>
        <div className="ps-filtre-classe-ancre" ref={filtresClasseRef}>
          <button
            type="button"
            className={`ps-filtre-classe-bouton ${filtreClasse ? 'actif' : ''}`}
            aria-expanded={filtresClasseOuverts}
            aria-haspopup="dialog"
            onClick={() => setFiltresClasseOuverts((ouvert) => !ouvert)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h9M17 7h3M4 17h3m4 0h9" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="17" r="2" />
            </svg>
            {t('Filtrer par classe')}
            {filtreClasse && <span className="ps-filtre-classe-point" aria-label={t('Filtre actif')} />}
          </button>
          {filtresClasseOuverts && (
            <div className="ps-filtre-classe-menu" role="dialog" aria-label={t('Filtrer par classe')}>
              <label htmlFor="ps-filtre-classe-select">{t('Classe')}</label>
              <select
                id="ps-filtre-classe-select"
                value={filtreClasse}
                onChange={(event) => setFiltreClasse(event.target.value)}
                autoFocus
              >
                <option value="">{t('Toutes les classes')}</option>
                {classesDisponibles.map(([id, classe]) => (
                  <option key={id} value={id}>{nomClasse(classe)}</option>
                ))}
              </select>
              {filtreClasse && (
                <button
                  type="button"
                  className="ps-filtre-classe-effacer"
                  onClick={() => {
                    setFiltreClasse('');
                    setFiltresClasseOuverts(false);
                  }}
                >
                  {t('Effacer le filtre')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="ps-filtres" role="group" aria-label={t('Filtrer les salles')}>
        {[
          ['toutes', t('Toutes'), salles.length],
          ['occupees', t('Occupées'), sallesOccupees],
          ['vides', t('Vides'), salles.length - sallesOccupees],
          ['sans-surveillant', t('Sans surveillant'), sallesSansSurveillant],
        ].map(([filtre, libelle, total]) => (
          <button
            key={filtre}
            type="button"
            className="ps-filtre"
            aria-pressed={filtreSalles === filtre}
            onClick={() => setFiltreSalles(filtre)}
          >
            {libelle}<span>{total}</span>
          </button>
        ))}
      </div>

      {info && (
        <Notification
          key={`${info.type}-${info.texte}`}
          type={info.type}
          message={t(info.texte)}
          details={info.details?.map((detail) => t(detail))}
          onClose={() => setInfo(null)}
        />
      )}

      {/* ---------- tableau des salles ---------- */}
      <div className="pr-tableau">
        <table>
          <thead>
            <tr>
              <th>{t('Salle')}</th>
              <th>{t('Tables')}</th>
              <th>{t('Classes')}</th>
              <th>{t('Remplissage')}</th>
              <th>{t('Surveillants')}</th>
              <th aria-label={t('Actions')}></th>
            </tr>
          </thead>
          <tbody>
            {sallesFiltrees.map((s) => (
              <tr
                key={s.id}
                className={[
                  s.id === salleId ? 'ps-ligne-active' : '',
                  s.classes.length && !s.surveillants?.length ? 'ps-ligne-sans-surveillant' : '',
                ].filter(Boolean).join(' ')}
              >
                <td data-label={t('Salle')}>
                  <b>{s.nom}</b>
                </td>
                <td data-label={t('Tables')}>{s.capacite}</td>
                <td data-label={t('Classes')}>
                  {s.classes.length ? (
                    <div className="pr-badges">
                      {s.classes.map((c) => (
                        <EtiquetteClasse key={c.id} c={c} />
                      ))}
                    </div>
                  ) : (
                    <span className="pr-gris">{t('Aucune classe')}</span>
                  )}
                </td>
                <td data-label={t('Remplissage')}>
                  <div className="ps-remplissage">
                    <div className="ps-jauge">
                      <span style={{ width: `${(s.classes.length / MAX_CLASSES) * 100}%` }} />
                    </div>
                    <small>
                      {s.classes.length} / {MAX_CLASSES} {t('classes')}
                    </small>
                  </div>
                </td>
                <td data-label={t('Surveillants')}>
                  {s.surveillants?.length ? (
                    <div className="pr-badges">
                      {s.surveillants.map((sv) => (
                        <span key={sv.id} className={`pr-badge info ${sv.responsable_decharge ? 'ps-responsable' : ''}`}>
                          {sv.responsable_decharge
                            ? [sv.titre, sv.nom].filter(Boolean).join(' ')
                            : sv.nom}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="pr-gris">{s.classes.length ? t('Aucun') : '—'}</span>
                  )}
                </td>
                <td className="pr-actions-ligne">
                  <button
                    type="button"
                    className="ps-gerer-surveillants"
                    onClick={() => ouvrirEditionSurveillants(s)}
                    disabled={occupe}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="10" cy="7" r="4" />
                      <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    {t('Surveillants')}
                  </button>
                  <button
                    type="button"
                    className="pr-ico pr-voir"
                    disabled={!s.classes.length}
                    aria-label={s.id === salleId ? `${t('Fermer le plan de')} ${s.nom}` : `${t('Voir le plan de')} ${s.nom}`}
                    aria-expanded={s.id === salleId}
                    title={s.id === salleId ? t('Fermer le plan') : t('Voir le plan')}
                    onClick={() => setSalleId(s.id === salleId ? null : s.id)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {s.id === salleId ? (
                        <>
                          <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
                          <path d="M9.9 5.2A11 11 0 0121 12a11.8 11.8 0 01-3.2 4.2M6.2 6.2A12 12 0 003 12s3.3 7 9 7a8.6 8.6 0 003-.5" />
                        </>
                      ) : (
                        <>
                          <path d="M2 12s3.3-7 10-7 10 7 10 7-3.3 7-10 7-10-7-10-7z" />
                          <circle cx="12" cy="12" r="3" />
                        </>
                      )}
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {editionSalleId && (
          <div className="ps-surveillants-overlay" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditionSalleId(null);
          }}>
            <form className="ps-surveillants-dialog" role="dialog" aria-modal="true" aria-labelledby="ps-surveillants-titre" onSubmit={enregistrerSurveillants}>
              <h3 id="ps-surveillants-titre">{t('Choisir les surveillants')} · {salles.find((s) => s.id === editionSalleId)?.nom}</h3>
              <div className="ps-surveillants-choix">
                {[...surveillantsAnnee]
                  .sort((a, b) => a.nom.localeCompare(b.nom, locale))
                  .map((surveillant) => (
                    <label key={surveillant.id}>
                      <input
                        type="checkbox"
                        checked={surveillantsSelection.includes(surveillant.id)}
                        onChange={(event) => {
                          setSurveillantsSelection((selection) => (
                            event.target.checked
                              ? [...selection, surveillant.id]
                              : selection.filter((id) => id !== surveillant.id)
                          ));
                          if (!event.target.checked && responsableSelection === String(surveillant.id)) {
                            setResponsableSelection('');
                          }
                        }}
                      />
                      <span className="ps-surveillant-nom">
                        {[surveillant.titre, surveillant.nom].filter(Boolean).join(' ')}
                      </span>
                      {surveillant.salle_actuelle && (
                        <small>
                          {surveillant.salle_actuelle_id === editionSalleId
                            ? t('Déjà dans cette salle')
                            : `${t('Actuellement dans')} ${surveillant.salle_actuelle}`}
                        </small>
                      )}
                    </label>
                  ))}
              </div>
              {surveillantsSelection.length > 0 && (
                <div className="ps-responsable-choix" ref={responsableMenuRef}>
                  <span>{t('Responsable de décharge')}</span>
                  <button
                    type="button"
                    ref={responsableBoutonRef}
                    className={`ps-responsable-bouton ${menuResponsablesOuvert ? 'ouvert' : ''}`}
                    aria-haspopup="listbox"
                    aria-expanded={menuResponsablesOuvert}
                    aria-required="true"
                    onClick={() => setMenuResponsablesOuvert((ouvert) => !ouvert)}
                    onKeyDown={(event) => {
                      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
                      event.preventDefault();
                      setMenuResponsablesOuvert(true);
                      window.requestAnimationFrame(() => {
                        const options = responsablesListeRef.current?.querySelectorAll('[role="option"]');
                        options?.[event.key === 'ArrowUp' ? options.length - 1 : 0]?.focus();
                      });
                    }}
                  >
                    <span className={responsableSelection ? '' : 'placeholder'}>
                      {responsableSelection
                        ? (() => {
                          const responsable = surveillantsAnnee.find((element) => String(element.id) === responsableSelection);
                          return responsable ? [responsable.titre, responsable.nom].filter(Boolean).join(' ') : t('Choisir un responsable');
                        })()
                        : t('Choisir un responsable')}
                    </span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m7 10 5 5 5-5" />
                    </svg>
                  </button>
                  {menuResponsablesOuvert && (
                    createPortal(<div
                      className="ps-responsable-menu"
                      ref={responsablesListeRef}
                      role="listbox"
                      aria-label={t('Responsable de décharge')}
                      style={positionMenuResponsables || { visibility: 'hidden' }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          setMenuResponsablesOuvert(false);
                          responsableBoutonRef.current?.focus();
                          return;
                        }
                        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                        event.preventDefault();
                        const options = [...(responsablesListeRef.current?.querySelectorAll('[role="option"]') || [])];
                        const index = options.indexOf(document.activeElement);
                        const nextIndex = event.key === 'Home'
                          ? 0
                          : event.key === 'End'
                            ? options.length - 1
                            : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
                        options[nextIndex]?.focus();
                      }}
                    >
                      <button
                        type="button"
                        role="option"
                        aria-selected={!responsableSelection}
                        className={`ps-responsable-option ${!responsableSelection ? 'selectionne' : ''}`}
                        onClick={() => {
                          setResponsableSelection('');
                          setMenuResponsablesOuvert(false);
                          responsableBoutonRef.current?.focus();
                        }}
                      >
                        {t('Choisir un responsable')}
                      </button>
                      {surveillantsSelection.map((id) => {
                        const surveillant = surveillantsAnnee.find((element) => element.id === id);
                        if (!surveillant) return null;
                        const selectionne = String(id) === responsableSelection;
                        return (
                          <button
                            type="button"
                            role="option"
                            aria-selected={selectionne}
                            className={`ps-responsable-option ${selectionne ? 'selectionne' : ''}`}
                            key={id}
                            onClick={() => {
                              setResponsableSelection(String(id));
                              setMenuResponsablesOuvert(false);
                              responsableBoutonRef.current?.focus();
                            }}
                          >
                            <span className="ps-responsable-option-avatar" aria-hidden="true">
                              {surveillant.nom.trim().charAt(0).toLocaleUpperCase(locale)}
                            </span>
                            <span>{[surveillant.titre, surveillant.nom].filter(Boolean).join(' ')}</span>
                            {selectionne && <span className="ps-responsable-option-check" aria-hidden="true">✓</span>}
                          </button>
                        );
                      })}
                    </div>, document.body)
                  )}
                </div>
              )}
              <div className="ps-surveillants-actions">
                <button type="button" className="pr-btn pr-btn-clair" onClick={() => setEditionSalleId(null)}>{t('Annuler')}</button>
                <button type="submit" className="pr-btn" disabled={occupe}>{t(occupe ? 'Enregistrement…' : 'Enregistrer')}</button>
              </div>
            </form>
          </div>
        )}
        {!chargement && !salles.length && (
          <div className="pr-vide">
            <span className="pr-vide-icone" aria-hidden="true">∅</span>
            {t('Aucune salle pour cette année.')}
          </div>
        )}
        {!chargement && salles.length > 0 && !sallesFiltrees.length && (
          <div className="pr-vide">{t('Aucun résultat pour cette recherche.')}</div>
        )}
        {chargement && <div className="pr-vide">{t('Chargement…')}</div>}
      </div>

      {/* ---------- classes sans salle ---------- */}
      {sansSalle.length > 0 && (
        <div className="ps-sans">
          <b>{sansSalle.length} {t('classe(s) sans salle')}</b>
          <div className="pr-badges">
            {sansSalle.map((c) => (
              <EtiquetteClasse key={c.id} c={c} />
            ))}
          </div>
        </div>
      )}

      {plan && (
        <section className="ps-plan" ref={planRef}>
          <div className="ps-plan-tete">
            <div>
              <h3>{t('Plan de')} {plan.salle.nom}</h3>
              <small>{plan.salle.capacite} {t('tables')}</small>
            </div>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              className="pr-ico pr-exporter"
              disabled={exportEnCours}
              aria-label={t('Télécharger le plan en PDF')}
              title={t('Télécharger le plan en PDF')}
              onClick={telechargerPdf}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12m0 0 4-4m-4 4-4-4" />
                <path d="M5 17v3h14v-3" />
              </svg>
            </button>
            <label className="ps-champ">
              {t('Tables par rangée')}
              <input
                type="number"
                min="1"
                max="30"
                defaultValue={plan.salle.colonnes}
                key={`${plan.salle.id}-${plan.salle.colonnes}`}
                onBlur={(event) => changerColonnes(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="pr-btn pr-ajout ps-recalculer"
              onClick={recalculer}
              disabled={occupe}
              aria-label={t('Recalculer le plan')}
              title={t('Recalculer le plan')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 7v5h-5M4 17v-5h5" />
                <path d="M5.6 9A7 7 0 0 1 18 6.3L20 8M4 16l2-2a7 7 0 0 0 12.4 2" />
              </svg>
              <span className="pr-ajout-texte">{t('Recalculer le plan')}</span>
            </button>
          </div>

          <div className="ps-legende">
            {plan.classes.map((classe) => <EtiquetteClasse key={classe.id} c={classe} />)}
            {plan.surveillants.map((surveillant) => (
              <span key={surveillant.id} className="pr-badge info">
                {t('Surveillant :')} {surveillant.nom}
              </span>
            ))}
          </div>

          <div className="ps-salle" ref={salleRef}>
            <div className="ps-zone">
              <div className="ps-front">Tableau</div>
              <div className={`ps-grille ${paireAffichee?.direction === 'verticale' ? 'ps-grille-passage-vertical' : ''}`}>
                {rangeesTablesPlan.map((rangee, numeroRangee) => (
                  <div
                    className={[
                      'ps-rangee-tables',
                      paireAffichee?.direction === 'verticale' && numeroRangee === paireAffichee.rangee
                        ? 'passage-vertical'
                        : '',
                      paireAffichee?.direction === 'horizontale' &&
                      numeroRangee === paireAffichee.rangee &&
                      rangee.some((table) => table.numero - 1 === paireAffichee.avant)
                        ? 'passage-horizontal'
                        : '',
                    ].filter(Boolean).join(' ')}
                    key={`rangee-${numeroRangee}`}
                    style={{
                      '--ps-largeur-table': `calc(${100 / colonnesAffichees}% - ${(12 * (colonnesAffichees - 1)) / colonnesAffichees}px)`,
                      '--ps-largeur-table-passage': `calc(${100 / colonnesAffichees}% - ${(12 * colonnesAffichees + 72) / colonnesAffichees}px)`,
                      '--ps-largeur-passage': 'var(--ps-largeur-table)',
                      '--ps-decalage-passage': `calc(${Math.max(0, Math.min(paireAffichee?.colonne || 0, colonnesAffichees - 1)) * 100 / colonnesAffichees}% + ${Math.max(0, Math.min(paireAffichee?.colonne || 0, colonnesAffichees - 1)) * 12}px)`,
                    }}
                  >
                    {rangee.map((table) => {
                      const indexTable = table.numero - 1;
                      return (
                        <Fragment key={table.numero}>
                          <TableSalle table={table} index={indexTable} classeParId={classeParId} />
                          {indexTable === paireAffichee?.avant && paireAffichee?.direction === 'horizontale' && (
                            <span className="ps-passage-porte" aria-hidden="true" />
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div
              className="ps-porte"
              role="button"
              tabIndex={0}
              aria-label={`${t('Porte sur le bord')} ${t(cotePorte(positionPortePlan))}`}
              style={{ left: `${positionPortePlan.x}%`, top: `${positionPortePlan.y}%` }}
              onPointerDown={commencerDeplacementPorte}
              onPointerMove={poursuivreDeplacementPorte}
              onPointerUp={terminerDeplacementPorte}
              onKeyDown={deplacerPorteClavier}
            >
              <Porte cote={cotePorte(positionPortePlan)} />
              <span>{t('Porte')}</span>
            </div>
          </div>
          <p className="pr-aide" style={{ margin: 0 }}>
            {plan.places.length} {t('étudiant(s) placé(s) sur')} {plan.salle.capacite} {t('tables.')}
          </p>
        </section>
      )}

      {confirmationRepartitionOuverte && (
        <ConfirmationDialog
          type="warning"
          title={t('Confirmer la répartition')}
          message={t('Toutes les classes seront replacées au hasard, même celles déjà placées. Continuer ?')}
          confirmLabel={t('Continuer')}
          cancelLabel={t('Annuler')}
          className="ps-repartition-confirmation"
          onCancel={() => setConfirmationRepartitionOuverte(false)}
          onConfirm={executerRepartition}
        />
      )}
    </div>
  );
}