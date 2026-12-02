import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import logoEni from '../assets/Logo circulaire ENI sur fond transparent.png?inline';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import Notification from '../components/Notification';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { estParcoursL1Commun, libelleParcours, libelleParcoursNiveau } from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import '../components/PageReferentiel.css';
import './Planning.css';

const NOMS = { normale: 'Normale', rattrapage: 'Rattrapage' };
const PREMIER_SEMESTRE = { L1: 1, L2: 3, L3: 5, M1: 7, M2: 9 };
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

// Les lignes du tableau. Change ces horaires pour les adapter à l'ENI.
// Si tu planifies un examen à une autre heure, une ligne s'ajoute toute seule.
const CRENEAUX = [
  ['08:00', '10:00'],
  ['10:00', '12:00'],
  ['14:00', '16:00'],
  ['16:00', '18:00'],
];

const COULEURS = [
  { fond: '#E8F0FA', trait: '#4A86C5', texte: '#1F4B7A' },
  { fond: '#E3F6EC', trait: '#12A874', texte: '#0B6B4C' },
  { fond: '#FDEAE4', trait: '#DE4B26', texte: '#9E3217' },
  { fond: '#EFE9FB', trait: '#7B5CD6', texte: '#4B33A0' },
  { fond: '#FDF3D6', trait: '#E0A100', texte: '#7A5700' },
  { fond: '#FDE8EF', trait: '#D6457A', texte: '#8F2350' },
];

const COMMUN_VIDE = { date_examen: '', heure_debut: '08:00', heure_fin: '10:00' };

// ---------- petites fonctions ----------
const pad = (n) => String(n).padStart(2, '0');
const dureeExamen = (debut, fin) => {
  const [heureDebut, minuteDebut] = debut.split(':').map(Number);
  const [heureFin, minuteFin] = fin.split(':').map(Number);
  let minutes = heureFin * 60 + minuteFin - (heureDebut * 60 + minuteDebut);
  if (minutes < 0) minutes += 24 * 60;
  const heures = Math.floor(minutes / 60);
  const minutesRestantes = minutes % 60;
  return [
    heures ? `${heures} h` : '',
    minutesRestantes ? `${minutesRestantes} min` : '',
  ].filter(Boolean).join(' ');
};
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ajouterJoursIso = (valeur, jours) => {
  const [annee, mois, jour] = valeur.split('-').map(Number);
  return iso(new Date(annee, mois - 1, jour + jours));
};
const semainesDisponibles = (debut, fin) => {
  if (!debut || !fin) return 1;
  const [anneeDebut, moisDebut, jourDebut] = debut.split('-').map(Number);
  const [anneeFin, moisFin, jourFin] = fin.split('-').map(Number);
  const jours = (Date.UTC(anneeFin, moisFin - 1, jourFin) - Date.UTC(anneeDebut, moisDebut - 1, jourDebut)) / 86400000 + 1;
  return Math.max(1, Math.floor(jours / 7));
};
const lundiDe = (d) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const ajouterJours = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const nomClasse = (c) => `${c.niveau} ${libelleParcoursNiveau(c.niveau, c.parcours)}`;
const nomClasseGroupe = (c) => `${c.niveau} ${libelleParcours(c.parcours)} ${c.groupe}`;
const nomEnseignant = (examen) =>
  [examen.enseignant_titre, examen.enseignant].filter(Boolean).join(' ');
const classesSansDoublons = (classes, classePrefereeId = null) => {
  const parClasse = new Map();
  classes.forEach((classe) => {
    const cle = [
      classe.niveau,
      libelleParcoursNiveau(classe.niveau, classe.parcours).toUpperCase(),
      String(classe.groupe || '').toUpperCase(),
    ].join('|');
    if (!parClasse.has(cle)) parClasse.set(cle, []);
    parClasse.get(cle).push(classe);
  });
  return [...parClasse.values()].map((classeGroupe) =>
    classeGroupe.find((classe) => classe.id === Number(classePrefereeId))
    || classeGroupe.reduce((meilleure, classe) => (classe.effectif > meilleure.effectif ? classe : meilleure))
  );
};
const nomClasses = (classes) => {
  const parcoursParNiveau = new Map();
  classes.forEach((classe) => {
    if (!parcoursParNiveau.has(classe.niveau)) parcoursParNiveau.set(classe.niveau, new Set());
    parcoursParNiveau.get(classe.niveau).add(libelleParcoursNiveau(classe.niveau, classe.parcours));
  });
  return [...parcoursParNiveau]
    .sort(([a], [b]) => a.localeCompare(b, 'fr', { numeric: true }))
    .map(([niveau, parcours]) => `${niveau} ${[...parcours].sort().join('/')}`)
    .join(', ');
};
const regrouperExamens = (examens) => {
  const groupes = new Map();
  examens.forEach((examen) => {
    const cle = [
      examen.date_examen,
      examen.heure_debut,
      examen.heure_fin,
      examen.matiere_id,
      examen.enseignant_id,
    ].join('|');
    if (!groupes.has(cle)) groupes.set(cle, { ...examen, classes: [], ids: [] });
    const groupe = groupes.get(cle);
    if (!groupe.classes.some((classe) => classe.classe_id === examen.classe_id)) {
      groupe.classes.push(examen);
      groupe.ids.push(examen.id);
    }
  });
  return [...groupes.values()];
};
const lignesSurveillantsEdt = (examens, sessionId) => examens
  .filter((examen) => Number(examen.session_id) === Number(sessionId))
  .flatMap((examen) => (examen.surveillants || []).map((surveillant) => ({
    date: String(examen.date_examen).slice(0, 10),
    salle: examen.salle,
    classe: nomClasseGroupe(examen),
    session: NOMS[examen.type_session] || examen.type_session,
    semestre: String(examen.semestre || '').match(/\d+/)?.[0]
      ? `S${String(examen.semestre).match(/\d+/)[0]}`
      : String(examen.semestre || '—'),
    horaire: `${examen.heure_debut} - ${examen.heure_fin}`,
    surveillant: [surveillant.titre, surveillant.nom].filter(Boolean).join(' '),
  })));
const libSessionDe = (s) => `${NOMS[s.type] || s.type} ${s.semestre}`;
const fd = (s) => (s ? s.split('-').reverse().join('/') : '');
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const nomFichier = (nom) => String(nom || 'edt').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'edt';

function texteErreur(e) {
  const msg = e.response?.data?.erreur;
  if (e.response?.status === 404 && /^route introuvable/i.test(msg || '')) {
    return 'Le serveur ne connaît pas cette adresse (Route introuvable). Ajoute les lignes app.use dans app.js, avant la réponse « Route introuvable », puis redémarre le backend.';
  }
  return msg || 'Impossible de joindre le serveur.';
}

// ---------- PDF : un tableau par semaine ----------
function htmlEdt(edt, anneeLib, examens, locale, t) {
  const semaines = new Map();
  examens.forEach((x) => {
    const cle = iso(lundiDe(new Date(`${x.date_examen}T00:00:00`)));
    if (!semaines.has(cle)) semaines.set(cle, []);
    semaines.get(cle).push(x);
  });

  const blocs = [...semaines.keys()]
    .sort()
    .map((cle) => {
      const liste = semaines.get(cle);
      const lun = new Date(`${cle}T00:00:00`);
      const avecDim = liste.some((x) => x.date_examen === iso(ajouterJours(lun, 6)));
      const jours = Array.from({ length: avecDim ? 7 : 6 }, (_, i) => ajouterJours(lun, i));
      const slots = [...new Set(liste.map((x) => `${x.heure_debut}|${x.heure_fin}`))].sort();
      const entete = jours
        .map((jour) => `<th class="edt-jour"><strong>${jour.getDate()}</strong><small>${esc(jour.toLocaleDateString(locale, { weekday: 'short' }))} ${esc(jour.toLocaleDateString(locale, { month: 'short' }))}</small></th>`)
        .join('');
      const lignes = slots
        .map((s) => {
          const [d, f] = s.split('|');
          const cases = jours
            .map((j) => {
              const dedans = liste.filter((x) => x.date_examen === iso(j) && x.heure_debut === d && x.heure_fin === f);
              const contenu = regrouperExamens(dedans)
                .map((examen) => `<div class="ex"><b>${esc(nomClasses(examen.classes))}</b><span>${esc(examen.matiere)} (${esc(dureeExamen(examen.heure_debut, examen.heure_fin))})</span><small>${esc(nomEnseignant(examen))}</small></div>`)
                .join('');
              return `<td>${contenu}</td>`;
            })
            .join('');
          return `<tr><th class="h"><strong>${d.replace(':', 'h')}</strong><small>${f.replace(':', 'h')}</small></th>${cases}</tr>`;
        })
        .join('');
      const titre = `${t('Semaine du')} ${lun.toLocaleDateString(locale, { day: 'numeric', month: 'long' })} ${t('au')} ${ajouterJours(lun, 6).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}`;
      return `<section class="edt-semaine"><h2>${esc(titre)}</h2><table class="edt-table"><thead><tr><th class="h">${esc(t('Horaire'))}</th>${entete}</tr></thead><tbody>${lignes}</tbody></table></section>`;
    })
    .join('');
  const lignesSurveillants = lignesSurveillantsEdt(examens, edt.session_id);
  const surveillantsParDate = lignesSurveillants.reduce((groupes, ligne) => {
    const groupe = groupes.get(ligne.date) || [];
    groupe.push(ligne);
    groupes.set(ligne.date, groupe);
    return groupes;
  }, new Map());
  const listeSurveillants = [...surveillantsParDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, lignes]) => {
    const dateFormatee = new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    return `<section class="surv-jour"><div class="surv-jour-entete"><h3>${esc(dateFormatee)}</h3><span>${lignes.length} ${esc(t(lignes.length > 1 ? 'surveillants' : 'surveillant'))}</span></div><table class="surv-table"><thead><tr><th>${esc(t('Salle'))}</th><th>${esc(t('Classe'))}</th><th>${esc(t('Horaire'))}</th><th>${esc(t('Surveillant'))}</th></tr></thead><tbody>${lignes.map((ligne) => {
      const nom = ligne.surveillant || '—';
      return `<tr><td><b>${esc(ligne.salle)}</b></td><td>${esc(ligne.classe)}</td><td><b>${esc(ligne.horaire)}</b></td><td><span class="surv-avatar">${esc(nom.charAt(0).toLocaleUpperCase(locale))}</span><b>${esc(nom)}</b></td></tr>`;
    }).join('')}</tbody></table></section>`;
  }).join('');
  const sessionEdt = `${t(NOMS[edt.type] || edt.type)} · ${t('Semestre')} ${edt.semestre}`;

  return `<!doctype html><html lang="${esc(locale)}"><head><meta charset="utf-8"><title>${esc(edt.nom)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #141715; }
  .edt-document-entete { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
  .edt-document-entete img { width: 19mm; height: 19mm; object-fit: contain; }
  .edt-document-entete h1 { margin: 0 0 4px; font: bold 22px 'Times New Roman', serif; }
  .edt-document-entete p { margin: 0; color: #5d625f; }
  h1 { margin: 0 0 4px; font: bold 22px 'Times New Roman', serif; }
  p { margin: 0 0 14px; color: #5d625f; }
  .edt-separateur { margin: 16px 0 10px; border: 0; border-top: 1px solid #333; }
  .edt-semaine { break-after: page; page-break-after: always; }
  .edt-semaine h2 { margin: 12px 0 8px; padding-bottom: 6px; border-bottom: 1px solid #333; font: bold 15px 'Times New Roman', serif; }
  .edt-table { width: 100%; border: 0.4pt solid #555; border-collapse: collapse; border-spacing: 0; table-layout: fixed; page-break-inside: auto; }
  .edt-table th, .edt-table td { padding: 5px 7px; border: 0; border-right: 0.35pt solid #b9bdbb; vertical-align: top; font-size: 10px; }
  .edt-table th:last-child, .edt-table td:last-child { border-right: 0; }
  .edt-table thead th { height: 54px; border-bottom: 0.6pt solid #333; background: #fff; text-align: left; vertical-align: middle; }
  .edt-table tbody th.h, .edt-table tbody td { height: 82px; border-bottom: 0.4pt solid #666; }
  .edt-table th.h { width: 70px; text-align: center; vertical-align: middle; }
  .edt-table th.h strong, .edt-table th.h small { display: block; }
  .edt-table th.h strong { font-size: 11px; }
  .edt-table th.h small { margin-top: 3px; color: #5d625f; font-size: 9px; font-weight: 400; }
  .edt-table .edt-jour strong { display: block; font: bold 18px 'Times New Roman', serif; }
  .edt-table .edt-jour small { display: block; margin-top: 3px; color: #5d625f; font-size: 9px; font-weight: 400; }
  .surveillants-page { break-before: auto; page-break-before: auto; }
  .surv-meta { margin: 0 0 18px; color: #66736b; font-size: 12px; }
  .surv-jour { margin: 0 0 22px; break-inside: avoid; }
  .surv-jour-entete { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px; }
  .surv-jour-entete h3 { margin: 0; font-size: 15px; }
  .surv-jour-entete > span { padding: 4px 10px; border: 1px solid #cad8ce; border-radius: 99px; color: #28543a; font-size: 10px; font-weight: 700; white-space: nowrap; }
  table.surv-table { border: 1px solid #343a36; border-radius: 8px; overflow: hidden; }
  .surv-table th { background: #f4f7f5; text-align: left; }
  .surv-table td { height: 34px; }
  .surv-table td:nth-child(2) { color: #59655e; }
  .surv-table td:last-child { white-space: nowrap; }
  .surv-avatar { display: inline-grid; width: 22px; height: 22px; place-items: center; margin-right: 7px; border: 1px solid #89968e; border-radius: 50%; font-size: 9px; font-weight: 700; }
  .surv-vide { margin-top: 20px; padding: 18px; border: 1px dashed #cad8ce; border-radius: 8px; color: #66736b; text-align: center; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; page-break-inside: avoid; }
  .surv-table th, .surv-table td { border: 1px solid #bbb; padding: 6px; vertical-align: top; font-size: 11px; }
  .surv-table th { background: #f1f3f5; }
  .ex { display: grid; gap: 2px; margin: 3px 0 8px; padding: 2px 0 2px 7px; border-left: 3px solid #000; background: #fff; break-inside: avoid; }
  .ex b { font: bold 10px Arial, Helvetica, sans-serif; }
  .ex span { font: bold 11px 'Times New Roman', serif; }
  .ex small { color: #606562; font-size: 9px; }
</style></head><body>
<header class="edt-document-entete"><img src="${logoEni}" alt="ENI"><div><h1>${esc(edt.nom)}</h1><p>${esc(t('Année universitaire'))} ${esc(anneeLib)}</p></div></header>
<hr class="edt-separateur">
${blocs || `<p>${t('Aucun examen.')}</p>`}
<section class="surveillants-page">
  <h1>${esc(t('Liste des surveillants'))}</h1>
  <p class="surv-meta">${esc(t('Session'))} : ${esc(sessionEdt)}</p>
  ${listeSurveillants || `<p class="surv-vide">${esc(t('Aucun surveillant affecté aux examens.'))}</p>`}
</section>
</body></html>`;
}

function telechargerPdf(edt, anneeLib, examens, locale, t) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const largeurPage = pdf.internal.pageSize.getWidth();
  const hauteurPage = pdf.internal.pageSize.getHeight();
  const marge = 12;
  const largeurTableau = largeurPage - marge * 2;
  const largeurHoraire = 22;
  const hauteurEntete = 17;
  const hauteurMaxPage = hauteurPage - marge;
  const semaines = new Map();

  examens.forEach((examen) => {
    const lundi = iso(lundiDe(new Date(`${examen.date_examen}T00:00:00`)));
    if (!semaines.has(lundi)) semaines.set(lundi, []);
    semaines.get(lundi).push(examen);
  });

  const semainesTriees = [...semaines.keys()].sort();
  semainesTriees.forEach((cleSemaine, indexSemaine) => {
    if (indexSemaine > 0) pdf.addPage();
    const liste = semaines.get(cleSemaine);
    const lundi = new Date(`${cleSemaine}T00:00:00`);
    const avecDimanche = liste.some((x) => x.date_examen === iso(ajouterJours(lundi, 6)));
    const jours = Array.from({ length: avecDimanche ? 7 : 6 }, (_, i) => ajouterJours(lundi, i));
    const largeurColonne = (largeurTableau - largeurHoraire) / jours.length;
    const creneaux = [...new Set(liste.map((x) => `${x.heure_debut}|${x.heure_fin}`))].sort();
    const titreSemaine = `${t('Semaine du')} ${lundi.toLocaleDateString(locale, { day: 'numeric', month: 'long' })} ${t('au')} ${ajouterJours(lundi, 6).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    let y = marge;

    const dessinerEntete = (premierePage) => {
      if (premierePage) {
        pdf.addImage(logoEni, 'PNG', marge, y - 2, 18, 18);
        pdf.setFont('times', 'bold');
        pdf.setFontSize(20);
        pdf.setTextColor(12, 16, 13);
        pdf.text(edt.nom, marge + 22, y + 7);
        y += 9;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(93, 98, 95);
        pdf.text(`${t('Année universitaire')} ${anneeLib}`, marge + 22, y + 3.5);
        y += 8;
        pdf.setDrawColor(45, 49, 46);
        pdf.setLineWidth(0.25);
        pdf.line(marge, y, largeurPage - marge, y);
        y += 5;
      }
      pdf.setFont('times', 'bold');
      pdf.setFontSize(10.5);
      pdf.setTextColor(12, 16, 13);
      pdf.text(titreSemaine, marge, y + 4);
      y += 7;
      pdf.setDrawColor(45, 49, 46);
      pdf.setLineWidth(0.2);
      pdf.line(marge, y, largeurPage - marge, y);
      y += 3;

      const xColonnes = [marge, marge + largeurHoraire];
      for (let colonne = 1; colonne < jours.length; colonne++) {
        xColonnes.push(marge + largeurHoraire + colonne * largeurColonne);
      }
      xColonnes.push(marge + largeurTableau);
      pdf.setLineWidth(0.25);
      pdf.setDrawColor(190, 194, 191);
      pdf.setFillColor(255, 255, 255);
      pdf.rect(marge, y, largeurHoraire, hauteurEntete, 'S');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      pdf.setTextColor(72, 76, 73);
      pdf.text(t('Horaire'), marge + largeurHoraire / 2, y + 10, { align: 'center' });
      jours.forEach((jour, indexJour) => {
        const x = marge + largeurHoraire + indexJour * largeurColonne;
        pdf.setDrawColor(190, 194, 191);
        pdf.setFillColor(255, 255, 255);
        pdf.rect(x, y, largeurColonne, hauteurEntete, 'S');
        const nomJour = jour.toLocaleDateString(locale, { weekday: 'short' });
        const mois = jour.toLocaleDateString(locale, { month: 'short' });
        pdf.setFont('times', 'bold');
        pdf.setFontSize(13);
        pdf.setTextColor(15, 18, 16);
        pdf.text(String(jour.getDate()), x + 4, y + 8);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(6.8);
        pdf.setTextColor(93, 98, 95);
        pdf.text(`${nomJour} ${mois}`, x + 4, y + 13.5, { maxWidth: largeurColonne - 7 });
      });
      y += hauteurEntete;
      return xColonnes;
    };

    let xColonnes = dessinerEntete(true);
    for (const creneau of creneaux) {
      const [debut, fin] = creneau.split('|');
      const cellules = jours.map((jour) => {
        const examsCellule = liste.filter((examen) =>
          examen.date_examen === iso(jour) && examen.heure_debut === debut && examen.heure_fin === fin
        );
        return regrouperExamens(examsCellule).map((examen) => [
          nomClasses(examen.classes),
          `${examen.matiere} (${dureeExamen(examen.heure_debut, examen.heure_fin)})`,
          nomEnseignant(examen),
        ].flatMap((ligne) => pdf.splitTextToSize(ligne, largeurColonne - 8)));
      });
      const hauteurLigne = Math.max(25, ...cellules.map((groupesCellule) => (
        8 + groupesCellule.reduce((total, groupe) => total + groupe.length * 3.4 + 2, 0)
      )));
      if (y + hauteurLigne > hauteurMaxPage) {
        pdf.addPage();
        y = marge;
        xColonnes = dessinerEntete(false);
      }

      pdf.setDrawColor(205, 207, 206);
      pdf.setFillColor(255, 255, 255);
      pdf.rect(marge, y, largeurHoraire, hauteurLigne, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(22, 25, 23);
      pdf.text(debut.replace(':', 'h'), marge + largeurHoraire / 2, y + hauteurLigne / 2 - 1, { align: 'center' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(92, 96, 94);
      pdf.text(fin.replace(':', 'h'), marge + largeurHoraire / 2, y + hauteurLigne / 2 + 4, { align: 'center' });
      cellules.forEach((groupesCellule, indexCellule) => {
        const x = xColonnes[indexCellule + 1];
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(215, 217, 216);
        pdf.rect(x, y, largeurColonne, hauteurLigne, 'FD');
        let yBloc = y + 5;
        groupesCellule.forEach((groupe) => {
          const hauteurBloc = groupe.length * 3.4;
          pdf.setDrawColor(0, 0, 0);
          pdf.setLineWidth(1.1);
          pdf.line(x + 2.1, yBloc - 2, x + 2.1, yBloc + hauteurBloc - 1.5);
          pdf.setFont('times', 'normal');
          pdf.setFontSize(7.5);
          pdf.setTextColor(25, 29, 26);
          pdf.text(groupe, x + 4, yBloc, { lineHeightFactor: 1.2 });
          yBloc += hauteurBloc + 2;
        });
      });
      pdf.setDrawColor(70, 73, 71);
      pdf.setLineWidth(0.22);
      pdf.line(marge, y + hauteurLigne, marge + largeurTableau, y + hauteurLigne);
      y += hauteurLigne;
    }
  });

  const lignesSurveillants = lignesSurveillantsEdt(examens, edt.session_id);
  const groupesSurveillants = lignesSurveillants.reduce((groupes, ligne) => {
    const groupe = groupes.get(ligne.date) || [];
    groupe.push(ligne);
    groupes.set(ligne.date, groupe);
    return groupes;
  }, new Map());
  const groupesSurveillantsTries = [...groupesSurveillants.entries()].sort(([a], [b]) => a.localeCompare(b));
  const largeurColonnesSurveillants = [30, 53, 30, 20, 34, largeurTableau - 167];
  const entetesSurveillants = [t('Salle'), t('Classe'), t('Session'), t('Semestre'), t('Horaire'), t('Surveillant')];
  const libelleSession = `${t(NOMS[edt.type] || edt.type)} · ${t('Semestre')} ${edt.semestre}`;
  let ySurveillants = marge;
  const entetePageSurveillants = () => {
    pdf.addImage(logoEni, 'PNG', marge, ySurveillants, 16, 16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(17);
    pdf.setTextColor(27, 45, 35);
    pdf.text(t('Liste des surveillants'), marge + 20, ySurveillants + 6);
    ySurveillants += 11;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(85, 100, 90);
    pdf.text(`${t('Session')} : ${libelleSession}`, marge + 20, ySurveillants + 2);
    ySurveillants += 8;
    pdf.setDrawColor(160, 177, 165);
    pdf.setLineWidth(0.35);
    pdf.line(marge, ySurveillants, largeurPage - marge, ySurveillants);
    ySurveillants += 7;
  };
  const enteteJourSurveillants = (date, lignesJour, suite = false) => {
    const dateLabel = new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(27, 45, 35);
    pdf.text(`${dateLabel.charAt(0).toLocaleUpperCase(locale)}${dateLabel.slice(1)}`, marge, ySurveillants + 5);
    const compteur = suite
      ? t('Suite')
      : `${lignesJour.length} ${t(lignesJour.length > 1 ? 'surveillants' : 'surveillant')}`;
    pdf.setFontSize(8);
    const largeurBadge = pdf.getTextWidth(compteur) + 8;
    pdf.setDrawColor(120, 135, 124);
    pdf.roundedRect(largeurPage - marge - largeurBadge, ySurveillants - 1, largeurBadge, 8, 4, 4, 'S');
    pdf.setFontSize(7.5);
    pdf.text(compteur, largeurPage - marge - largeurBadge / 2, ySurveillants + 4.2, { align: 'center' });
    ySurveillants += 9;
    const debutTableau = ySurveillants;
    let x = marge;
    pdf.setDrawColor(65, 65, 65);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 39, 33);
    entetesSurveillants.forEach((titre, index) => {
      pdf.text(titre, x + 3, ySurveillants + 6);
      x += largeurColonnesSurveillants[index];
    });
    pdf.setLineWidth(0.3);
    pdf.line(marge, ySurveillants + 10, largeurPage - marge, ySurveillants + 10);
    ySurveillants += 11;
    return debutTableau;
  };

  pdf.addPage();
  entetePageSurveillants();
  if (!lignesSurveillants.length) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(100, 112, 104);
    pdf.text(t('Aucun surveillant affecté aux examens.'), marge, ySurveillants + 8);
  }
  groupesSurveillantsTries.forEach(([date, lignesJour]) => {
    if (ySurveillants + 24 > hauteurMaxPage) {
      pdf.addPage();
      ySurveillants = marge;
      entetePageSurveillants();
    }
    let debutTableau = enteteJourSurveillants(date, lignesJour);
    lignesJour.forEach((ligne, index) => {
      const salle = pdf.splitTextToSize(String(ligne.salle || '—'), largeurColonnesSurveillants[0] - 5);
      const classe = pdf.splitTextToSize(String(ligne.classe || '—'), largeurColonnesSurveillants[1] - 5);
      const session = pdf.splitTextToSize(String(t(ligne.session) || '—'), largeurColonnesSurveillants[2] - 5);
      const semestre = pdf.splitTextToSize(String(ligne.semestre || '—'), largeurColonnesSurveillants[3] - 5);
      const horaire = pdf.splitTextToSize(String(ligne.horaire || '—'), largeurColonnesSurveillants[4] - 5);
      const surveillant = String(ligne.surveillant || '—');
      const nom = pdf.splitTextToSize(surveillant, largeurColonnesSurveillants[5] - 17);
      const hauteurLigne = Math.max(15, Math.max(salle.length, classe.length, session.length, semestre.length, horaire.length, nom.length) * 5 + 7);
      if (ySurveillants + hauteurLigne > hauteurMaxPage) {
        pdf.setDrawColor(75, 75, 75);
        pdf.setLineWidth(0.35);
        pdf.roundedRect(marge, debutTableau, largeurTableau, ySurveillants - debutTableau, 3, 3, 'S');
        pdf.addPage();
        ySurveillants = marge;
        entetePageSurveillants();
        debutTableau = enteteJourSurveillants(date, lignesJour, true);
      }
      if (index % 2 === 1) {
        pdf.setFillColor(247, 249, 247);
        pdf.rect(marge, ySurveillants, largeurTableau, hauteurLigne, 'F');
      }
      const cellules = [salle, classe, session, semestre, horaire];
      let x = marge;
      cellules.forEach((cellule, colonne) => {
        pdf.setFont('helvetica', colonne === 0 || colonne === 4 ? 'bold' : 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(...(colonne === 1 ? [91, 101, 95] : [22, 30, 25]));
        const yTexte = ySurveillants + (hauteurLigne - (cellule.length - 1) * 4.5) / 2 + 1.5;
        pdf.text(cellule, x + 2.5, yTexte, { lineHeightFactor: 1.15 });
        x += largeurColonnesSurveillants[colonne];
      });
      const centreY = ySurveillants + hauteurLigne / 2;
      const initiale = surveillant.trim().charAt(0).toLocaleUpperCase(locale) || '—';
      pdf.setDrawColor(100, 110, 103);
      pdf.circle(x + 5.5, centreY, 3, 'S');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(20, 26, 22);
      pdf.text(initiale, x + 5.5, centreY + 1.1, { align: 'center' });
      pdf.setFontSize(8.5);
      pdf.text(nom, x + 11, centreY + 1.5 - (nom.length - 1) * 2.25, { lineHeightFactor: 1.15 });
      pdf.setDrawColor(205, 213, 207);
      pdf.line(marge, ySurveillants + hauteurLigne, largeurPage - marge, ySurveillants + hauteurLigne);
      ySurveillants += hauteurLigne;
    });
    pdf.setDrawColor(75, 75, 75);
    pdf.setLineWidth(0.35);
    pdf.roundedRect(marge, debutTableau, largeurTableau, ySurveillants - debutTableau, 3, 3, 'S');
    ySurveillants += 7;
  });

  pdf.save(`${nomFichier(edt.nom)}.pdf`);
}

function imprimerHtml(html) {
  const cadre = document.createElement('iframe');
  cadre.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(cadre);
  cadre.contentDocument.open();
  cadre.contentDocument.write(html);
  cadre.contentDocument.close();
  cadre.contentWindow.onafterprint = () => cadre.remove();
  window.setTimeout(() => {
    cadre.contentWindow.focus();
    cadre.contentWindow.print();
  }, 300);
  window.setTimeout(() => cadre.remove(), 120000);
}

// Place les examens de plusieurs classes dans une même case
export default function Planning() {
  const { t, locale } = useLanguage();
  const { annee, semestre, choisirSemestre } = useAnnee();
  const anneeId = annee?.id;
  const sessions = useMemo(() => annee?.sessions || [], [annee]);
  const sessionsDuSemestre = sessions.filter((s) => s.semestre === semestre);

  const compteur = useRef(0);
  const nouvelleLigne = useCallback(
    (preset = {}) => ({ cle: ++compteur.current, classe_ids: [], matiere_id: '', enseignant_id: '', ...preset }),
    []
  );

  // historique et EDT ouvert
  const [edts, setEdts] = useState([]);
  const [edt, setEdt] = useState(null); // null = on voit l'historique
  const [examens, setExamens] = useState([]);
  const [options, setOptions] = useState({ classes: [], matieres: [] });
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [rechercheEdt, setRechercheEdt] = usePersistedState('filtres:planning:recherche', '');
  usePageSearch(setRechercheEdt);
  const [filtresEdtOuverts, setFiltresEdtOuverts] = useState(false);
  const [filtresEdt, setFiltresEdt] = usePersistedState('filtres:planning:criteres', { type: '', periode: '', examens: '' });
  const outilsHistoriqueRef = useRef(null);

  useEffect(() => {
    if (!filtresEdtOuverts) return undefined;
    const fermerAuClicExterieur = (e) => {
      if (outilsHistoriqueRef.current && !outilsHistoriqueRef.current.contains(e.target)) {
        setFiltresEdtOuverts(false);
      }
    };
    document.addEventListener('pointerdown', fermerAuClicExterieur);
    return () => document.removeEventListener('pointerdown', fermerAuClicExterieur);
  }, [filtresEdtOuverts]);

  // tableau
  const [lundi, setLundi] = useState(() => lundiDe(new Date()));
  const [classeFiltre, setClasseFiltre] = usePersistedState('filtres:planning:classe', '');
  const anneePrecedenteRef = useRef(anneeId);
  const semestrePrecedentRef = useRef(semestre);

  // fenêtre d'examen
  const [modal, setModal] = useState(false);
  const [rechercheMatiere, setRechercheMatiere] = useState('');
  const [commun, setCommun] = useState(COMMUN_VIDE);
  const [lignes, setLignes] = useState([]);
  const [editId, setEditId] = useState(null);
  const [erreurForm, setErreurForm] = useState('');

  // fenêtre du nom (créer ou renommer un EDT)
  const [nomModal, setNomModal] = useState(null);

  const edtId = edt?.id;
  const edtsFiltres = useMemo(() => {
    const terme = rechercheEdt.trim().toLocaleLowerCase('fr');
    const aujourdhui = iso(new Date());
    return edts.filter((e) => {
      const texte = `${e.nom} ${libSessionDe(e)} ${fd(e.date_debut)} ${fd(e.date_fin)}`
        .toLocaleLowerCase('fr');
      if (terme && !texte.includes(terme)) return false;
      if (e.semestre !== semestre) return false;
      if (filtresEdt.type && e.type !== filtresEdt.type) return false;
      if (filtresEdt.periode === 'encours' && !(e.date_debut <= aujourdhui && aujourdhui <= e.date_fin)) return false;
      if (filtresEdt.periode === 'avenir' && e.date_debut <= aujourdhui) return false;
      if (filtresEdt.periode === 'terminee' && e.date_fin >= aujourdhui) return false;
      if (filtresEdt.examens === 'avec' && Number(e.nb_examens) === 0) return false;
      if (filtresEdt.examens === 'sans' && Number(e.nb_examens) > 0) return false;
      return true;
    });
  }, [edts, rechercheEdt, filtresEdt, semestre]);
  const nombreFiltresEdtActifs = ['type', 'periode', 'examens'].filter((cle) => filtresEdt[cle]).length + (rechercheEdt.trim() ? 1 : 0);

  function effacerFiltresEdt() {
    setRechercheEdt('');
    setFiltresEdt({ type: '', periode: '', examens: '' });
  }

  const chargerEdts = useCallback(async () => {
    if (!anneeId) {
      setEdts([]);
      return;
    }
    try {
      const { data } = await api.get('/planning/edts', { params: { annee_id: anneeId } });
      setEdts(data);
    } catch (err) {
      setMessage({ type: 'err', texte: texteErreur(err) });
    }
  }, [anneeId]);

  useEffect(() => {
    chargerEdts();
  }, [chargerEdts]);

  // changement d'année : retour à l'historique
  useEffect(() => {
    if (anneePrecedenteRef.current !== anneeId) {
      anneePrecedenteRef.current = anneeId;
      setClasseFiltre('');
    }
    setEdt(null);
    setExamens([]);
    setModal(false);
    setNomModal(null);
    setMessage(null);
  }, [anneeId, setClasseFiltre]);

  useEffect(() => {
    if (semestrePrecedentRef.current === semestre) return;
    semestrePrecedentRef.current = semestre;
    setEdt(null);
    setExamens([]);
    setClasseFiltre('');
    setModal(false);
    setNomModal(null);
    setMessage(null);
  }, [semestre, setClasseFiltre]);

  // Échap ferme les fenêtres
  useEffect(() => {
    if (!modal && !nomModal) return undefined;
    const fermer = (e) => {
      if (e.key !== 'Escape') return;
      setModal(false);
      setNomModal(null);
    };
    window.addEventListener('keydown', fermer);
    return () => window.removeEventListener('keydown', fermer);
  }, [modal, nomModal]);

  const rechargerExamens = useCallback(async () => {
    if (!edtId) return;
    try {
      const { data } = await api.get(`/planning/edts/${edtId}/examens`);
      setExamens(data.examens);
      setEdt((prev) => (prev ? { ...prev, ...data.edt } : prev));
    } catch (err) {
      setMessage({ type: 'err', texte: texteErreur(err) });
    }
  }, [edtId]);

  // ---------- ouvrir / fermer un EDT ----------
  async function ouvrirEdt(e) {
    setMessage(null);
    setClasseFiltre('');
    try {
      const [o, r] = await Promise.all([
        api.get('/planning/options', { params: { annee_id: anneeId } }),
        api.get(`/planning/edts/${e.id}/examens`),
      ]);
      setOptions(o.data);
      setExamens(r.data.examens);
      setEdt({ ...e, ...r.data.edt });
      setLundi(lundiDe(new Date(`${e.date_debut}T00:00:00`)));
    } catch (err) {
      setMessage({ type: 'err', texte: texteErreur(err) });
    }
  }

  function retourHistorique() {
    setEdt(null);
    setExamens([]);
    setMessage(null);
    setClasseFiltre('');
    chargerEdts();
  }

  // ---------- créer / renommer / supprimer un EDT ----------
  function ouvrirCreation() {
    const s = sessionsDuSemestre[0];
    const auj = iso(new Date());
    const debutDerniereSemaine = ajouterJoursIso(annee.date_fin, -6);
    const dateDebut = auj < annee.date_debut
      ? annee.date_debut
      : auj > debutDerniereSemaine ? debutDerniereSemaine : auj;
    setNomModal({
      mode: 'creer',
      id: null,
      nom: s ? `EDT ${libSessionDe(s)}` : 'EDT',
      session_id: s?.id ?? '',
      date_debut: dateDebut,
      nb_semaines: '1',
      nomAuto: true,
      erreur: '',
    });
  }

  function ouvrirRenommer(e) {
    setNomModal({
      mode: 'renommer',
      id: e.id,
      nom: e.nom,
      date_debut: e.date_debut,
      nb_semaines: e.nb_semaines,
      erreur: '',
    });
  }

  async function validerNom(ev) {
    ev.preventDefault();
    const m = nomModal;
    const nom = m.nom.trim();
    if (!nom) {
      setNomModal({ ...m, erreur: 'Le nom est obligatoire.' });
      return;
    }
    if (m.mode === 'creer') {
      const duree = Number(m.nb_semaines);
      const dateFin = ajouterJoursIso(m.date_debut, duree * 7 - 1);
      if (!m.date_debut || !Number.isInteger(duree) || duree < 1 || m.date_debut < annee.date_debut || dateFin > annee.date_fin) {
        setNomModal({ ...m, erreur: 'La période doit durer au moins une semaine et rester dans l’année universitaire.' });
        return;
      }
    } else {
      if (!m.date_debut || m.date_debut < annee.date_debut) {
        setNomModal({ ...m, erreur: 'La période doit rester dans l’année universitaire.' });
        return;
      }
      const dateFin = ajouterJoursIso(m.date_debut, Number(m.nb_semaines) * 7 - 1);
      if (dateFin > annee.date_fin) {
        setNomModal({ ...m, erreur: 'La période doit rester dans l’année universitaire.' });
        return;
      }
    }
    setOccupe(true);
    try {
      if (m.mode === 'creer') {
        const { data } = await api.post('/planning/edts', {
          annee_id: anneeId,
          session_id: Number(m.session_id),
          nom,
          date_debut: m.date_debut,
          nb_semaines: Number(m.nb_semaines),
        });
        setNomModal(null);
        await chargerEdts();
        await ouvrirEdt(data);
      } else {
        await api.put(`/planning/edts/${m.id}`, { nom, date_debut: m.date_debut });
        setNomModal(null);
        await chargerEdts();
        if (edt && edt.id === m.id) {
          setEdt({
            ...edt,
            nom,
            date_debut: m.date_debut,
            date_fin: ajouterJoursIso(m.date_debut, Number(m.nb_semaines) * 7 - 1),
          });
        }
        setMessage({ type: 'ok', texte: 'EDT modifié.' });
      }
    } catch (err) {
      setNomModal({ ...m, erreur: texteErreur(err) });
    } finally {
      setOccupe(false);
    }
  }

  async function supprimerEdt(e) {
    const detail = e.nb_examens ? ` Ses ${e.nb_examens} examen(s) seront supprimés aussi.` : '';
    setConfirmation({
      title: 'Supprimer cet EDT ?',
      message: `« ${e.nom} » sera supprimé définitivement.${detail}`,
      onConfirm: async () => {
        setMessage(null);
        try {
          await api.delete(`/planning/edts/${e.id}`);
          await chargerEdts();
          setMessage({ type: 'ok', texte: 'EDT supprimé.' });
        } catch (err) {
          setMessage({ type: 'err', texte: texteErreur(err) });
        }
      },
    });
  }

  // ---------- télécharger ----------
  async function exporter(e, action = 'pdf') {
    setMessage(null);
    try {
      const { data } = await api.get(`/planning/edts/${e.id}/examens`);
      const edtComplet = { ...e, ...data.edt };
      const examensSession = data.examens.filter(
        (examen) => Number(examen.session_id) === Number(edtComplet.session_id)
      );
      if (!examensSession.length) {
        setMessage({ type: 'err', texte: 'Cet EDT est vide : il n’y a rien à télécharger ou imprimer.' });
        return;
      }
      if (action === 'print') {
        imprimerHtml(htmlEdt(edtComplet, annee.libelle, examensSession, locale, t));
      } else {
        telechargerPdf(edtComplet, annee.libelle, examensSession, locale, t);
      }
    } catch (err) {
      setMessage({ type: 'err', texte: texteErreur(err) });
    }
  }

  // ---------- ce que le serveur déduit pour chaque classe ----------
  const classesPourMatiere = (matiere, classePrefereeId = null) => {
    if (!matiere) return [];
    const compatibles = options.classes.filter((classe) => {
      const semestreAttendu = PREMIER_SEMESTRE[classe.niveau] + Number(edt?.semestre_num) - 1;
      return (
        matiere.classes.some((id) => Number(id) === classe.id) &&
        (matiere.semestre == null || Number(matiere.semestre) === semestreAttendu)
      );
    });
    // Fold duplicate class rows by level, parcours and group while preserving the row being edited.
    return classesSansDoublons(compatibles, classePrefereeId);
  };
  const matieresPourEdt = (matiereId = null) => options.matieres.filter(
    (matiere) => classesPourMatiere(matiere).length > 0 || Number(matiere.id) === Number(matiereId)
  );
  const infos = (l) => {
    const matiere = options.matieres.find((m) => m.id === Number(l.matiere_id));
    const classes = classesPourMatiere(matiere, editId ? l.classe_ids[0] : null);
    const classesSelectionnees = classes.filter((c) => l.classe_ids.map(Number).includes(c.id));
    const enseignants = matiere?.enseignants || [];
    const enseignantId = enseignants.length === 1 ? enseignants[0].id : Number(l.enseignant_id) || null;
    const ok = !!(classesSelectionnees.length && classesSelectionnees.every((c) => c.salle_id) && matiere && enseignants.length && enseignantId);
    return { classes, classesSelectionnees, matieres: matieresPourEdt(l.matiere_id), matiere, enseignants, enseignantId, ok };
  };

  const nombreClassesSelectionnees = lignes.reduce((total, ligne) => total + ligne.classe_ids.length, 0);
  const peutEnvoyer =
    commun.date_examen && commun.heure_debut && commun.heure_fin && lignes.length > 0 && lignes.every((l) => infos(l).ok);

  const majLigne = (i, patch) => setLignes((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const choisirClasses = (i, ids) => {
    const selection = [...new Set(ids.map(Number))];
    const dejaSelectionneesAilleurs = lignes.reduce(
      (total, ligne, index) => total + (index === i ? 0 : ligne.classe_ids.length),
      0
    );
    if (selection.length + dejaSelectionneesAilleurs > 30) {
      setErreurForm(t('Vous pouvez sélectionner 30 classes au maximum.'));
      return;
    }
    setErreurForm('');
    majLigne(i, { classe_ids: selection });
  };
  const choisirMatiere = (i, id) => {
    const m = options.matieres.find((x) => x.id === Number(id));
    majLigne(i, {
      matiere_id: id,
      classe_id: '',
      enseignant_id: m && m.enseignants.length === 1 ? m.enseignants[0].id : '',
    });
  };
  const ajouterLigne = () => setLignes((ls) => [...ls, nouvelleLigne()]);
  const retirerLigne = (i) => setLignes((ls) => ls.filter((_, k) => k !== i));

  // ---------- fenêtre d'examen ----------
  function ouvrirNouveau({ date_examen = '', heure_debut = '08:00', heure_fin = '10:00' } = {}) {
    setEditId(null);
    setErreurForm('');
    setRechercheMatiere('');
    setCommun({ date_examen, heure_debut, heure_fin });
    setLignes([nouvelleLigne()]);
    setModal(true);
  }

  function modifier(x) {
    setEditId(x.id);
    setErreurForm('');
    setRechercheMatiere('');
    setCommun({ date_examen: x.date_examen, heure_debut: x.heure_debut, heure_fin: x.heure_fin });
    setLignes([nouvelleLigne({ classe_ids: [x.classe_id], matiere_id: x.matiere_id, enseignant_id: x.enseignant_id })]);
    setModal(true);
  }

  async function envoyer(e) {
    e.preventDefault();
    setOccupe(true);
    setErreurForm('');
    const ligneEnvoi = (l, classeId) => ({
      classe_id: Number(classeId),
      matiere_id: Number(l.matiere_id),
      enseignant_id: infos(l).enseignantId,
    });
    try {
      let texte;
      if (editId) {
        await api.put(`/planning/examens/${editId}`, { ...commun, ...ligneEnvoi(lignes[0], lignes[0].classe_ids[0]) });
        texte = 'Examen modifié. L’EDT est enregistré.';
      } else {
        const examens = lignes.flatMap((ligne) =>
          infos(ligne).classesSelectionnees.map((classe) => ligneEnvoi(ligne, classe.id))
        );
        await api.post(`/planning/edts/${edt.id}/examens/lot`, { ...commun, lignes: examens });
        texte = examens.length > 1 ? `${examens.length} examens ajoutés. L’EDT est enregistré.` : 'Examen ajouté. L’EDT est enregistré.';
      }
      await rechargerExamens();
      setModal(false);
      setLundi(lundiDe(new Date(`${commun.date_examen}T00:00:00`)));
      setMessage({ type: 'ok', texte });
    } catch (err) {
      setErreurForm(texteErreur(err));
    } finally {
      setOccupe(false);
    }
  }

  async function supprimerExamen() {
    setConfirmation({
      title: 'Supprimer cet examen ?',
      message: 'Cet examen sera retiré de l’emploi du temps.',
      onConfirm: async () => {
        setOccupe(true);
        try {
          await api.delete(`/planning/examens/${editId}`);
          await rechargerExamens();
          setModal(false);
          setMessage({ type: 'ok', texte: 'Examen supprimé.' });
        } catch (err) {
          setErreurForm(texteErreur(err));
        } finally {
          setOccupe(false);
        }
      },
    });
  }

  // ---------- fenêtre du nom ----------
  const fenetreNom = nomModal && (
    <div className="pr-fond" onMouseDown={(e) => e.target === e.currentTarget && setNomModal(null)}>
      <form className="pr-form pl-petit" onSubmit={validerNom} role="dialog" aria-modal="true">
        <div className="pr-form-tete">
          <div className="pr-form-identite">
            <span className="pr-form-av" aria-hidden="true">{nomModal.mode === 'creer' ? '+' : 'EDT'}</span>
            <div>
              <h3>{t(nomModal.mode === 'creer' ? 'Nouvel emploi du temps' : 'Modifier l’EDT')}</h3>
            </div>
          </div>
          <button type="button" className="pr-fermer" aria-label={t('Fermer')} onClick={() => setNomModal(null)}>
            ×
          </button>
        </div>

        {nomModal.erreur && <div className="pr-msg err">{nomModal.erreur}</div>}

        <div className="pr-champs">
          {nomModal.mode === 'creer' && (
            <>
              <label className="pr-champ">
                <span>{t('Session')}</span>
                <select
                  value={nomModal.session_id}
                  onChange={(e) => {
                    const v = e.target.value;
                    const s = sessions.find((x) => x.id === Number(v));
                    setNomModal((m) => ({ ...m, session_id: v, nom: m.nomAuto && s ? `EDT ${libSessionDe(s)}` : m.nom }));
                  }}
                >
                  {sessionsDuSemestre.map((s) => (
                    <option key={s.id} value={s.id}>
                      {t(NOMS[s.type] || s.type)} {s.semestre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pr-champ">
                <span>{t('Date de début')}</span>
                <input
                  type="date"
                  min={annee.date_debut}
                  max={ajouterJoursIso(annee.date_fin, -6)}
                  required
                  value={nomModal.date_debut}
                  onChange={(e) => setNomModal({ ...nomModal, date_debut: e.target.value })}
                />
              </label>
              <label className="pr-champ">
                <span>{t('Durée (semaines)')}</span>
                <input
                  type="number"
                  min="1"
                  max={semainesDisponibles(nomModal.date_debut, annee.date_fin)}
                  step="1"
                  required
                  value={nomModal.nb_semaines}
                  onChange={(e) => setNomModal({ ...nomModal, nb_semaines: e.target.value })}
                />
              </label>
            </>
          )}
          {nomModal.mode === 'renommer' && (
            <label className="pr-champ">
              <span>{t('Date de début')}</span>
              <input
                type="date"
                min={annee.date_debut}
                max={ajouterJoursIso(annee.date_fin, -(Number(nomModal.nb_semaines) * 7 - 1))}
                required
                value={nomModal.date_debut}
                onChange={(e) => setNomModal({ ...nomModal, date_debut: e.target.value })}
              />
            </label>
          )}
          <label className="pr-champ">
            <span>{t('Nom de l’EDT')}</span>
            <input
              autoFocus
              value={nomModal.nom}
              placeholder={t('Ex : Examens S1 – L3 ISSI')}
              onChange={(e) => setNomModal({ ...nomModal, nom: e.target.value, nomAuto: false })}
            />
          </label>
        </div>

        <div className="pr-actions">
          <div className="pr-actions-droite">
            <button type="button" className="pr-btn pr-btn-clair" onClick={() => setNomModal(null)}>
              {t('Annuler')}
            </button>
            <button type="submit" className="pr-btn" disabled={occupe}>
              {t(nomModal.mode === 'creer' ? 'Créer et ouvrir' : 'Enregistrer')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  const fenetreConfirmation = confirmation && (
    <ConfirmationDialog
      title={confirmation.title}
      message={confirmation.message}
      onCancel={() => setConfirmation(null)}
      onConfirm={confirmation.onConfirm}
    />
  );

  if (!anneeId) {
    return (
      <div className="pr">
        <div className="pr-msg err">
          {t('Aucune année sélectionnée')}
        </div>
      </div>
    );
  }

  // =====================================================================
  //  VUE 1 : L'HISTORIQUE DES EDT
  // =====================================================================
  if (!edt) {
    return (
      <div className="pr">
        <div className="pr-barre pl-historique-entete">
          <h3 className="pl-titre-liste">{t('Historique des emplois du temps')} · {annee.libelle}</h3>
        </div>

        <div className="pl-historique-outils">
          <div className="pr-recherche-conteneur">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              className="pr-recherche"
              type="search"
              placeholder={t('Rechercher un EDT, une session ou une date…')}
              aria-label={t('Rechercher un emploi du temps')}
              value={rechercheEdt}
              onChange={(e) => setRechercheEdt(e.target.value)}
            />
          </div>
          <div className="pr-outils-tableau" ref={outilsHistoriqueRef}>
            <div className="pr-menu-ancre">
              <button
                type="button"
                className={`pr-outil ${filtresEdtOuverts ? 'actif' : ''}`}
                aria-expanded={filtresEdtOuverts}
                onClick={() => setFiltresEdtOuverts((ouvert) => !ouvert)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M7 12h10m-7 5h4" />
                </svg>
                {t('Filtres')}
                {nombreFiltresEdtActifs > 0 && <span className="pr-compte-filtre">{nombreFiltresEdtActifs}</span>}
              </button>
              {filtresEdtOuverts && (
                <div className="pr-menu-tableau pr-menu-filtres">
                  <b>{t('Filtrer les emplois du temps')}</b>
                  <div className="pr-filtres pl-filtres-historique">
                    <label className="pr-filtre">
                      <span>{t('Type de session')}</span>
                      <select value={filtresEdt.type} onChange={(e) => setFiltresEdt((f) => ({ ...f, type: e.target.value }))}>
                        <option value="">{t('Tous les types')}</option>
                        <option value="normale">{t('Normale')}</option>
                        <option value="rattrapage">{t('Rattrapage')}</option>
                      </select>
                    </label>
                    <label className="pr-filtre">
                      <span>{t('Semestre')}</span>
                      <select value={semestre} onChange={(e) => choisirSemestre(e.target.value)}>
                        {['S1', 'S2'].map((semestre) => (
                          <option key={semestre} value={semestre}>{semestre}</option>
                        ))}
                      </select>
                    </label>
                    <label className="pr-filtre">
                      <span>{t('Période')}</span>
                      <select value={filtresEdt.periode} onChange={(e) => setFiltresEdt((f) => ({ ...f, periode: e.target.value }))}>
                        <option value="">{t('Toutes les périodes')}</option>
                        <option value="encours">{t('En cours')}</option>
                        <option value="avenir">{t('À venir')}</option>
                        <option value="terminee">{t('Terminées')}</option>
                      </select>
                    </label>
                    <label className="pr-filtre">
                      <span>{t('Examens planifiés')}</span>
                      <select value={filtresEdt.examens} onChange={(e) => setFiltresEdt((f) => ({ ...f, examens: e.target.value }))}>
                        <option value="">{t('Avec ou sans examens')}</option>
                        <option value="avec">{t('Avec examens')}</option>
                        <option value="sans">{t('Sans examens')}</option>
                      </select>
                    </label>
                  </div>
                  <div className="pr-menu-bas">
                    <span>{nombreFiltresEdtActifs ? `${nombreFiltresEdtActifs} ${t('filtre(s) actif(s)')}` : t('Aucun filtre actif')}</span>
                    {nombreFiltresEdtActifs > 0 && (
                      <button type="button" onClick={effacerFiltresEdt}>{t('Tout effacer')}</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <button className="pr-btn pr-ajout" onClick={ouvrirCreation} title={t('Nouvel EDT')} aria-label={t('Nouvel EDT')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className="pr-ajout-texte">{t('Nouvel EDT')}</span>
          </button>
        </div>

        {message && (
          <Notification
            key={`${message.type}-${message.texte}`}
            type={message.type}
            message={t(message.texte)}
            onClose={() => setMessage(null)}
          />
        )}

        <div className="pr-tableau">
          {edtsFiltres.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>{t('Nom')}</th>
                <th>{t('Session')}</th>
                <th>{t('Période')}</th>
                <th>{t('Examens')}</th>
                <th aria-label={t('Actions')}></th>
              </tr>
            </thead>
            <tbody>
              {edtsFiltres.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button className="pl-nomlien" onClick={() => ouvrirEdt(e)}>
                      {e.nom}
                    </button>
                  </td>
                  <td>
                    <span className={`pr-badge ${e.type === 'rattrapage' ? 'non' : 'ok'}`}>{t(NOMS[e.type] || e.type)} {e.semestre}</span>
                  </td>
                  <td>{e.date_debut ? `${fd(e.date_debut)} → ${fd(e.date_fin)}` : '—'}</td>
                  <td>{e.nb_examens}</td>
                  <td>
                    <div className="pl-actions-hist">
                      <button
                        type="button"
                        className="pr-ico pr-voir"
                        onClick={() => ouvrirEdt(e)}
                        title={t('Ouvrir l’emploi du temps')}
                        aria-label={`${t('Ouvrir l’emploi du temps')} ${e.nom}`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="pr-ico pr-modifier"
                        onClick={() => ouvrirRenommer(e)}
                        title={t('Modifier')}
                        aria-label={`${t('Modifier')} ${e.nom}`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="pr-ico pr-exporter"
                        onClick={() => exporter(e)}
                        title={t('Télécharger le planning en PDF')}
                        aria-label={`${t('Télécharger')} ${e.nom} ${t('en PDF')}`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 3v12m0 0 5-5m-5 5-5-5" />
                          <path d="M5 17v4h14v-4" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="pr-ico pr-voir"
                        onClick={() => exporter(e, 'print')}
                        title={t('Imprimer le planning')}
                        aria-label={`${t('Imprimer')} ${e.nom}`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                          <path d="M6 14h12v7H6zM18 12h.01" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="pr-ico pr-supprimer"
                        onClick={() => supprimerEdt(e)}
                        title={t('Supprimer')}
                        aria-label={`${t('Supprimer')} ${e.nom}`}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M8 6V4h8v2" />
                          <path d="m19 6-1 14H6L5 6" />
                          <path d="M10 11v5M14 11v5" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
          {!edts.length && (
            <div className="pr-vide">
              <span className="pr-vide-icone" aria-hidden="true">∅</span>
              {t('Aucun emploi du temps pour cette année.')}
            </div>
          )}
          {edts.length > 0 && !edtsFiltres.length && (
            <div className="pr-vide pl-historique-vide">
              <span className="pr-vide-icone" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
              </span>
              {t('Aucun EDT ne correspond à la recherche ou aux filtres.')}
              <button type="button" onClick={effacerFiltresEdt}>{t('Effacer la recherche et les filtres')}</button>
            </div>
          )}
        </div>

        {fenetreNom}
        {fenetreConfirmation}
      </div>
    );
  }

  // =====================================================================
  //  VUE 2 : LE TABLEAU D'UN EDT
  // =====================================================================
  const dimanche = iso(ajouterJours(lundi, 6));
  const debutPeriode = edt.date_debut;
  const finPeriode = edt.date_fin;
  const premierLundi = lundiDe(new Date(`${debutPeriode}T00:00:00`));
  const dernierLundi = lundiDe(new Date(`${finPeriode}T00:00:00`));
  const nombreVues = Math.floor(
    (Date.parse(`${iso(dernierLundi)}T00:00:00Z`) - Date.parse(`${iso(premierLundi)}T00:00:00Z`)) / (7 * 86400000)
  ) + 1;
  const auj = iso(new Date());
  const debutAujourdhui = auj < debutPeriode ? debutPeriode : auj > finPeriode ? finPeriode : auj;
  const semainesDepuisDebut = Math.floor(
    (Date.parse(`${iso(lundi)}T00:00:00Z`) - Date.parse(`${iso(premierLundi)}T00:00:00Z`)) / (7 * 86400000)
  );
  const numeroSemaine = semainesDepuisDebut + 1;
  const dateSemaineInitiale = iso(lundi) < debutPeriode ? debutPeriode : iso(lundi);
  const visibles = examens.filter((x) => !classeFiltre || String(x.classe_id) === classeFiltre);
  const dansSemaine = visibles.filter((x) => x.date_examen >= iso(lundi) && x.date_examen <= dimanche);
  const dimancheDansPeriode = dimanche >= debutPeriode && dimanche <= finPeriode;
  const nbJours = dimancheDansPeriode || dansSemaine.some((x) => x.date_examen === dimanche) ? 7 : 6;
  const jours = Array.from({ length: nbJours }, (_, i) => ajouterJours(lundi, i));

  // lignes : les créneaux habituels + ceux des examens de la semaine
  const cles = new Set(CRENEAUX.map(([d, f]) => `${d}|${f}`));
  dansSemaine.forEach((x) => cles.add(`${x.heure_debut}|${x.heure_fin}`));
  const creneaux = [...cles]
    .map((k) => k.split('|'))
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  const libSemaine = `${lundi.toLocaleDateString(locale, { day: 'numeric', month: 'long' })} – ${ajouterJours(lundi, 6).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}`;

  return (
    <div className="pr">
      {/* ---------- en-tête de l'EDT ---------- */}
      <div className="pl-retour-ligne">
        <button type="button" className="pr-pilule pr-modifier" onClick={retourHistorique}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
            <path d="M20 12H9" />
          </svg>
          {t('Retour')}
        </button>
      </div>
      <div className="pl-entete">
        <div className="pl-nom">
          <div className="pl-titre-edt">
            <h3>{edt.nom}</h3>
            <button
              type="button"
              className="pr-ico pr-modifier pl-renommer-edt"
              onClick={() => ouvrirRenommer(edt)}
              title={t('Renommer')}
              aria-label={`${t('Renommer')} ${edt.nom}`}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* ---------- barre du tableau ---------- */}
      <div className="pr-barre">
        <label className="pr-champ pl-filtre">
          <select value={classeFiltre} onChange={(e) => setClasseFiltre(e.target.value)} aria-label={t('Classe')}>
            <option value="">{t('Toutes les classes')}</option>
            {classesSansDoublons(options.classes, classeFiltre).map((c) => (
              <option key={c.id} value={c.id}>
                {nomClasse(c)}{c.groupe ? ` · ${c.groupe}` : ''}
              </option>
            ))}
          </select>
        </label>

        <div className="edt-nav">
          <button type="button" onClick={() => setLundi(ajouterJours(lundi, -7))} aria-label={t('Semaine précédente')} disabled={iso(lundi) <= iso(premierLundi)}>
            ‹
          </button>
          <b>{libSemaine}</b>
          <small className="edt-compteur-semaine">{t('Vue')} {numeroSemaine} / {nombreVues}</small>
          <button type="button" onClick={() => setLundi(ajouterJours(lundi, 7))} aria-label={t('Semaine suivante')} disabled={iso(lundi) >= iso(dernierLundi)}>
            ›
          </button>
          <button type="button" className="edt-auj" onClick={() => setLundi(lundiDe(new Date(`${debutAujourdhui}T00:00:00`)))}>
            {t('Aujourd’hui')}
          </button>
        </div>

        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="pr-ico pr-exporter"
          onClick={() => exporter(edt)}
          title={t('Télécharger le planning en PDF')}
          aria-label={`${t('Télécharger')} ${edt.nom} ${t('en PDF')}`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m0 0 5-5m-5 5-5-5" />
            <path d="M5 17v4h14v-4" />
          </svg>
        </button>
        <button
          type="button"
          className="pr-ico pr-voir"
          onClick={() => exporter(edt, 'print')}
          title={t('Imprimer le planning')}
          aria-label={`${t('Imprimer')} ${edt.nom}`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <path d="M6 14h12v7H6zM18 12h.01" />
          </svg>
        </button>
        <button className="pr-btn pl-nouvel-examen" onClick={() => ouvrirNouveau({ date_examen: dateSemaineInitiale })}>
          <span className="pr-plus" aria-hidden="true">+</span>
          {t('Nouvel examen')}
        </button>
      </div>

      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={t(message.texte)}
          onClose={() => setMessage(null)}
        />
      )}

      {/* ---------- tableau de l'emploi du temps ---------- */}
      <div className="edt-cadre">
        <table className="edt-table">
          <thead>
            <tr>
              <th className="edt-coin">{t('Horaire')}</th>
              {jours.map((j, i) => (
                <th key={iso(j)} className={iso(j) === auj ? 'auj' : ''}>
                  {t(JOURS[i])}
                  <span>{j.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {creneaux.map(([d, f]) => (
              <tr key={`${d}-${f}`}>
                <th scope="row" className="edt-horaire">
                  {d}
                  <span>{f}</span>
                </th>
                {jours.map((j) => {
                  const cle = iso(j);
                  const horsPeriode = cle < debutPeriode || cle > finPeriode;
                  const dedans = regrouperExamens(dansSemaine.filter(
                    (x) => x.date_examen === cle && x.heure_debut === d && x.heure_fin === f
                  ));
                  return (
                    <td
                      key={cle}
                      className={`edt-case ${cle === auj ? 'auj' : ''} ${horsPeriode ? 'hors-periode' : ''}`}
                      tabIndex={horsPeriode ? -1 : 0}
                      aria-disabled={horsPeriode}
                      title={t(horsPeriode ? 'En dehors de la période de cet EDT' : 'Ajouter un examen')}
                      onClick={() => !horsPeriode && ouvrirNouveau({ date_examen: cle, heure_debut: d, heure_fin: f })}
                      onKeyDown={(e) => e.key === 'Enter' && !horsPeriode && ouvrirNouveau({ date_examen: cle, heure_debut: d, heure_fin: f })}
                    >
                      {dedans.map((x) => {
                        const c = COULEURS[x.matiere_id % COULEURS.length];
                        return (
                          <button
                            key={x.id}
                            type="button"
                            className="edt-exam"
                            style={{ background: c.fond, borderLeftColor: c.trait, color: c.texte }}
                            onClick={(e) => {
                              e.stopPropagation();
                              modifier(x);
                            }}
                          >
                            <b>{nomClasses(x.classes)}</b>
                            <span className="edt-exam-matiere">
                              {x.matiere}
                              <small className="edt-exam-duree">({dureeExamen(x.heure_debut, x.heure_fin)})</small>
                            </span>
                            <small>{nomEnseignant(x)}</small>
                          </button>
                        );
                      })}
                      {!dedans.length && !horsPeriode && <span className="edt-plus" aria-hidden="true">+</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ---------- fenêtre : ajouter ou modifier un examen ---------- */}
      {modal && (
        <div className="pr-fond" onMouseDown={(e) => e.target === e.currentTarget && setModal(false)}>
          <form className="pr-form pl-modal" onSubmit={envoyer} role="dialog" aria-modal="true">
            <div className="pr-form-tete">
              <div className="pr-form-identite">
                <span className="pr-form-av" aria-hidden="true">{editId ? 'EX' : '+'}</span>
                <div>
                  <h3>{t(editId ? 'Modifier l’examen' : 'Nouvel examen')}</h3>
                  <p>
                    {edt.nom}
                  </p>
                </div>
              </div>
              <button type="button" className="pr-fermer" aria-label={t('Fermer')} onClick={() => setModal(false)}>
                ×
              </button>
            </div>

            {erreurForm && <div className="pr-msg err">{erreurForm}</div>}

            {/* horaire commun à toutes les classes */}
            <div className="pr-champs">
              <label className="pr-champ">
                <span>{t('Date')}</span>
                <input
                  type="date"
                  min={edt.date_debut}
                  max={edt.date_fin}
                  value={commun.date_examen}
                  onChange={(e) => setCommun({ ...commun, date_examen: e.target.value })}
                />
              </label>
              <label className="pr-champ">
                <span>{t('Heure de début')}</span>
                <input type="time" value={commun.heure_debut} onChange={(e) => setCommun({ ...commun, heure_debut: e.target.value })} />
              </label>
              <label className="pr-champ">
                <span>{t('Heure de fin')}</span>
                <input type="time" value={commun.heure_fin} onChange={(e) => setCommun({ ...commun, heure_fin: e.target.value })} />
              </label>
            </div>

            {/* une carte par classe */}
            {lignes.map((l, i) => {
              const inf = infos(l);
              const selectionnees = l.classe_ids.map(Number);
              const utiliseesAilleurs = new Set(
                lignes.flatMap((autre, index) => index === i ? [] : autre.classe_ids.map(Number))
              );
              const disponibles = inf.classes.filter((c) => !utiliseesAilleurs.has(c.id));
              const toutesSelectionnees = disponibles.length > 0 && disponibles.every((c) => selectionnees.includes(c.id));
              const totalAilleurs = nombreClassesSelectionnees - selectionnees.length;
              const optionsClasses = [];
              const classesL1 = inf.classes.filter((classe) =>
                classe.niveau === 'L1' && estParcoursL1Commun(classe.parcours));
              if (classesL1.length) {
                optionsClasses.push({ cle: 'L1', libelle: 'L1 PRO/ISSI', classes: classesL1 });
              }
              const autresClasses = new Map();
              inf.classes.filter((classe) =>
                classe.niveau !== 'L1' || !estParcoursL1Commun(classe.parcours)).forEach((classe) => {
                const parcours = libelleParcours(classe.parcours);
                const cle = `${classe.niveau}|${parcours.toUpperCase()}`;
                if (!autresClasses.has(cle)) {
                  autresClasses.set(cle, {
                    cle,
                    libelle: `${classe.niveau} ${parcours}`,
                    classes: [],
                  });
                }
                autresClasses.get(cle).classes.push(classe);
              });
              optionsClasses.push(...autresClasses.values());
              const termeMatiere = rechercheMatiere.trim().toLocaleLowerCase(locale);
              const matieresAffichees = inf.matieres.filter((matiere) =>
                matiere.intitule.toLocaleLowerCase(locale).includes(termeMatiere)
              );
              const matiereChoisie = inf.matieres.find((matiere) => Number(matiere.id) === Number(l.matiere_id));
              return (
                <div key={l.cle} className="pl-ligne">
                  <div className="pl-ligne-tete">
                    <b>{t(editId ? 'Examen' : 'Matière')} {editId ? '' : i + 1}</b>
                    {lignes.length > 1 && !editId && (
                      <button type="button" className="pl-retirer" onClick={() => retirerLigne(i)} aria-label={t('Retirer cette matière')}>
                        ×
                      </button>
                    )}
                    {fenetreConfirmation}
                  </div>

                  <div className="pr-champs">
                    <label className="pr-champ pl-champ-matiere">
                      <span>{t('Matière')}</span>
                      <details
                        className="pl-matiere-dropdown"
                        name="planning-matiere"
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.currentTarget.open = false;
                            event.currentTarget.querySelector('summary')?.focus();
                          }
                        }}
                      >
                        <summary className="pl-matiere-summary">
                          <span className={matiereChoisie ? '' : 'pl-matiere-placeholder'}>
                            {matiereChoisie?.intitule || t('Choisir la matière…')}
                          </span>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m7 10 5 5 5-5" />
                          </svg>
                        </summary>
                        <div className="pl-matiere-menu">
                          <label className="pl-matiere-recherche">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                              <circle cx="11" cy="11" r="7" />
                              <path d="m20 20-3.5-3.5" />
                            </svg>
                            <input
                              type="search"
                              aria-label={t('Rechercher…')}
                              placeholder={t('Rechercher…')}
                              value={rechercheMatiere}
                              onChange={(event) => setRechercheMatiere(event.target.value)}
                            />
                          </label>
                          <div className="pl-matiere-options" role="listbox" aria-label={t('Matière')}>
                            {matieresAffichees.length ? matieresAffichees.map((m) => {
                              const classesCompatibles = nomClasses(classesPourMatiere(m));
                              const selectionnee = Number(m.id) === Number(l.matiere_id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selectionnee}
                                  className={`pl-matiere-option ${selectionnee ? 'selectionnee' : ''}`}
                                  onClick={(event) => {
                                    choisirMatiere(i, String(m.id));
                                    setRechercheMatiere('');
                                    event.currentTarget.closest('details').open = false;
                                  }}
                                >
                                  <span className="pl-matiere-option-titre">{m.intitule}</span>
                                  {classesCompatibles && <small>{classesCompatibles}</small>}
                                </button>
                              );
                            }) : (
                              <p className="pl-matiere-vide" role="status">
                                {t('Aucun résultat pour ces filtres ou cette recherche.')}
                              </p>
                            )}
                          </div>
                        </div>
                      </details>
                    </label>

                    <div className="pr-champ">
                      <span>{t('Classe')}</span>
                      <details className="pl-classes-dropdown">
                        <summary className="pl-classes-summary">
                          {!inf.matiere
                            ? t('Choisir d’abord une matière')
                            : selectionnees.length
                              ? `${selectionnees.length} ${t('classe(s) sélectionnée(s)')}`
                              : inf.classes.length
                                ? t('Choisir les classes…')
                                : t('Aucune classe compatible avec cette matière et cette session')}
                        </summary>
                        <div className="pl-choix-classes">
                        <label className="pl-case-classe pl-toutes-classes">
                          <input
                            type="checkbox"
                            checked={toutesSelectionnees}
                            disabled={!inf.matiere || !disponibles.length || totalAilleurs + disponibles.length > 30}
                            onChange={(e) => choisirClasses(i, e.target.checked ? disponibles.map((c) => c.id) : [])}
                          />
                          <span>{t('Toutes les classes')}</span>
                        </label>
                        {!inf.matiere && <small>{t('Choisir d’abord une matière')}</small>}
                        {inf.matiere && !inf.classes.length && <small>{t('Aucune classe compatible avec cette matière et cette session')}</small>}
                        {optionsClasses.map(({ cle, libelle, classes }) => {
                          const ids = classes.map((classe) => classe.id);
                          const idsSelectionnes = editId
                            ? ids.filter((id) => selectionnees.includes(id))
                            : ids;
                          const cochee = editId
                            ? idsSelectionnes.length > 0
                            : ids.every((id) => selectionnees.includes(id));
                          const prise = classes.some((classe) => utiliseesAilleurs.has(classe.id));
                          return (
                            <label key={cle} className="pl-case-classe">
                              <input
                                type="checkbox"
                                checked={cochee}
                                disabled={prise || (!cochee && totalAilleurs + ids.length > 30)}
                                onChange={(e) => {
                                  if (editId) {
                                    choisirClasses(i, e.target.checked
                                      ? [idsSelectionnes[0] || ids[0]]
                                      : selectionnees.filter((id) => !ids.includes(id)));
                                    return;
                                  }
                                  choisirClasses(i, e.target.checked
                                    ? [...selectionnees, ...ids]
                                    : selectionnees.filter((id) => !ids.includes(id)));
                                }}
                              />
                              <span>{libelle}</span>
                            </label>
                          );
                        })}
                        </div>
                      </details>
                    </div>
                  </div>

                  <div className="pl-auto">
                    <div className="pl-bloc">
                      <span className="pl-titre">{t('Enseignant')}</span>
                      {inf.matiere && inf.enseignants.length === 1 && <b>{inf.enseignants[0].nom}</b>}
                      {inf.matiere && inf.enseignants.length > 1 && (
                        <select className="pl-select" value={l.enseignant_id} onChange={(e) => majLigne(i, { enseignant_id: e.target.value })}>
                          <option value="">{t('Choisir l’enseignant…')}</option>
                          {inf.enseignants.map((en) => (
                            <option key={en.id} value={en.id}>
                              {en.nom}
                            </option>
                          ))}
                        </select>
                      )}
                      {inf.matiere && inf.enseignants.length === 0 && (
                        <span className="pr-badge non">{t('Aucun enseignant associé.')}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {!editId && (
              <button type="button" className="pl-ajouter" onClick={ajouterLigne} disabled={nombreClassesSelectionnees >= Math.min(30, options.classes.length)}>
                + {t('Ajouter une autre matière')}
              </button>
            )}

            <div className="pr-actions pl-actions">
              {editId && (
                <button type="button" className="pr-btn-suppr" onClick={supprimerExamen} disabled={occupe}>
                  {t('Supprimer')}
                </button>
              )}
              <div className="pr-actions-droite">
                <button type="button" className="pr-btn pr-btn-clair" onClick={() => setModal(false)}>
                  {t('Annuler')}
                </button>
                <button type="submit" className="pr-btn" disabled={!peutEnvoyer || occupe}>
                  {occupe
                    ? t('Enregistrement…')
                    : editId
                      ? t('Enregistrer')
                      : nombreClassesSelectionnees > 1
                        ? `${t('Ajouter les')} ${nombreClassesSelectionnees} ${t('examens')}`
                        : t('Ajouter')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {fenetreNom}
    </div>
  );
}