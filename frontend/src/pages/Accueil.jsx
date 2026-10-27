import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useAnnee } from '../context/AnneeContext';
import { Icone } from '../components/Layout';
import Notification from '../components/Notification';
import { useLanguage } from '../context/LanguageContext';
import { libelleParcoursNiveau } from '../constantes';
import usePersistedState from '../usePersistedState';
import './Accueil.css';

const GraphiqueDashboard = lazy(() => import('../components/GraphiqueDashboard'));

/* ---------- Styles de l'accueil administrateur (intégrés à ce fichier) ---------- */

const STYLES = `
.dz { --c: #23935d; --c-fonce: #17714a; --c-clair: #e4f4eb; --txt: #1b1d3a; --mute: #838b86; display: flex; flex-direction: column; gap: 16px; }

.dz-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.dz-head p { margin: 0; color: var(--mute); }
.dz-head > div { display: flex; gap: 10px; }

.dz-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 42px; padding: 0 20px; border-radius: 999px; font: inherit; font-weight: 500; cursor: pointer;
  border: 1.5px solid #155b3b; background: #f1f4f9; color: #155b3b;
}
.dz-btn svg { width: 16px; height: 16px; }
.dz-btn.plein { background: #155b3b; border-color: #155b3b; color: #f1f4f9; }
.dz-btn.clair { background: rgba(255, 255, 255, 0.16); border-color: rgba(241, 244, 249, 0.4); color: #f1f4f9; }
.dz-btn.enroler { border: 1px solid #397453; }
.dz-btn:hover { filter: brightness(1.06); }
.dz-btn:focus-visible, .dz-stat button:focus-visible { outline: 2px solid var(--c-fonce); outline-offset: 2px; }

.dz-card, .dz-stat { background: #f1f4f9; border-radius: 22px; padding: 18px 20px; box-shadow: 0 10px 30px rgba(31, 138, 87, 0.1); min-width: 0; }
.dz-card h4, .dz-stat h4 { margin: 0 0 12px; font-size: 16px; font-weight: 500; }

.dz-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.dz-stat header { display: flex; justify-content: space-between; align-items: flex-start; }
.dz-stat button {
  width: 34px; height: 34px; border-radius: 50%; border: 1.5px solid var(--c-clair);
  background: #f1f4f9; color: var(--txt); font-size: 16px; cursor: pointer;
}
.dz-stat b { display: block; font-size: 44px; font-weight: 500; line-height: 1.1; margin: 4px 0 8px; }
.dz-stat small { color: var(--mute); font-size: 13px; }
.dz-stat.vedette { background: linear-gradient(145deg, var(--c) 0%, var(--c-fonce) 100%); color: #f1f4f9; }
.dz-stat.vedette small { color: rgba(241, 244, 249, 0.8); }
.dz-stat.vedette button { background: #f1f4f9; color: #155b3b; border-color: #f1f4f9; }

.dz-grid {
  display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px;
  grid-template-areas: 'a a a a a a t t t t t t' 'e e e e e e l l l v v v';
}
.dz-card.a { grid-area: a; } .dz-card.l { grid-area: l; }
.dz-card.t { grid-area: t; } .dz-card.v { grid-area: v; }
.dz-card.e { grid-area: e; }

.dz-chart-semaine { width: 100%; height: 180px; min-width: 0; }
.dz-chart-entete { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.dz-chart-titre { display: flex; align-items: center; gap: 9px; min-width: 0; }
.dz-chart-entete h4 { margin: 0; }
.dz-chart-icone { display: grid; width: 30px; height: 30px; flex: none; place-items: center; border-radius: 50%; background: #e4f4eb; color: #176c45; }
.dz-chart-icone svg { width: 15px; height: 15px; }
.dz-periodes { display: inline-flex; flex: none; gap: 2px; padding: 3px; border: 1px solid #e1e9e4; border-radius: 999px; background: #f6f8f7; }
.dz-periodes button { min-height: 30px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: #6c7f75; font: inherit; font-size: 11px; cursor: pointer; }
.dz-periodes button[aria-pressed='true'] { background: #168653; color: #fff; box-shadow: 0 1px 3px rgba(24, 60, 38, 0.12); font-weight: 650; }
.dz-periodes button:focus-visible { outline: 2px solid #176c45; outline-offset: 1px; }
.dz-card.a { min-width: 0; }
.dz-chart-tooltip { padding: 8px 10px; border: 1px solid #e4e9e6; border-radius: 7px; background: #f1f4f9; font-size: 12px; box-shadow: 0 4px 12px rgba(31, 138, 87, 0.1); }
.dz-chart-tooltip b { color: var(--txt); }
.dz-chart-tooltip p { margin: 3px 0 0; color: var(--mute); }

.dz-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.dz-list li { display: flex; align-items: center; gap: 12px; }
.dz-list li > div { flex: 1; min-width: 0; }
.dz-list b { display: block; font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dz-list small { color: var(--mute); font-size: 12px; }
.dz-card.l,
.dz-card.v { padding: 15px; }
.dz-card.l { display: flex; flex-direction: column; min-height: 100%; }
.dz-card.l h4,
.dz-card.v h4 { margin-bottom: 8px; font-size: 14px; }
.dz-agenda { display: grid; gap: 2px; }
.dz-agenda-ligne {
  display: grid; grid-template-columns: 40px minmax(0, 1fr); align-items: center; gap: 8px;
  padding: 6px 0; border-bottom: 1px solid #edf1ee;
}
.dz-agenda-ligne:last-child { border-bottom: 0; }
.dz-agenda-date {
  display: flex; min-height: 40px; flex-direction: column; align-items: center; justify-content: center;
  border-radius: 10px; background: var(--c-clair); color: var(--c-fonce);
}
.dz-agenda-date b { font-size: 14px; line-height: 1; }
.dz-agenda-date small { margin-top: 3px; color: inherit; font-size: 8px; text-transform: uppercase; }
.dz-agenda-detail { min-width: 0; }
.dz-agenda-detail b {
  display: block; overflow: hidden; font-size: 11px; font-weight: 650; text-overflow: ellipsis; white-space: nowrap;
}
.dz-agenda-detail small {
  display: block; margin-top: 3px; overflow: hidden; color: var(--mute); font-size: 9px;
  text-overflow: ellipsis; white-space: nowrap;
}
.dz-agenda-vide { padding: 14px 0; color: var(--mute); font-size: 12px; }
.dz-agenda-pied { display: flex; justify-content: center; margin-top: auto; padding-top: 12px; }
.dz-agenda-pied button {
  padding: 6px 10px; border: 1px solid #dce7df; border-radius: 14px; background: transparent;
  color: var(--c-fonce); font: inherit; font-size: 10px; font-weight: 650; cursor: pointer;
}
.dz-agenda-pied button:hover { background: var(--c-clair); }
.dz .av { display: grid; place-items: center; width: 46px; height: 46px; flex: none; border-radius: 50%; font-size: 14px; font-weight: 700; }
.dz .av.c1 { background: #a95720; color: #f1f4f9; }
.dz .av.c2 { background: #405da8; color: #f1f4f9; }
.dz .av.c3 { background: #a74470; color: #f1f4f9; }
.dz .av.c4 { background: #28734b; color: #f1f4f9; }
.dz .av.c5 { background: #7048a1; color: #f1f4f9; }
.dz .av.c6 { background: #8a6b12; color: #f1f4f9; }
.dz-ico { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; flex: none; }
.dz-ico svg { width: 17px; height: 17px; }
.dz-ico.t0 { background: #e4f4eb; color: #17714a; }
.dz-ico.t1 { background: #fff3e2; color: #e0861f; }
.dz-ico.t2 { background: #f5ecff; color: #a05be8; }
.dz-ico.t3 { background: #ffeaf8; color: #d44bb4; }
.dz-tag { padding: 3px 10px; border-radius: 999px; font-size: 11.5px; background: #e6f7ef; color: #0b6b4c; }

.dz-arcbox { position: relative; display: flex; justify-content: center; align-items: center; width: 144px; height: 144px; margin: 0 auto; flex: none; }
.dz-arc { width: 144px; max-width: 144px; height: 144px; }
.dz-donut-compact { width: 56px; height: 56px; flex: none; }
.dz-arcbox > div { position: absolute; left: 50%; top: 50%; width: 86px; transform: translate(-50%, -50%); text-align: center; pointer-events: none; }
.dz-arcbox b { display: block; font-size: 27px; font-weight: 600; line-height: 1.1; }
.dz-arcbox small { color: var(--mute); font-size: 11px; }
.dz-jauge-conteneur { position: relative; width: min(240px, 100%); height: 150px; margin: 0 auto -5px; }
.dz .dz-jauge-traits { display: block; width: 100%; height: 100%; max-width: none; overflow: visible; }
.dz-jauge-trait { stroke: #dce9df; stroke-width: 4; stroke-linecap: round; }
.dz-jauge-trait.actif { stroke: #4a9e68; }
.dz-jauge-valeur { position: absolute; top: 73%; left: 50%; transform: translate(-50%, -50%); color: #263a2e; font-size: 27px; font-weight: 600; line-height: 1; white-space: nowrap; }
.dz-presence-total { color: #839087; font-size: 12px; line-height: 1.45; text-align: center; }
.dz-leg { display: grid; gap: 7px; margin: 0; font-size: 12px; color: var(--mute); }
.dz-leg-item, .dz-leg-libelle { display: flex; align-items: center; }
.dz-leg-item { justify-content: space-between; gap: 8px; min-width: 0; }
.dz-leg-libelle { gap: 7px; min-width: 0; }
.dz-leg-item b { color: var(--txt); font-size: 12px; font-weight: 600; }
.dz-leg i { display: inline-block; flex: none; width: 9px; height: 9px; border-radius: 50%; }
.dz-leg i.a { background: var(--c); } .dz-leg i.b { background: #e6e7f2; }

.dz-card.v {
  display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 12px;
  border: 1px solid #e4ebe6; background: #fff; color: #263a2e;
  box-shadow: 0 8px 24px rgba(31, 138, 87, 0.08);
}
.dz-card.v h4 { align-self: stretch; margin: 0; text-align: center; }
.dz-card.v .dz-btn.clair {
  width: min(100%, 190px); height: 42px; margin-top: 2px;
  border: 0; border-radius: 14px; background: #17714a; color: #fff;
  box-shadow: 0 3px 8px rgba(35, 147, 93, 0.24);
}
.dz-card.v .dz-btn.clair:hover { background: #105b3b; filter: none; }
.dz-card.e { grid-area: e; padding: 0; overflow: hidden; }
.dz-enrolement-entete { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px 15px 10px; }
.dz-enrolement-entete h4 { margin: 0; }
.dz-enrolement-entete p { margin: 4px 0 0; color: var(--mute); font-size: 11px; }
.dz-enrolement-action { min-height: 34px; padding: 0 11px; border: 1px solid #176c45; border-radius: 10px; background: #fff; color: #176c45; font: inherit; font-size: 11px; font-weight: 650; cursor: pointer; }
.dz-enrolement-action:hover { background: #f1f7f3; }
.dz-enrolement-action:focus-visible { outline: 2px solid #176c45; outline-offset: 1px; }
.dz-enrolement-tableau { width: 100%; max-height: 340px; overflow-y: auto; overflow-x: hidden; }
.dz-enrolement-table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; text-align: left; }
.dz-enrolement-table th { position: sticky; top: 0; z-index: 1; padding: 8px 7px; background: #f7f9f8; color: #748178; font-size: 9px; font-weight: 650; }
.dz-enrolement-table td { padding: 8px 7px; border-top: 1px solid #edf1ee; vertical-align: middle; }
.dz-enrolement-table th:first-child,
.dz-enrolement-table td:first-child { width: 27%; }
.dz-enrolement-table th:first-child { padding-left: 15px; }
.dz-enrolement-table td:first-child .dz-classe-nom { padding-left: 14px; }
.dz-enrolement-table th:nth-child(2),
.dz-enrolement-table td:nth-child(2) { width: 39%; }
.dz-enrolement-table th:nth-child(3),
.dz-enrolement-table td:nth-child(3) { width: 25%; }
.dz-enrolement-table th:last-child,
.dz-enrolement-table td:last-child { width: 42px; }
.dz-enrolement-table tbody tr:hover { background: #fafcfb; }
.dz-classe-nom { display: flex; flex-direction: column; gap: 3px; min-width: 110px; padding-left: 6px; }
.dz-classe-nom b { color: #263a2e; font-size: 10px; font-weight: 650; overflow-wrap: anywhere; }
.dz-classe-nom small { color: var(--mute); font-size: 9px; }
.dz-classe-progression { display: grid; grid-template-columns: 31px minmax(0, 1fr); align-items: center; gap: 5px; min-width: 0; }
.dz-classe-progression strong { font-size: 10px; font-weight: 600; }
.dz-progression-piste { height: 6px; overflow: hidden; border-radius: 99px; background: #e6ebe8; }
.dz-progression-piste span { display: block; height: 100%; border-radius: inherit; background: #00a9d6; transition: width 180ms ease; }
.dz-progression-piste span.en-cours { background: #f2a900; }
.dz-progression-piste span.complet { background: #08a86b; }
.dz-statut { display: inline-flex; align-items: center; min-height: 20px; padding: 0 5px; border-radius: 6px; font-size: 8px; font-weight: 650; white-space: nowrap; }
.dz-statut.en-cours { background: #e3f7fb; color: #007b99; }
.dz-statut.a-faire { background: #fff3d9; color: #9b6700; }
.dz-statut.complet { background: #dcf7e8; color: #0b7b50; }
.dz-statut.vide { background: #eef1ef; color: #67746c; }
.dz-enrolement-ouvrir { display: grid; width: 32px; height: 32px; place-items: center; padding: 0; border: 1px solid #dce8df; border-radius: 8px; background: #fff; color: #28754b; cursor: pointer; transition: background 120ms ease, border-color 120ms ease, transform 120ms ease; }
.dz-enrolement-ouvrir svg { width: 16px; height: 16px; }
.dz-enrolement-ouvrir:hover { background: #e9f4ed; }
.dz-enrolement-ouvrir:active { transform: scale(0.96); }
.dz-enrolement-ouvrir:focus-visible { outline: 2px solid #176c45; outline-offset: 2px; }
.dz-enrolement-vide { padding: 18px 20px; color: var(--mute); font-size: 12px; }
html[data-theme='dark'] .app2 main .dz-enrolement-table th { background: #202f27; color: #a0b0a6; }
html[data-theme='dark'] .app2 main .dz-enrolement-table td { border-color: #34483a; color: #cbd5ce; }
html[data-theme='dark'] .app2 main .dz-enrolement-table tbody tr:hover { background: #202f27; }
html[data-theme='dark'] .app2 main .dz-periodes { border-color: #3a4d41; background: #19251f; }
html[data-theme='dark'] .app2 main .dz-periodes button { color: #aebbb2; }
html[data-theme='dark'] .app2 main .dz-periodes button[aria-pressed='true'] { background: #32885a; color: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28); }
html[data-theme='dark'] .app2 main .dz-periodes button:focus-visible { outline-color: #8bd4a8; }
html[data-theme='dark'] .app2 main .dz-classe-nom b,
html[data-theme='dark'] .app2 main .dz-classe-progression strong { color: #cbd5ce; }
html[data-theme='dark'] .app2 main .dz-enrolement-action,
html[data-theme='dark'] .app2 main .dz-enrolement-ouvrir { background: #202f27; color: #a8d8b6; border-color: #405448; }
html[data-theme='dark'] .app2 main .dz-agenda-ligne { border-color: #34483a; }
html[data-theme='dark'] .app2 main .dz-agenda-date { background: #263c2e; color: #a8d8b6; }
html[data-theme='dark'] .app2 main .dz-agenda-pied button { border-color: #405448; color: #a8d8b6; }
html[data-theme='dark'] .app2 main .dz-progression-piste { background: #34443a; }
html[data-theme='dark'] .app2 main .dz-statut.en-cours { background: #1e4148; color: #92dceb; }
html[data-theme='dark'] .app2 main .dz-statut.a-faire { background: #483b20; color: #f2d18a; }
html[data-theme='dark'] .app2 main .dz-statut.complet { background: #1f4634; color: #a8dfbd; }
html[data-theme='dark'] .app2 main .dz-statut.vide { background: #28352d; color: #aab8af; }

@media (max-width: 1100px) {
  .dz-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dz-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-areas: 'a a' 't t' 'e e' 'l v'; }
}
@media (max-width: 640px) {
  .dz-stats { grid-template-columns: 1fr; }
  .dz-grid { grid-template-columns: 1fr; grid-template-areas: 'a' 't' 'e' 'l' 'v'; }
  .dz-chart-entete { align-items: flex-start; flex-direction: column; }
  .dz-enrolement-entete { align-items: flex-start; flex-direction: column; }
  .dz-card.e { max-width: 100%; }
  .dz-card.v { align-self: start; height: fit-content; min-height: 0; padding: 18px; gap: 12px; }
  .dz-card.v .dz-jauge-conteneur { margin-bottom: -4px; }
  .dz-card.v .dz-btn { width: 100%; min-height: 42px; }
}
`;

/* ---------- Petits éléments d'affichage ---------- */

function Avatar({ nom, couleur }) {
  const initiales = (nom || '?')
    .trim()
    .split(/\s+/)
    .map((m) => m[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return <span className={`av lg ${couleur}`}>{initiales}</span>;
}

function couleurInitiale(nom) {
  const somme = Array.from(nom || '').reduce((total, caractere) => total + caractere.codePointAt(0), 0);
  return `c${(somme % 6) + 1}`;
}

function Tuiles({ items }) {
  const { t } = useLanguage();
  return (
    <div className="tiles">
      {items.map(([valeur, libelle, icone]) => (
        <div className="tile" key={libelle}>
          <div className="scolarite-tuile-entete">
            <span>{t(libelle)}</span>
            <span className="scolarite-tuile-icone" aria-hidden="true"><Icone nom={icone} /></span>
          </div>
          <b>{valeur}</b>
          <small>{t('Pour la session sélectionnée')}</small>
        </div>
      ))}
    </div>
  );
}

/* ---------- Dates et phases ---------- */

const aujourdhui = () => new Date().toLocaleDateString('sv-SE');

function libelleDate(date, language = 'fr', t = (value) => value) {
  const demain = new Date(Date.now() + 86400000).toLocaleDateString('sv-SE');
  if (date === aujourdhui()) return t("Aujourd'hui");
  if (date === demain) return t('Demain');
  const locale = { fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language];
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/* ---------- Colonne de droite (scolarité) ---------- */

function Aside({ titre, libelle, grand, pctLibelle, pct, lignes, actions }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  return (
    <aside className="rc scolarite-aside">
      <div className="panel">
        <h3>{t(titre)}</h3>
        <div className="wc">
          <div>
            <small>{t(libelle)}</small>
            <b>{grand}</b>
          </div>
        </div>
        <div className="wc">
          <div>
            <small>{t(pctLibelle)}</small>
            <b>{pct} %</b>
          </div>
          <Suspense fallback={<span className="dz-donut-compact" aria-hidden="true" />}>
            <GraphiqueDashboard type="donut" pct={pct} compact />
          </Suspense>
        </div>
        <div className="rws">
          {lignes.map(([l, v]) => (
            <div key={l}>
              <span>{t(l)}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="list">
        {actions.map(([chemin, texte, icone]) => (
          <button key={chemin} className="row" onClick={() => navigate(chemin)}>
            <Icone nom={icone} />
            {t(texte)}
          </button>
        ))}
      </div>
    </aside>
  );
}

/* ---------- Administrateur ---------- */

const MS_PAR_JOUR = 24 * 60 * 60 * 1000;

function dateISO(date) {
  return date.toLocaleDateString('sv-SE');
}

function serieExamens(examens, debut, fin, grain, language) {
  if (!debut || !fin || debut > fin) return [];
  const locale = { fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language] || 'fr-FR';
  const jour = grain === 'jour';
  const curseur = jour
    ? new Date(debut)
    : new Date(debut.getFullYear(), debut.getMonth(), 1);
  const resultat = [];

  while (curseur <= fin) {
    const borneDebut = jour ? new Date(curseur) : new Date(curseur.getFullYear(), curseur.getMonth(), 1);
    const borneFin = jour
      ? new Date(curseur)
      : new Date(curseur.getFullYear(), curseur.getMonth() + 1, 0);
    const debutIntervalle = borneDebut < debut ? debut : borneDebut;
    const finIntervalle = borneFin > fin ? fin : borneFin;
    const dateDebut = dateISO(debutIntervalle);
    const dateFin = dateISO(finIntervalle);
    const dateRepere = dateISO(borneDebut);
    const libelle = jour
      ? String(curseur.getDate())
      : curseur.toLocaleDateString(locale, { month: 'short' });
    const infobulle = jour
      ? curseur.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
      : curseur.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    resultat.push({
      l: libelle,
      date: dateRepere,
      tooltip: infobulle,
      n: examens.filter((examen) => examen.date_examen >= dateDebut && examen.date_examen <= dateFin).length,
    });
    if (jour) curseur.setDate(curseur.getDate() + 1);
    else curseur.setMonth(curseur.getMonth() + 1, 1);
  }
  return resultat;
}

function Stat({ titre, valeur, note, vedette, vers }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  return (
    <article className={`dz-stat ${vedette ? 'vedette' : ''}`}>
      <header>
        <h4>{t(titre)}</h4>
        <button aria-label={`${t('Ouvrir :')} ${t(titre)}`} onClick={() => navigate(vers)}>↗</button>
      </header>
      <b>{valeur}</b>
      <small>{t(note)}</small>
    </article>
  );
}

function Bonjour() {
  const { utilisateur } = useAuth();
  const { t } = useLanguage();
  const prenom = utilisateur?.nom?.trim().split(/\s+/)[0];

  return (
    <header className="dashboard-bonjour">
      <h3>{t('Bonjour')}{prenom ? `, ${prenom}` : ''}</h3>
      <p>{t('Voici un aperçu de vos activités.')}</p>
    </header>
  );
}

function AccueilAdmin() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const { annee, semestre } = useAnnee();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState('');
  const [periodeGraphique, setPeriodeGraphique] = useState('mois');
  const anneeId = Number(annee?.id);

  useEffect(() => {
    if (!Number.isSafeInteger(anneeId) || anneeId <= 0) return undefined;
    let actif = true;
    Promise.all([
      api.get('/examens', { params: { annee_id: anneeId } }),
      api.get('/etudiants', { params: { annee_id: anneeId } }),
      api.get('/surveillants', { params: { annee_id: anneeId } }),
      api.get('/presences/direct', { params: { annee_id: anneeId } }),
      api.get('/ref/options/classes', { params: { annee_id: anneeId } }),
    ])
      .then(([x, e, s, p, classes]) => {
        if (actif) {
          setD({
            examens: x.data,
            etudiants: e.data,
            surveillants: s.data,
            direct: p.data,
            classes: classes.data,
          });
        }
      })
      .catch((erreurRequete) => {
        if (actif) {
          setErreur(t(erreurRequete.response?.data?.erreur || 'Impossible de charger les données.'));
        }
      });
    return () => {
      actif = false;
    };
  }, [anneeId, t]);

  if (erreur) return <Notification type="err" message={erreur} onClose={() => setErreur('')} />;
  if (!d) return <p>{t('Chargement…')}</p>;

  const auj = aujourdhui();
  const maintenant = new Date();
  const examens = [...d.examens].sort((a, b) =>
    `${a.date_examen}${a.heure_debut}`.localeCompare(`${b.date_examen}${b.heure_debut}`)
  );
  const duJour = examens.filter((x) => x.date_examen === auj);
  const aVenir = examens.filter((x) => x.date_examen > auj);
  const liste = examens
    .filter((x) => new Date(`${x.date_examen}T${x.heure_fin}:00`) > maintenant)
    .slice(0, 4);

  const enroles = d.etudiants.filter((e) => e.enrole).length;
  const taux = d.etudiants.length ? Math.round((enroles * 100) / d.etudiants.length) : 0;
  const affectes = d.surveillants.filter((s) => s.nb_affectations > 0);
  const effectifsParClasse = new Map();
  d.etudiants.forEach((etudiant) => {
    const cle = String(etudiant.classe_id);
    const effectifClasse = effectifsParClasse.get(cle) || { total: 0, enroles: 0 };
    effectifClasse.total += 1;
    if (etudiant.enrole) effectifClasse.enroles += 1;
    effectifsParClasse.set(cle, effectifClasse);
  });
  const progressionClasses = d.classes.map((classe) => {
    const effectifClasse = effectifsParClasse.get(classe.valeur) || { total: 0, enroles: 0 };
    const pourcentage = effectifClasse.total
      ? Math.round((effectifClasse.enroles * 100) / effectifClasse.total)
      : 0;
    const statut = effectifClasse.total === 0
      ? ['Aucun étudiant', 'vide']
      : pourcentage === 100
        ? ['Terminé', 'complet']
        : pourcentage === 0
          ? ['À commencer', 'a-faire']
          : ['En cours', 'en-cours'];
    return { ...classe, ...effectifClasse, pourcentage, statut };
  }).sort((a, b) => `${a.niveau} ${a.parcours} ${a.groupeClasse}`
    .localeCompare(`${b.niveau} ${b.parcours} ${b.groupeClasse}`, 'fr', { numeric: true }));

  const debutAnnee = annee?.date_debut ? new Date(`${annee.date_debut}T00:00:00`) : null;
  const finAnnee = annee?.date_fin ? new Date(`${annee.date_fin}T00:00:00`) : null;
  const debutSemestre2 = debutAnnee && finAnnee
    ? new Date(debutAnnee.getTime() + Math.ceil((finAnnee - debutAnnee + MS_PAR_JOUR) / (2 * MS_PAR_JOUR)) * MS_PAR_JOUR)
    : null;
  const debutGraphique = periodeGraphique === 'mois'
    ? new Date(maintenant.getFullYear(), maintenant.getMonth(), 1)
    : periodeGraphique === 'semestre'
      ? semestre === 'S1' ? debutAnnee : debutSemestre2
      : debutAnnee;
  const finGraphique = periodeGraphique === 'mois'
    ? new Date(maintenant.getFullYear(), maintenant.getMonth() + 1, 0)
    : periodeGraphique === 'semestre'
      ? semestre === 'S1' && debutSemestre2
        ? new Date(debutSemestre2.getTime() - MS_PAR_JOUR)
        : finAnnee
      : finAnnee;
  const examensPeriode = serieExamens(
    examens,
    debutGraphique,
    finGraphique,
    periodeGraphique === 'mois' ? 'jour' : 'mois',
    language
  );
  const titreGraphique = {
    mois: 'Examens du mois',
    semestre: `Examens du semestre ${semestre}`,
    annee: 'Examens de l’année universitaire',
  }[periodeGraphique];
  const titreGraphiqueAffiche = periodeGraphique === 'mois'
    ? `${t(titreGraphique)} · ${maintenant.toLocaleDateString({ fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language], { month: 'long', year: 'numeric' })}`
    : t(titreGraphique);
  const examensActifs = d.direct.filter((carte) => ['en_cours', 'cloture'].includes(carte.phase));
  const presents = examensActifs.reduce((total, carte) => total + (carte.presents || 0), 0);
  const effectif = examensActifs.reduce((total, carte) => total + (carte.effectif || 0), 0);
  const tauxPresence = effectif ? Math.round((presents * 100) / effectif) : 0;

  return (
    <div className="dz">
      <style>{STYLES}</style>
      <div className="dz-head">
        <Bonjour />
        <div>
          <button className="dz-btn plein" onClick={() => navigate('/admin/planning')}>
            + {t('Planifier un examen')}
          </button>
          <button className="dz-btn enroler" onClick={() => navigate('/admin/enrolement')}>
            {t('Enrôler un étudiant')}
          </button>
        </div>
      </div>

      <div className="dz-stats">
        <Stat vedette titre="Examens aujourd’hui" valeur={duJour.length} note="Planifiés pour ce jour" vers="/admin/planning" />
        <Stat titre="Examens à venir" valeur={aVenir.length} note="Après aujourd’hui" vers="/admin/planning" />
        <Stat titre="Étudiants enrôlés" valeur={enroles} note={`${taux} % des étudiants`} vers="/admin/enrolement" />
        <Stat titre="Surveillants affectés" valeur={affectes.length} note={`sur ${d.surveillants.length}`} vers="/admin/referentiels" />
      </div>

      <div className="dz-grid">
        <section className="dz-card a">
          <div className="dz-chart-entete">
            <div className="dz-chart-titre">
              <span className="dz-chart-icone" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
                  <path d="M7.5 15v-3M12 15V8.5M16.5 15v-5" />
                </svg>
              </span>
              <h4>{titreGraphiqueAffiche}</h4>
            </div>
            <div className="dz-periodes" role="group" aria-label={t('Période du graphique')}>
              {[
                ['mois', 'Mois'],
                ['semestre', 'Semestre'],
                ['annee', 'Année'],
              ].map(([valeur, libelle]) => (
                <button
                  type="button"
                  key={valeur}
                  aria-pressed={periodeGraphique === valeur}
                  onClick={() => setPeriodeGraphique(valeur)}
                >
                  {t(libelle)}
                </button>
              ))}
            </div>
          </div>
          <Suspense fallback={<div className="dz-chart-semaine" aria-hidden="true" />}>
            <GraphiqueDashboard type="semaine" data={examensPeriode} ariaLabel={titreGraphiqueAffiche} />
          </Suspense>
        </section>

        <section className="dz-card l">
          <h4>{t('Agenda des examens')}</h4>
          {liste.length ? (
            <div className="dz-agenda">
              {liste.map((examen) => {
                const date = new Date(`${examen.date_examen}T00:00:00`);
                return (
                  <div className="dz-agenda-ligne" key={examen.id}>
                    <span className="dz-agenda-date">
                      <b>{date.toLocaleDateString({ fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language], { day: 'numeric' })}</b>
                      <small>{date.toLocaleDateString({ fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language], { month: 'short' })}</small>
                    </span>
                    <span className="dz-agenda-detail">
                      <b>{examen.matiere}</b>
                      <small>{libelleDate(examen.date_examen, language, t)} · {examen.heure_debut}–{examen.heure_fin}</small>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="dz-agenda-vide">{t('Aucun examen planifié.')}</div>
          )}
          <div className="dz-agenda-pied">
            <button type="button" onClick={() => navigate('/admin/planning')}>{t('Voir le planning')}</button>
          </div>
        </section>

        <section className="dz-card t">
          <h4>{t('Surveillants affectés')}</h4>
          <ul className="dz-list">
            {affectes.slice(0, 4).map((s, i) => {
              const nom = s.nom || s.nom_affiche || s.identifiant || 'Surveillant';
              return (
                <li key={s.id ?? i}>
                  <Avatar nom={nom} couleur={couleurInitiale(nom)} />
                  <div>
                    <b>{nom}</b>
                    <small>{s.nb_affectations} examen(s) à surveiller</small>
                  </div>
                  <span className="dz-tag">{t('Affecté')}</span>
                </li>
              );
            })}
            {!affectes.length && <li><small>{t('Aucune affectation pour le moment.')}</small></li>}
          </ul>
        </section>

        <section className="dz-card v">
          <h4>{t('Présence en direct')}</h4>
          <div className="dz-jauge-conteneur">
            <svg
              className="dz-jauge-traits"
              viewBox="0 0 240 150"
              role="img"
              aria-label={`${t('Taux de présence')} : ${tauxPresence} %`}
            >
              {Array.from({ length: 31 }, (_, index) => {
                const angle = Math.PI - (index / 30) * Math.PI;
                const innerRadius = 69;
                const outerRadius = 82;
                const centerX = 120;
                const centerY = 123;
                const x1 = centerX + Math.cos(angle) * innerRadius;
                const y1 = centerY - Math.sin(angle) * innerRadius;
                const x2 = centerX + Math.cos(angle) * outerRadius;
                const y2 = centerY - Math.sin(angle) * outerRadius;
                const actif = effectif > 0 && index / 30 <= tauxPresence / 100;
                return (
                  <line
                    key={index}
                    className={`dz-jauge-trait ${actif ? 'actif' : ''}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                  />
                );
              })}
            </svg>
            <strong className="dz-jauge-valeur">{effectif ? `${tauxPresence} %` : '—'}</strong>
          </div>
          <small className="dz-presence-total">
            {effectif ? `${presents} / ${effectif} ${t('étudiants présents en salle')}` : t('Aucun examen en cours')}
          </small>
          <button className="dz-btn clair" onClick={() => navigate('/admin/planning')}>
            {t('Voir les salles')}
          </button>
        </section>

        <section className="dz-card e">
          <div className="dz-enrolement-entete">
            <div>
              <h4>{t('Enrôlement par classe')}</h4>
            </div>
            <button type="button" className="dz-enrolement-action" onClick={() => navigate('/admin/enrolement')}>
              {t('Enrôler un étudiant')}
            </button>
          </div>
          <div className="dz-enrolement-tableau">
            {progressionClasses.length ? (
              <table className="dz-enrolement-table">
                <thead>
                  <tr>
                    <th>{t('Classe')}</th>
                    <th>{t('Progression')}</th>
                    <th>{t('Statut')}</th>
                    <th>{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {progressionClasses.map((classe) => (
                    <tr key={classe.valeur}>
                      <td>
                        <div className="dz-classe-nom">
                          <b>{classe.niveau} {libelleParcoursNiveau(classe.niveau, classe.parcours)}</b>
                          <small>{classe.groupeClasse}</small>
                        </div>
                      </td>
                      <td>
                        <div className="dz-classe-progression">
                          <strong>{classe.pourcentage}%</strong>
                          <div
                            className="dz-progression-piste"
                            role="progressbar"
                            aria-label={`${classe.niveau} ${libelleParcoursNiveau(classe.niveau, classe.parcours)} ${classe.groupeClasse}`}
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow={classe.pourcentage}
                          >
                            <span className={classe.statut[1]} style={{ width: `${classe.pourcentage}%` }} />
                          </div>
                        </div>
                      </td>
                      <td><span className={`dz-statut ${classe.statut[1]}`}>{t(classe.statut[0])}</span></td>
                      <td>
                        <button
                          type="button"
                          className="dz-enrolement-ouvrir"
                          onClick={() => navigate('/admin/enrolement')}
                          title={t('Ouvrir l’enrôlement')}
                          aria-label={`${t('Enrôler la classe')} ${classe.niveau} ${libelleParcoursNiveau(classe.niveau, classe.parcours)} ${classe.groupeClasse}`}
                        >
                          <Icone nom="eye" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="dz-enrolement-vide">{t('Aucune classe pour cette année.')}</div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------- Agent de scolarité ---------- */

function etatDecharge(examen, t) {
  if (examen.presents === 0) return { texte: t('Aucune copie'), classe: 'vide' };
  if (examen.surveillants === 0) return { texte: t('Surveillants non affectés'), classe: 'alerte' };
  const etapesAttendues = examen.surveillants + 2;
  if (examen.etapes_signees >= etapesAttendues) {
    return examen.ecarts_copies > 0
      ? { texte: t('Écart à vérifier'), classe: 'alerte' }
      : { texte: t('Circuit terminé'), classe: 'termine' };
  }
  return examen.etapes_signees > 0
    ? { texte: t('Circuit en cours'), classe: 'progression' }
    : { texte: t('À décharger'), classe: 'attente' };
}

function AccueilScolarite() {
  const { annee, semestre, sessions } = useAnnee();
  const { t, language } = useLanguage();
  const [typeSession] = usePersistedState('filtres:decharges:session', 'normale');
  const [periodeEvolution, setPeriodeEvolution] = useState('10');
  const [seriesVisibles, setSeriesVisibles] = useState({
    examens: true,
    decharges: true,
    circuits: true,
  });
  const [resultat, setResultat] = useState({ anneeId: null, suivi: null, erreur: '' });
  const [tentative, setTentative] = useState(0);

  useEffect(() => {
    let actif = true;
    if (!annee?.id) return () => { actif = false; };
    api.get('/suivi', { params: { annee_id: annee.id } })
      .then((r) => {
        if (actif) setResultat({ anneeId: annee.id, suivi: r.data, erreur: '' });
      })
      .catch(() => {
        if (actif) setResultat({
          anneeId: annee.id,
          suivi: null,
          erreur: t('Impossible de charger les données.'),
        });
      });
    return () => { actif = false; };
  }, [annee?.id, t, tentative]);

  const resultatActuel = resultat.anneeId === annee?.id ? resultat : null;
  const erreur = resultatActuel?.erreur || '';
  const suivi = resultatActuel?.suivi;
  if (erreur) {
    return (
      <Notification
        type="err"
        message={erreur}
        onRetry={() => {
          setResultat((actuel) => ({ ...actuel, erreur: '' }));
          setTentative((actuel) => actuel + 1);
        }}
      />
    );
  }
  if (!suivi) return <p>{t('Chargement…')}</p>;

  const sessionActive = sessions.find((session) => session.semestre === semestre && session.type === typeSession);
  const examensTermines = sessionActive
    ? suivi.filter((examen) => Number(examen.session_id) === Number(sessionActive.id) && examen.phase === 'terminee')
    : [];
  const sansCopies = examensTermines.filter((examen) => examen.presents === 0);
  const examensAvecCopies = examensTermines.filter((examen) => examen.presents > 0);
  const dechargesTerminees = examensAvecCopies.filter((examen) => etatDecharge(examen, t).classe === 'termine');
  const aDecharger = examensTermines.filter((examen) => (
    examen.presents > 0 && examen.surveillants > 0 && examen.etapes_signees === 0
  ));
  const circuitsEnCours = examensTermines.filter((examen) => (
    examen.presents > 0
    && examen.surveillants > 0
    && examen.etapes_signees > 0
    && examen.etapes_signees < examen.surveillants + 2
  ));
  const ecartsAControler = examensTermines.filter((examen) => (
    examen.ecarts_copies > 0 || (examen.presents > 0 && examen.surveillants === 0)
  ));
  const pctDecharges = examensAvecCopies.length
    ? Math.round((dechargesTerminees.length * 100) / examensAvecCopies.length)
    : 0;
  const etatsGraphique = [
    { label: t('Aucune copie'), match: (examen) => examen.presents === 0, color: '#98a0ad' },
    { label: t('Surveillants non affectés'), match: (examen) => examen.presents > 0 && examen.surveillants === 0, color: '#e0aa42' },
    { label: t('Écart à vérifier'), match: (examen) => examen.ecarts_copies > 0, color: '#e27b63' },
    { label: t('Circuit terminé'), match: (examen) => examen.surveillants > 0 && examen.etapes_signees >= examen.surveillants + 2, color: '#45ae78' },
    { label: t('Circuit en cours'), match: (examen) => examen.surveillants > 0 && examen.etapes_signees > 0 && examen.etapes_signees < examen.surveillants + 2, color: '#6299d4' },
    { label: t('À décharger'), match: (examen) => examen.presents > 0 && examen.surveillants > 0 && examen.etapes_signees === 0, color: '#8051e8' },
  ].map(({ label, match, color }) => ({
    label,
    color,
    value: examensTermines.filter(match).length,
    seriesLabel: t('Examens'),
  }));
  const locale = { fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language] || 'fr-FR';
  const examensDates = examensTermines.map((examen) => ({
    examen,
    date: new Date(`${examen.date_examen}T00:00:00`),
  })).filter(({ date }) => !Number.isNaN(date.getTime()));
  const evolutionDecharges = [];
  if (examensDates.length) {
    const datesTriees = examensDates.map(({ date }) => date).sort((a, b) => a - b);
    const debutDerniereSemaine = new Date(datesTriees[datesTriees.length - 1]);
    debutDerniereSemaine.setDate(debutDerniereSemaine.getDate() - ((debutDerniereSemaine.getDay() + 6) % 7));
    const debutPremiereSemaine = new Date(datesTriees[0]);
    debutPremiereSemaine.setDate(debutPremiereSemaine.getDate() - ((debutPremiereSemaine.getDay() + 6) % 7));
    const semainesDisponibles = Math.floor((debutDerniereSemaine - debutPremiereSemaine) / (7 * 86400000)) + 1;
    const nombreSemaines = periodeEvolution === 'tout'
      ? semainesDisponibles
      : Number(periodeEvolution);
    const premiereSemaine = new Date(debutDerniereSemaine);
    premiereSemaine.setDate(premiereSemaine.getDate() - (nombreSemaines - 1) * 7);

    for (let index = 0; index < nombreSemaines; index += 1) {
      const debutSemaine = new Date(premiereSemaine);
      debutSemaine.setDate(debutSemaine.getDate() + index * 7);
      const finSemaine = new Date(debutSemaine);
      finSemaine.setDate(finSemaine.getDate() + 7);
      const examensSemaine = examensDates.filter(({ date }) => date >= debutSemaine && date < finSemaine);
      const finLibelle = new Date(finSemaine);
      finLibelle.setDate(finLibelle.getDate() - 1);
      evolutionDecharges.push({
        label: `${t('Semaine')} ${String(index + 1).padStart(2, '0')}`,
        tooltip: `${debutSemaine.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} – ${finLibelle.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}`,
        examens: examensSemaine.length,
        decharges: examensSemaine.filter(({ examen }) => etatDecharge(examen, t).classe === 'termine').length,
        circuits: examensSemaine.filter(({ examen }) => etatDecharge(examen, t).classe === 'progression').length,
      });
    }
  }

  const exporterEvolution = () => {
    const csv = [
      [t('Semaine'), t('Examens'), t('Décharges terminées'), t('Circuits en cours')],
      ...evolutionDecharges.map((point) => [point.tooltip, point.examens, point.decharges, point.circuits]),
    ].map((ligne) => ligne.map((valeur) => `"${String(valeur).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = 'progression-decharges.csv';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="dashboard-sombre dashboard-scolarite">
      <Bonjour />
      <Tuiles
        items={[
          [aDecharger.length, 'À décharger', 'file'],
          [circuitsEnCours.length, 'Circuits en cours', 'redo'],
          [ecartsAControler.length, 'Écarts à vérifier', 'eye'],
          [dechargesTerminees.length, 'Décharges terminées', 'list'],
        ]}
      />
      <div className="scolarite-corps">
        <div className="scolarite-principal">
          <div className="scolarite-graphiques">
            <section className="scolarite-graphique evolution">
              <div className="scolarite-graphique-entete">
                <div>
                  <h3>{t('Progression des décharges')}</h3>
                  <p>{t('Examens terminés et état des circuits')}</p>
                </div>
                <div className="sc-evolution-commandes">
                  <div className="sc-evolution-series" aria-label={t('Séries du graphique')}>
                    {[
                      ['examens', t('Examens')],
                      ['decharges', t('Décharges terminées')],
                      ['circuits', t('Circuits en cours')],
                    ].map(([cle, libelle]) => (
                      <button
                        key={cle}
                        type="button"
                        className={`sc-evolution-serie ${seriesVisibles[cle] ? 'active' : ''} ${cle}`}
                        aria-pressed={seriesVisibles[cle]}
                        onClick={() => setSeriesVisibles((actuelles) => ({
                          ...actuelles,
                          [cle]: !actuelles[cle],
                        }))}
                      >
                        <i aria-hidden="true" />
                        {libelle}
                      </button>
                    ))}
                  </div>
                  <label className="sc-evolution-periode">
                    <span>{t('Période')}</span>
                    <select value={periodeEvolution} onChange={(event) => setPeriodeEvolution(event.target.value)}>
                      <option value="4">{t('4 dernières semaines')}</option>
                      <option value="10">{t('10 dernières semaines')}</option>
                      <option value="20">{t('20 dernières semaines')}</option>
                      <option value="tout">{t('Tout le semestre')}</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className="sc-evolution-exporter"
                    aria-label={t('Exporter les données du graphique')}
                    title={t('Exporter les données du graphique')}
                    onClick={exporterEvolution}
                    disabled={!evolutionDecharges.length}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3v12m-4-4 4 4 4-4" />
                      <path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
                    </svg>
                  </button>
                </div>
              </div>
              {evolutionDecharges.length ? (
                <>
                  <Suspense fallback={<div className="sc-chart-vide">{t('Chargement…')}</div>}>
                    <GraphiqueDashboard
                      type="decharges-evolution"
                      data={evolutionDecharges}
                      labels={{
                        examens: t('Examens'),
                        decharges: t('Décharges terminées'),
                        circuits: t('Circuits en cours'),
                      }}
                      seriesVisibles={seriesVisibles}
                      ariaLabel={t('Progression hebdomadaire des examens, décharges terminées et circuits en cours')}
                    />
                  </Suspense>
                </>
              ) : (
                <div className="sc-chart-vide">{t('Aucune donnée à afficher pour cette session.')}</div>
              )}
            </section>
            <section className="scolarite-graphique etats">
              <div className="scolarite-graphique-entete">
                <div>
                  <h3>{t('État des décharges')}</h3>
                  <p>{t('Répartition des examens de cette session')}</p>
                </div>
              </div>
              {examensTermines.length ? (
                <>
                  <Suspense fallback={<div className="sc-chart-vide">{t('Chargement…')}</div>}>
                    <GraphiqueDashboard
                      type="decharges-etats"
                      data={etatsGraphique}
                      ariaLabel={t('Répartition des examens par état de décharge')}
                    />
                  </Suspense>
                  <div className="scolarite-graphique-legende etats">
                    {etatsGraphique.filter((etat) => etat.value > 0).map((etat) => (
                      <span key={etat.label}>
                        <i style={{ backgroundColor: etat.color }} />
                        {etat.label}
                        <b>{etat.value}</b>
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <div className="sc-chart-vide">{t('Aucune donnée à afficher pour cette session.')}</div>
              )}
            </section>
          </div>
        </div>
        <Aside
          titre="Suivi des décharges"
          libelle="Examens terminés"
          grand={examensTermines.length}
          pctLibelle="Décharges terminées"
          pct={pctDecharges}
          lignes={[
            ['À décharger', aDecharger.length],
            ['Circuits en cours', circuitsEnCours.length],
            ['Écarts à vérifier', ecartsAControler.length],
            ['Aucune copie', sansCopies.length],
          ]}
          actions={[
            ['/scolarite/decharge', 'Établir une décharge', 'file'],
            ['/scolarite/suivi', 'Suivi et export', 'list'],
          ]}
        />
      </div>
    </div>
  );
}

export default function Accueil() {
  const { utilisateur } = useAuth();
  return utilisateur.role === 'admin' ? <AccueilAdmin /> : <AccueilScolarite />;
}