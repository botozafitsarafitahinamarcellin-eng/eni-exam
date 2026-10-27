import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAnnee } from '../context/AnneeContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { libelleParcoursNiveau } from '../constantes';
import api from '../services/api';
import { MENUS } from '../menus';
import { PAGE_SEARCH_EVENT } from '../usePageSearch';
import logoEni from '../assets/Logo circulaire ENI sur fond transparent.png';
import ConfirmationDialog from './ConfirmationDialog';
import LanguageSelector from './LanguageSelector';
import './Layout.css';

/* ---------- Styles de la barre latérale et du cadre (intégrés à ce fichier) ---------- */

const STYLES = `
/* Importé APRÈS Layout.css (voir Layout.jsx) */

:root {
  --indigo: #1f8a57;
  --indigo-2: #17714a;
  --ink: #1b1d3a;
  --mute: #9a9db5;
}

/* ---------- Cadre : plein écran ---------- */
.shell {
  padding: 0 !important;
  max-width: none !important;
  margin: 0 !important;
}
.shell .app2 {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 0;
  padding: 0;
  background: transparent;
  border-radius: 0;
  box-shadow: none;
  min-height: 100vh;
  width: 100%;
  transition: grid-template-columns 0.2s ease;
}
.shell .app2.reduit { grid-template-columns: 76px minmax(0, 1fr); }

/* ---------- Barre latérale : 3 zones (haut fixe / menu qui défile / bas fixe) ---------- */
.app2 .side {
  --side-bg: #155b3b;
  --side-active-bg: #f1f4f9;
  display: flex;
  flex-direction: column;
  gap: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  padding: 20px 0 16px 14px; /* pas de marge à droite : l'onglet actif touche le bord */
  z-index: 2;
  background: var(--side-bg);
  color: #f1f4f9;
  border-radius: 0;
  overflow: hidden;
}

/* Haut fixe */
.app2 .side-tete {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 14px 20px 6px;
}
.app2 .logo {
  display: flex;
  align-items: center;
  gap: 7px;
  color: #f1f4f9;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.2px;
  white-space: nowrap;
  padding: 0 !important;
}
.app2 .logo-img {
  display: block;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 50%;
  object-fit: contain;
  background: #f1f4f9;
  align-self: center;
}
.app2 .logo i {
  width: 10px;
  height: 10px;
  margin-left: -3px;
  transform: translateY(-4px);
  flex: none;
  border-radius: 50%;
  background: #a8f0c8;
}
.app2 .side .toggle {
  width: 30px;
  height: 30px;
  padding: 0;
  flex: none;
  justify-content: center;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.18);
}
.app2 .side .toggle svg { transform: rotate(90deg); transition: transform 0.2s; }
.app2.reduit .side .toggle svg { transform: rotate(-90deg); }

/* Zone du milieu : la seule qui défile */
.app2 .side-menu {
  margin-top: 26px;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow: visible;
}
.app2 .side-menu-scroll {
  flex: 1;
  min-height: 0;
  width: calc(100% + 24px);
  margin-right: -24px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(214, 220, 227, 0.28) transparent;
}
.app2 .side-menu-titre {
  flex: none;
  padding: 0 14px 8px;
  color: rgba(241, 244, 249, 0.68);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.app2 .side-menu-scroll::-webkit-scrollbar { width: 5px; }
.app2 .side-menu-scroll::-webkit-scrollbar-track { background: transparent; }
.app2 .side-menu-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(214, 220, 227, 0.28);
}
.app2 .side-menu-scroll::-webkit-scrollbar-thumb:hover { background: rgba(214, 220, 227, 0.42); }
html[data-theme="dark"] .app2 .side-menu-scroll {
  scrollbar-color: rgba(124, 143, 131, 0.5) transparent;
}
html[data-theme="dark"] .app2 .side-menu-scroll::-webkit-scrollbar-thumb {
  background: rgba(124, 143, 131, 0.5);
}
html[data-theme="dark"] .app2 .side-menu-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(124, 143, 131, 0.72);
}

/* Bas fixe */
.app2 .side-pied {
  flex: none;
  padding-top: 10px;
  margin-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.25);
}

/* Boutons de la barre */
.app2 .side button {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-radius: 12px 0 0 12px;
  background: transparent;
  color: rgba(241, 244, 249, 0.86);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s;
}
.app2 .side button svg { width: 17px; height: 17px; flex: none; }
.app2 .side button:hover {
  border-radius: 20px 0 0 20px;
  background: rgba(255, 255, 255, 0.14);
}
.app2 .side button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }

:root { --page-bg: #f1f4f9; }
html[data-theme="dark"] { --page-bg: #111c16; }

/* l'onglet a EXACTEMENT la couleur de la page */
.app2 .side { --side-active-bg: var(--page-bg); }
.app2 .mainc { background: var(--page-bg); }

/* onglet : arrondi à gauche, collé au bord droit de la barre */
.app2 .side button[aria-current='page'],
.app2 .side .sous-liste .sous-item[aria-current='page'] {
  position: relative;
  z-index: 1;
  border-radius: 20px 0 0 20px;
  background: var(--side-active-bg);
  color: var(--indigo-2);
  font-weight: 600;
  box-shadow: none;
}

/* tiroir tablette/téléphone : la barre n'est pas collée au contenu */
@media (max-width: 1024px) {
  .app2 .side button[aria-current='page'],
  .app2 .side .sous-liste .sous-item[aria-current='page'] {
    border-radius: 12px 0 0 12px;
  }
  .app2 .side button:hover,
  .app2 .side .sous-liste .sous-item:hover {
    border-radius: 12px 0 0 12px;
  }
  .app2 .side button[aria-current='page']::before,
  .app2 .side button[aria-current='page']::after,
  .app2 .side .sous-liste .sous-item[aria-current='page']::before,
  .app2 .side .sous-liste .sous-item[aria-current='page']::after { display: none; }
}
/* Sous-menus (Étudiants, Enseignants, Matières, Salles, Surveillants…) :
   mêmes boutons que les principaux (icône + texte + onglet blanc actif), simplement décalés vers la droite */
.app2 .side .sous-liste {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0 0 6px 18px;
  padding: 0;
  background: none;
}
.app2 .side .sous-liste .sous-item {
  position: static;
  margin: 0;
  padding: 10px 14px;
  font-size: 13px;
  border-radius: 20px 0 0 20px;
  background: transparent;
  color: rgba(241, 244, 249, 0.86);
}
.app2 .side .sous-liste .sous-item::before { display: none; }
.app2 .side .sous-liste .sous-item:hover {
  border-radius: 20px 0 0 20px;
  background: rgba(255, 255, 255, 0.14);
}
/* La marque blanche se déplace sur le référentiel cliqué */
.app2 .side .sous-liste .sous-item[aria-current='page'] {
  position: relative;
  z-index: 1;
  width: 100%;
  border-radius: 20px 0 0 20px;
  background: var(--side-active-bg);
  color: var(--indigo-2);
  font-weight: 600;
}

/* ---------- Mode réduit : icônes seules (ordinateur) ---------- */
.app2.reduit .side { padding-left: 10px; }
.app2.reduit .side-tete { flex-direction: column; gap: 12px; padding: 0 10px 14px 0; }
.app2.reduit .side .lib,
.app2.reduit .side .groupe-fleche,
.app2.reduit .side .sous-liste { display: none; }
.app2.reduit .side-menu-titre { display: none; }
.app2.reduit .logo { justify-content: center; }
.app2.reduit .logo .lib { display: none; }
.app2.reduit .logo i { display: none; }
.app2.reduit .logo-img { width: 34px; height: 34px; }
.app2.reduit .side-menu button,
.app2.reduit .side-pied button { justify-content: center; padding: 11px 0; gap: 0; }
.app2.reduit .side button[aria-current='page'] {
  width: calc(100% + 10px);
  margin-right: -10px;
  border-radius: 20px 0 0 20px;
}
.app2.reduit .side button[aria-current='page']::before,
.app2.reduit .side button[aria-current='page']::after,
.app2.reduit .side .sous-liste .sous-item[aria-current='page']::before,
.app2.reduit .side .sous-liste .sous-item[aria-current='page']::after {
  width: 28px;
  height: calc(100% + 16px);
}
.app2.reduit .side button[aria-current='page']::before,
.app2.reduit .side .sous-liste .sous-item[aria-current='page']::before {
  bottom: -12px;
}
.app2.reduit .side button[aria-current='page']::after,
.app2.reduit .side .sous-liste .sous-item[aria-current='page']::after {
  top: -12px;
}
.app2.reduit .side-menu-scroll {
  width: calc(100% + 6px);
  margin-right: -6px;
  overflow-x: hidden;
}
.app2.reduit .side button svg { width: 19px; height: 19px; }

@media (max-width: 900px) {
  .app2 .side-menu-scroll {
    width: 100%;
    margin-right: 0;
    overflow-x: hidden;
  }
  .app2 .side button[aria-current='page'],
  .app2 .side .sous-liste .sous-item[aria-current='page'] {
    width: 100%;
    margin-right: 0;
    border-radius: 12px 0 0 12px;
  }
  .app2 .side button[aria-current='page']::before,
  .app2 .side button[aria-current='page']::after,
  .app2 .side .sous-liste .sous-item[aria-current='page']::before,
  .app2 .side .sous-liste .sous-item[aria-current='page']::after { display: none; }
}

/* ---------- Zone principale ---------- */
.app2 .mainc {
  padding: 20px 28px 28px;
  min-width: 0;
}
.app2 main h2 {
  margin: 22px 0 16px;
  font-size: 24px;
  font-weight: 600;
  color: var(--ink);
}

/* ---------- Barre du haut ---------- */
.app2 .tb {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 40px;
}
.app2 .tb-page {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  color: #8a938d;
  font-size: 11px;
}
.app2 .tb-page b { overflow: hidden; color: #344139; font-size: 11px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.app2 .tb-separateur { color: #b4bcb7; }
.app2 .tb-actions { display: flex; align-items: center; gap: 5px; flex: none; }

.app2 .srch {
  display: flex;
  align-items: center;
  gap: 0;
  flex: 0 0 36px;
  width: 36px;
  min-width: 36px;
  height: 36px;
  padding: 0 9px;
  background: #f1f4f9;
  border: 1px solid transparent;
  border-radius: 8px;
  color: #5d6961;
  box-shadow: none;
  overflow: hidden;
  cursor: text;
  transition: width 180ms ease, flex-basis 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}
.app2 .srch svg { width: 17px; height: 17px; flex: none; }
.app2 .srch input {
  flex: 0 0 0;
  width: 0;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  color: #344139;
  opacity: 0;
  transition: width 180ms ease, flex-basis 180ms ease, opacity 120ms ease;
}
.app2 .srch:hover,
.app2 .srch:focus-within {
  gap: 8px;
  flex-basis: min(220px, 30vw);
  width: min(220px, 30vw);
  border-color: #e3e9e5;
  box-shadow: 0 2px 8px rgba(31, 138, 87, 0.08);
}
.app2 .srch:hover input,
.app2 .srch:focus-within input { flex: 1 1 auto; width: 130px; opacity: 1; }

.app2 .annee {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 9px;
  background: #f1f4f9;
  border: 1px solid #e7ebe9;
  border-radius: 8px;
  box-shadow: none;
  font-size: 11px;
}
.app2 .annee > svg { width: 14px; height: 14px; color: #738078; flex: none; }
.app2 .annee span { color: #7c8780; font-size: 10.5px; }
.app2 .annee select {
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  font-weight: 600;
  color: #344139;
  cursor: pointer;
  max-width: 105px;
}
.app2 .tb-langue select {
  width: 48px;
  height: 36px;
  padding: 0 5px;
  border: 1px solid #e7ebe9;
  border-radius: 8px;
  background: #f1f4f9;
  color: #344139;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.app2 .tb-langue select:focus-visible {
  outline: 2px solid var(--indigo);
  outline-offset: 2px;
}

.app2 .tb-action { position: relative; flex: none; }
.app2 .tb-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #657169;
  box-shadow: none;
  cursor: pointer;
  transition: color 120ms ease, background 120ms ease;
}
.app2 .tb-icon svg { width: 17px; height: 17px; }
.app2 .tb-icon:hover,
.app2 .tb-icon[aria-expanded='true'] { background: #f1f5f2; color: var(--indigo-2); }
.app2 .tb-selecteur-declencheur {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 92px;
  height: 42px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 11px;
  background: transparent;
  color: #344139;
  text-align: left;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease, box-shadow 140ms ease, transform 120ms ease;
}
.app2 .tb-selecteur-entete .tb-selecteur-declencheur {
  border-color: #d5e0d8;
  background: #f1f4f9;
}
.app2 .tb-selecteur-entete .tb-selecteur-declencheur > span > small { color: #53665a; }
.app2 .tb-selecteur-entete .tb-selecteur-declencheur > span > strong { color: #20392b; }
.app2 .tb-selecteur-entete .tb-selecteur-chevron { color: #53665a; }
.app2 .tb-selecteur-declencheur:hover,
.app2 .tb-selecteur-declencheur:focus-visible,
.app2 .tb-selecteur-declencheur[aria-expanded='true'] {
  border-color: #e3eae5;
  background: #f1f4f9;
  box-shadow: 0 3px 10px rgba(31, 138, 87, 0.06);
}
.app2 .tb-selecteur-declencheur:active { transform: scale(0.98); }
.app2 .tb-selecteur-declencheur:disabled { opacity: 0.5; cursor: not-allowed; }
.app2 .tb-selecteur-declencheur > svg { width: 16px; height: 16px; flex: none; color: #738178; }
.app2 .tb-selecteur-declencheur > span:not(.tb-selecteur-chevron) { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.app2 .tb-selecteur-declencheur > span > small { color: #7b8780; font-size: 9px; line-height: 1; }
.app2 .tb-selecteur-declencheur > span > strong { color: #273a2f; font-size: 11px; font-weight: 650; white-space: nowrap; }
.app2 .tb-selecteur-chevron { display: grid; flex: none; place-items: center; color: #78857d; transition: transform 140ms ease; }
.app2 .tb-selecteur-chevron svg { width: 12px; height: 12px; }
.app2 .tb-selecteur-declencheur[aria-expanded='true'] .tb-selecteur-chevron { transform: rotate(180deg); }
.app2 .tb-account-trigger {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0;
  width: 44px;
  min-width: 44px;
  height: 42px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: 11px;
  background: transparent;
  color: #344139;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: width 240ms cubic-bezier(0.2, 0.8, 0.2, 1), min-width 240ms cubic-bezier(0.2, 0.8, 0.2, 1),
    gap 180ms ease, padding 180ms ease, border-color 140ms ease, background 140ms ease, box-shadow 140ms ease;
}
.app2 .tb-account-trigger:hover,
.app2 .tb-account-trigger:focus-visible,
.app2 .tb-account-trigger[aria-expanded='true'] {
  gap: 9px;
  width: 195px;
  min-width: 195px;
  padding-right: 9px;
  padding-left: 5px;
  border-color: #e3eae5;
  background: #f1f4f9;
  box-shadow: 0 3px 10px rgba(31, 138, 87, 0.06);
}
.app2 .tb-account-avatar {
  box-sizing: border-box;
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  aspect-ratio: 1;
  position: relative;
  overflow: hidden;
  border: 0;
  border-radius: 50%;
  background: linear-gradient(145deg, #36a873, #176c45);
  box-shadow: 0 0 0 1px #dce9e0;
  color: #f1f4f9;
  font-size: 11px;
  font-weight: 750;
}
.app2 .tb-account-avatar svg {
  width: 17px;
  height: 17px;
}
.app2 .tb-account-avatar img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
}
.app2 .tb-account-identite {
  display: flex;
  flex: 0 1 0;
  flex-direction: column;
  min-width: 0;
  max-width: 0;
  gap: 2px;
  overflow: hidden;
  opacity: 0;
  transform: translateX(-5px);
  transition: flex-basis 220ms ease, max-width 220ms ease, opacity 150ms ease, transform 220ms ease;
}
.app2 .tb-account-trigger:hover .tb-account-identite,
.app2 .tb-account-trigger:focus-visible .tb-account-identite,
.app2 .tb-account-trigger[aria-expanded='true'] .tb-account-identite {
  flex-basis: 145px;
  max-width: 145px;
  opacity: 1;
  transform: translateX(0);
}
.app2 .tb-account-identite strong {
  max-width: 100%;
  overflow: hidden;
  color: #273a2f;
  font-size: 11px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.app2 .tb-account-identite small {
  color: #7a877f;
  font-size: 9px;
  white-space: nowrap;
}
.app2 .tb-account-chevron {
  display: grid;
  flex: 0 0 0;
  place-items: center;
  width: 0;
  height: 13px;
  overflow: hidden;
  color: #748078;
  opacity: 0;
  transition: flex-basis 180ms ease, width 180ms ease, opacity 150ms ease, transform 140ms ease;
}
.app2 .tb-account-trigger:hover .tb-account-chevron,
.app2 .tb-account-trigger:focus-visible .tb-account-chevron,
.app2 .tb-account-trigger[aria-expanded='true'] .tb-account-chevron {
  flex-basis: 13px;
  width: 13px;
  opacity: 1;
}
.app2 .tb-account-chevron svg { width: 13px; height: 13px; }
.app2 .tb-account-trigger[aria-expanded='true'] .tb-account-chevron { transform: rotate(180deg); }
.app2 .tb-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 240;
  width: 220px;
  padding: 13px;
  border: 1px solid #e4e9e6;
  border-radius: 9px;
  background: #f1f4f9;
  box-shadow: 0 10px 28px rgba(31, 138, 87, 0.14);
  color: #344139;
  font-size: 11px;
}
.app2 .tb-popover > b { display: block; margin-bottom: 10px; font-size: 12px; }
.app2 .tb-popover p { margin: 0; color: #7b8780; line-height: 1.5; }
.app2 .tb-option { display: flex; align-items: center; gap: 8px; color: #58655d; cursor: pointer; }
.app2 .tb-option input { accent-color: var(--indigo); }
.app2 .tb-option input:disabled { cursor: not-allowed; }
.app2 .tb-popover.tb-profil-menu {
  width: min(290px, calc(100vw - 24px));
  padding: 9px;
  border-color: #e7ece8;
  border-radius: 13px;
  animation: tb-profil-menu-entree 160ms ease-out both;
}
.app2 .tb-popover.tb-selection-menu {
  width: min(250px, calc(100vw - 24px));
  padding: 9px;
  border-color: #e7ece8;
  border-radius: 13px;
  animation: tb-profil-menu-entree 160ms ease-out both;
}
.app2 .tb-popover.tb-semestre-menu { width: min(190px, calc(100vw - 24px)); }
.app2 .tb-selection-option { justify-content: space-between; }
.app2 .tb-selection-option[aria-pressed='true'] { background: #eaf4ed; color: #176c45; }
.app2 .tb-selection-option:active { transform: scale(0.99); }
.app2 .tb-selection-option small { margin-left: auto; }
.app2 .tb-profil-resume {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 7px;
  padding: 12px 10px;
  border: 1px solid #e2ebe5;
  border-radius: 10px;
  background: linear-gradient(115deg, #f2f8f4, #f1f4f9 78%);
}
.app2 .tb-profil-resume .tb-account-avatar { width: 42px; height: 42px; }
.app2 .tb-profil-resume .tb-account-avatar svg { width: 21px; height: 21px; }
.app2 .tb-profil-resume > span:last-child { display: flex; flex-direction: column; min-width: 0; gap: 4px; }
.app2 .tb-profil-resume strong {
  overflow: hidden;
  color: #26392e;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.app2 .tb-profil-resume small { color: #79867e; font-size: 10px; }
.app2 .tb-profil-statut {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  color: #718078;
  font-size: 9px;
}
.app2 .tb-profil-statut i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #25a267;
}
.app2 .tb-profil-actions { display: flex; flex-direction: column; gap: 2px; padding-top: 6px; }
.app2 .tb-profil-actions > button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 40px;
  margin: 0;
  padding: 0 9px;
  border: 0;
  border-radius: 8px;
  background: #f1f4f9;
  color: #39483f;
  font: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.app2 .tb-profil-actions > button:hover { background: #f2f7f4; color: #176c45; }
.app2 .tb-profil-actions > button[aria-current='page'] { background: #eaf4ed; color: #176c45; font-weight: 650; }
.app2 .tb-profil-actions > button.tb-profil-theme { justify-content: space-between; }
.app2 .tb-profil-theme-libelle { display: inline-flex; align-items: center; gap: 10px; }
.app2 .tb-profil-theme-etat {
  display: grid;
  width: 29px;
  height: 18px;
  place-items: center;
  border-radius: 99px;
  background: #e2ebe5;
  color: #53645a;
  transition: background 140ms ease, color 140ms ease;
}
.app2 .tb-profil-theme-etat svg { width: 12px; height: 12px; }
.app2 .tb-profil-theme[aria-pressed='true'] .tb-profil-theme-etat { background: #176c45; color: #fff; }
.app2 .tb-profil-actions > button.tb-profil-deconnexion { margin-top: 5px; border-top: 1px solid #edf0ee; border-radius: 0 0 8px 8px; color: #a33c35; }
.app2 .tb-profil-actions > button.tb-profil-deconnexion:hover { background: #fff4f2; color: #8e2b26; }
.app2 .tb-profil-actions > button svg { width: 16px; height: 16px; flex: none; }
@keyframes tb-profil-menu-entree {
  from { opacity: 0; transform: translateY(-5px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.app2 .tb-icon:focus-visible,
.app2 .srch:focus-within { outline: 2px solid var(--indigo); outline-offset: 2px; }
.app2 .annee:focus-within { border-color: #168454; outline: none; }

/* ---------- Bouton ☰ et fond du menu : cachés sur ordinateur ---------- */
.app2 .burger {
  display: none;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: #f1f4f9;
  color: var(--ink);
  box-shadow: 0 6px 18px rgba(31, 138, 87, 0.08);
  cursor: pointer;
}
.app2 .burger svg { width: 22px; height: 22px; }
.voile { display: none; }

/* ---------- Tablette et téléphone : le menu glisse depuis la gauche ---------- */
@media (max-width: 1024px) {
  .shell .app2,
  .shell .app2.reduit { grid-template-columns: minmax(0, 1fr); }

  .app2 .mainc { padding: 16px 18px 28px; }
  .app2 .burger { display: grid; }

  .voile {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 190;
    background: rgba(15, 30, 22, 0.5);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s ease;
  }
  .voile.visible { opacity: 1; pointer-events: auto; }

  .app2 .side {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 200;
    width: min(292px, 86vw);
    height: 100vh;
    height: 100dvh;
    max-height: none;
    padding-top: calc(20px + env(safe-area-inset-top, 0px));
    padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    border-radius: 0 26px 26px 0;
    box-shadow: 18px 0 40px -20px rgba(0, 0, 0, 0.5);
    transform: translateX(-105%);
    visibility: hidden;
    transition: transform 0.25s ease, visibility 0s linear 0.25s;
  }
  .app2 .side.ouvert {
    transform: translateX(0);
    visibility: visible;
    transition: transform 0.25s ease;
  }

  .app2 .tb { gap: 7px; }
  .app2 .tb-actions { gap: 3px; }
}

@media (max-width: 760px) {
  .app2 .annee span { display: none; }
  .app2 .annee select { max-width: 90px; }
}

@media (max-width: 560px) {
  .app2 .mainc { padding: 12px 12px 28px; }
  .app2 .tb { flex-wrap: wrap; }
  .app2 .tb-page { flex: 1; }
  .app2 .tb-actions { margin-left: auto; }
  .app2 .srch:hover,
  .app2 .srch:focus-within { flex-basis: min(170px, 42vw); width: min(170px, 42vw); }
  .app2 .tb-selecteur-declencheur { min-width: 0; height: 36px; gap: 5px; padding: 0 6px; }
  .app2 .tb-selecteur-declencheur > svg { width: 14px; height: 14px; }
  .app2 .tb-selecteur-declencheur > span > small { font-size: 8px; }
  .app2 .tb-selecteur-declencheur > span > strong { font-size: 10px; }
  .app2 main h2 { font-size: 20px; margin: 16px 0 12px; }
  .app2 .tb-account-trigger { gap: 0; width: 40px; min-width: 40px; height: 36px; padding: 0 3px; }
  .app2 .tb-account-trigger:hover,
  .app2 .tb-account-trigger:focus-visible,
  .app2 .tb-account-trigger[aria-expanded='true'] {
    gap: 5px;
    width: min(175px, calc(100vw - 260px));
    min-width: min(175px, calc(100vw - 260px));
    padding-right: 5px;
    padding-left: 3px;
  }
  .app2 .tb-account-avatar { width: 30px; height: 30px; }
  .app2 .tb-account-identite strong { max-width: 100%; font-size: 10px; }
  .app2 .tb-account-identite small { font-size: 8px; }
  .app2 .tb-account-trigger:hover .tb-account-identite,
  .app2 .tb-account-trigger:focus-visible .tb-account-identite,
  .app2 .tb-account-trigger[aria-expanded='true'] .tb-account-identite { flex-basis: 110px; max-width: 110px; }
  .app2 .tb-account-trigger:hover .tb-account-chevron,
  .app2 .tb-account-trigger:focus-visible .tb-account-chevron,
  .app2 .tb-account-trigger[aria-expanded='true'] .tb-account-chevron { flex-basis: 11px; width: 11px; }
  .app2 .tb-account-chevron,
  .app2 .tb-account-chevron svg { width: 11px; height: 11px; }
}

@media (prefers-reduced-motion: reduce) {
  .app2 .tb-account-trigger,
  .app2 .tb-account-identite,
  .app2 .tb-account-chevron,
  .app2 .tb-profil-menu,
  .app2 .tb-selection-menu,
  .app2 .tb-profil-menu > button,
  .app2 .tb-selection-option,
  .app2 .tb-selecteur-declencheur { transition: none; animation: none; }
}

/* ---------- Couleurs adaptées au mode sombre ---------- */
html[data-theme="dark"] .app2 .side {
  --side-bg: #14221a;
  --side-active-bg: #344a3c;
  background: var(--side-bg);
  border-right: 1px solid #2c3b31;
}
html[data-theme="dark"] .app2 .side button[aria-current='page'],
html[data-theme="dark"] .app2 .side .sous-liste .sous-item[aria-current='page'] {
  background: #344a3c;
  color: #cbd5ce;
  box-shadow: none;
}
html[data-theme="dark"] .app2 .side button:hover:not([aria-current='page']),
html[data-theme="dark"] .app2 .side .sous-liste .sous-item:hover:not([aria-current='page']) {
  background: #344a3c;
}
html[data-theme="dark"] .app2 .tb-page,
html[data-theme="dark"] .app2 .tb-page b { color: #c2cec6; }
html[data-theme="dark"] .app2 .tb-separateur { color: #718078; }
html[data-theme="dark"] .app2 .tb-icon,
html[data-theme="dark"] .app2 .burger {
  border: 1px solid #304138;
  background: #1b2921;
  color: #c2cec6;
  box-shadow: none;
}
html[data-theme="dark"] .app2 .tb-icon:hover,
html[data-theme="dark"] .app2 .burger:hover { background: #24372b; color: #a8e5bf; }
html[data-theme="dark"] .app2 .tb-account-trigger { color: #cbd5ce; }
html[data-theme="dark"] .app2 .tb-selecteur-declencheur { color: #cbd5ce; }
html[data-theme="dark"] .app2 .tb-selecteur-declencheur > span > small { color: #a0b0a6; }
html[data-theme="dark"] .app2 .tb-selecteur-declencheur > span > strong { color: #cbd5ce; }
html[data-theme="dark"] .app2 .tb-selecteur-entete .tb-selecteur-declencheur {
  border-color: #405448;
  background: #202f25;
}
html[data-theme="dark"] .app2 .tb-selecteur-entete .tb-selecteur-chevron { color: #b5c5ba; }
html[data-theme="dark"] .app2 .tb-langue select {
  border-color: #304138;
  background: #1b2921;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 .tb-account-trigger:hover,
html[data-theme="dark"] .app2 .tb-account-trigger:focus-visible,
html[data-theme="dark"] .app2 .tb-account-trigger[aria-expanded='true'] {
  background: #1b2921;
  border-color: #304138;
}
html[data-theme="dark"] .app2 .tb-selecteur-declencheur:hover,
html[data-theme="dark"] .app2 .tb-selecteur-declencheur:focus-visible,
html[data-theme="dark"] .app2 .tb-selecteur-declencheur[aria-expanded='true'] {
  background: #1b2921;
  border-color: #304138;
}
html[data-theme="dark"] .app2 .tb-account-identite strong,
html[data-theme="dark"] .app2 .tb-profil-resume strong {
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 .tb-account-identite small,
html[data-theme="dark"] .app2 .tb-profil-resume small {
  color: #a0b0a6;
}
html[data-theme="dark"] .app2 .tb-popover.tb-profil-menu {
  border-color: #304138;
  background: #1b2921;
  color: #cbd5ce;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
}
html[data-theme="dark"] .app2 .tb-profil-resume {
  border-color: #304138;
  background: linear-gradient(115deg, #1f3b2b, #202f27 78%);
}
html[data-theme="dark"] .app2 .tb-profil-statut {
  color: #aab8af;
}
html[data-theme="dark"] .app2 .tb-profil-actions > button[aria-current='page'] {
  background: #24372b;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 .tb-profil-theme-etat {
  background: #34483a;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 .tb-profil-theme[aria-pressed='true'] .tb-profil-theme-etat {
  background: #32885a;
  color: #f1f4f9;
}
html[data-theme="dark"] .app2 .tb-profil-actions > button {
  background: transparent;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 .tb-profil-actions > button:hover {
  background: #24372b;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 .tb-selection-option[aria-pressed='true'] {
  background: #24372b;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 .tb-profil-actions > button.tb-profil-deconnexion {
  border-color: #304138;
  color: #e49a92;
}
html[data-theme="dark"] .app2 .tb-profil-actions > button.tb-profil-deconnexion:hover {
  background: #3b2625;
  color: #f0aaa1;
}

html[data-theme="dark"] .app2 main {
  color: #c1cdc5;
}
html[data-theme="dark"] .app2 main :is(h1, h2, h3, h4, h5, h6, p, label, legend) {
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main :is(
  .pr-gris, .pr-champ, .pr-aide, .pr-catalogue label, .an-carte-surtitre,
  .an-dates, .an-sessions-titre, .pr-vide > span, .dc-entete p, .dc-sur-titre,
  .dc-examen-date, .dc-examen-bas, .dc-etape-contenu > p, .dc-aide-ecart,
  .dc-formulaire-pied > span, .dc-signature-enregistree span,
  .lp-entete p, .lp-select, .lp-surtitre, .lp-document-identite p,
  .lp-table .lp-no, .lp-table .lp-matricule, .lp-table .lp-heure,
  .lp-pied, .lp-bas-page, .lp-vide, .enr-intro p, .enr-titre-carte p,
  .enr-consentement > p, .enr-aide, .pl-edt-info, .vd-entete p,
  .vd-section-entete > div:first-child > span, .vd-date, .profil-intro p,
  .profil-section-titre p, .profil-resume span, .profil-resume small,
  .profil-champ small
) { color: #aebbb2; }

html[data-theme="dark"] .app2 main small {
  color: #aebbb2;
}

html[data-theme="dark"] .app2 main :is(
  .an-dates svg, .an-carte-surtitre, .an-sessions-titre,
  .dc-sur-titre, .dc-examen-date, .dc-examen-bas, .dc-aide-ecart,
  .dc-etape-contenu > p, .dc-formulaire-pied > span,
  .lp-surtitre, .lp-document-identite p, .lp-pied, .lp-bas-page,
  .enr-intro p, .enr-titre-carte p, .enr-consentement > p,
  .enr-aide, .pl-edt-info, .pl-titre, .vd-date,
  .vd-section-entete > div:first-child > span,
  .profil-intro p, .profil-section-titre p, .profil-resume span,
  .profil-resume small, .profil-champ small,
  .st-carte > span, .st-carte small, .st-vide
) {
  color: #aebbb2;
}

html[data-theme="dark"] .app2 main :is(
  .pr-catalogue, .pr-tableau, .pr-form, .an-carte, .lp-section, .lp-document,
  .enr-intro, .enr-carte, .dc-section, .dc-formulaire, .vd-section, .vd-entete,
  .edt-cadre, .edt-nav, .profil-section, .dz-card, .dz-stat:not(.vedette),
  .panel, .tile
) {
  border-color: #304138;
  background-color: #19251f;
  color: #cbd5ce;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
}
html[data-theme="dark"] .app2 main :is(
  .pr-menu-tableau, .pr-tableau, .dc-examen, .dc-zone-signature,
  .dc-attendu, .lp-document, .lp-resume, .an-session, .pr-total,
  .pr-outil, .pr-case, .pr-seg, .pr-seg button[aria-pressed='true'],
  .pr-menu-colonnes, .pr-multi-menu-contenu, .pr-niveau-menu-contenu,
  .pr-multi-menu > summary, .pr-niveau-menu, .pr-multi-menu-aide,
  .pr-multi-menu-classes > summary, .pr-option-en-ligne:hover,
  .dc-zone-signature, .dc-champ-copies input, .dc-attendu,
  .vd-carte-examen, .vd-compteur, .vd-camera-panel, .vd-table-conteneur
) {
  border-color: #304138;
  background-color: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main :is(.dc-info, .dc-compte, .dc-attendu, .lp-recherche) {
  border-color: #304138;
  background: #202f27;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main :is(.dc-vide, .lp-vide) {
  border-color: #3a4d41;
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .lp-recherche svg {
  color: #a0b0a6;
}
html[data-theme="dark"] .app2 main .dc-signature-entete {
  border-color: #304138;
}
html[data-theme="dark"] .app2 main .dc-signature-entete label {
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .dc-signature-entete button {
  color: #a8d9b7;
}
html[data-theme="dark"] .app2 main :is(.dc-entete-icone, .lp-icone) {
  background: #20372a;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main .dc-etat-global {
  color: #e6cc83;
}
html[data-theme="dark"] .app2 main .dc-etat-global.terminee {
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main :is(
  .pr-multi-menu-classes > summary, .pr-multi-menu-classes .pr-niveau-menu,
  .pr-option-en-ligne, .pr-niveau-menu, .pr-case, .pr-multi-menu-aide,
  .pr-seg, .pr-seg button[aria-pressed='true'], .vd-carte-examen
) {
  background-color: #202f27;
}
html[data-theme="dark"] .app2 main :is(input, select, textarea) {
  border-color: #3a4d41;
  background-color: #111c16;
  color: #cbd5ce;
  color-scheme: dark;
}
html[data-theme="dark"] .app2 main :is(input, select, textarea)::placeholder {
  color: #9eaea4;
}
html[data-theme="dark"] .app2 main :is(
  .pr-tableau th, .lp-table th, .edt-table thead th
) {
  border-color: #304138;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main :is(
  .pr-tableau td, .lp-table td, .edt-table td, .edt-table th
) {
  border-color: #304138;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main :is(.pr-tableau tbody tr:hover td, .lp-table tbody tr:hover td) {
  background: #223229;
}
html[data-theme="dark"] .app2 main :is(.dc-examen:hover, .dc-examen.actif, .an-carte:hover, .pr-outil:hover, .pr-outil.actif) {
  border-color: #4b765b;
  background-color: #22372a;
}
html[data-theme="dark"] .app2 main .dc-examen {
  border-color: #405448;
}
html[data-theme="dark"] .app2 main .dc-examen:hover,
html[data-theme="dark"] .app2 main .dc-examen:focus-visible {
  border-color: #668a70;
  background-color: #25382b;
  box-shadow: 0 0 0 2px rgba(117, 167, 132, 0.16);
}
html[data-theme="dark"] .app2 main .dc-examen.actif {
  border: 2px solid #a9c5af;
  background-color: #3a5745;
  color: #e0ebe3;
  box-shadow: 0 0 0 3px rgba(169, 197, 175, 0.32), 0 6px 18px rgba(0, 0, 0, 0.3);
}
html[data-theme="dark"] .app2 main .dc-examen:focus-visible {
  outline: 2px solid #789b80;
  outline-offset: 2px;
}
html[data-theme="dark"] .app2 main :is(.dc-etape-numero, .dc-etat-etape, .dc-copies-total, .dc-terminee, .lp-resume, .enr-resume, .enr-etudiant-selectionne, .enr-case, .enr-etat, .enr-pastilles span, .enr-apercu-photo, .vd-phase.a_venir, .vd-phase.terminee, .vd-vide, .vd-vide-icone) {
  border-color: #365a43;
  background-color: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main :is(.edt-case, .edt-horaire, .edt-nav button, .pl-ligne, .pl-auto .pl-bloc, .pl-select, .pl-ajouter) {
  border-color: #304138;
  background-color: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .edt-case.auj { background: #2d3028; }
html[data-theme="dark"] .app2 main .edt-case:hover,
html[data-theme="dark"] .app2 main .edt-case:focus { background: #26382d; }
html[data-theme="dark"] .app2 main .edt-case.hors-periode,
html[data-theme="dark"] .app2 main .edt-case.hors-periode:hover,
html[data-theme="dark"] .app2 main .edt-case.hors-periode:focus { background: #17221b; }
html[data-theme="dark"] .app2 main .ps-plan {
  border-color: #304138;
  background: #19251f;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .ps-salle {
  border-color: #3a4d41;
  background:
    radial-gradient(circle at 1px 1px, rgba(180, 205, 188, 0.07) 1px, transparent 0) 0 0 / 18px 18px,
    #111c16;
}
html[data-theme="dark"] .app2 main :is(.ps-front, .ps-table, .ps-table.vide, .ps-num, .ps-porte, .ps-sans) {
  border-color: #3a4d41;
  background-color: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .ps-table::before,
html[data-theme="dark"] .app2 main .ps-table::after { background: #405449; }
html[data-theme="dark"] .app2 main .ps-table-num {
  background: #315b40;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .ps-num.second { background: #24372b; }
html[data-theme="dark"] .app2 main .ps-jauge { background: #304138; }
html[data-theme="dark"] .app2 main .vd-table th {
  background: #202f27;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main .vd-table td {
  border-color: #304138;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main .vd-table tbody tr:hover { background: #223229; }
html[data-theme="dark"] .app2 main .vd-recherche {
  border-color: #3a4d41;
  background: #111c16;
}
html[data-theme="dark"] .app2 main .vd-recherche input { color: #cbd5ce; }
html[data-theme="dark"] .app2 main .vd-camera-action.secondaire {
  border-color: #3a4d41;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .vd-phase.en_cours,
html[data-theme="dark"] .app2 main .lp-statut.present {
  background: #20372a;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main :is(.lp-statut.absent, .lp-statut.attente, .dc-etat-etape.a_signer) {
  background: #3a3426;
  color: #e6cc83;
}
html[data-theme="dark"] .app2 main .dc-signature-enregistree img {
  border-color: #3a4d41;
  background: #111c16;
}
html[data-theme="dark"] .app2 main .pr-fond {
  background: rgba(4, 10, 7, 0.72);
}
html[data-theme="dark"] .app2 main :is(
  .dc-entete, .lp-entete, .vd-entete
) {
  border-color: #304138;
  background: linear-gradient(115deg, #1b3023, #19251f 72%);
}
html[data-theme="dark"] .app2 main :is(.an-carte.choisie, .dc-copies-total, .dc-etape-numero, .dc-terminee, .lp-resume) {
  border-color: #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main :is(.pr, .profil-page, .enr, .dz) {
  --encre: #cbd5ce;
  --gris: #a0b0a6;
  --trait: #304138;
  --accent-clair: #243d30;
  --enr-texte: #cbd5ce;
  --enr-muet: #a0b0a6;
  --txt: #cbd5ce;
  --mute: #a0b0a6;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main :is(.an-tete h3, .dc-section-entete h4, .dc-resume h4, .dc-etape-titre h5, .dc-formulaire-entete h4, .lp-document-identite h4, .lp-document-identite p strong, .lp-resume strong, .pr-tableau td, .dz-chart-tooltip b, .dz-leg-item b) {
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .dz-agenda-ligne {
  border-color: #304138;
}
html[data-theme="dark"] .app2 main .dz-agenda-date {
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .dz-agenda-date small {
  color: inherit;
}
html[data-theme="dark"] .app2 main .dz-agenda-pied button {
  border-color: #3a4d41;
  color: #b5d2be;
}
html[data-theme="dark"] .app2 main .dz-agenda-pied button:hover {
  background: #24372b;
}
html[data-theme="dark"] .app2 main :is(.pr-badge, .an-badge-choisie, .dc-etat-etape.signee, .dc-etape.signee .dc-etape-numero, .lp-statut.present) {
  border-color: #365a43;
  background: #20372a;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.enseignant-classe-l1 {
  border-color: #426c50;
  background: #20372a;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.enseignant-classe-l2 {
  border-color: #42667a;
  background: #233b4a;
  color: #a9d8ef;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.enseignant-classe-l3 {
  border-color: #80613b;
  background: #493725;
  color: #f0cb8b;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.enseignant-classe-m1 {
  border-color: #695083;
  background: #382b49;
  color: #d0b5ed;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.enseignant-classe-m2 {
  border-color: #805044;
  background: #492e29;
  color: #f0b7a5;
}
html[data-theme="dark"] .app2 main .pr-ico.pr-supprimer {
  border-color: #694044;
  background: #352326;
  color: #f08b83;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.occupation-salle-libre {
  border: 1px solid #426c50;
  background: #20372a;
  color: #a8e5bf;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.occupation-salle-occupee {
  border: 1px solid #80613b;
  background: #493725;
  color: #f0cb8b;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.mode-evaluation-projet {
  border-color: #42667a;
  background: #233b4a;
  color: #a9d8ef;
}
html[data-theme="dark"] .app2 main .pr-tableau .pr-badge.mode-evaluation-rattrapage {
  border-color: #80613b;
  background: #493725;
  color: #f0cb8b;
}
html[data-theme="dark"] .app2 main :is(.pr-tableau, .lp-table, .edt-table) {
  border-color: #304138;
}
html[data-theme="dark"] .app2 main .edt-table thead th.auj,
html[data-theme="dark"] .app2 main .edt-nav .edt-auj {
  background: #49352a;
  color: #ffc49e;
}
html[data-theme="dark"] .app2 main .dz-chart-tooltip {
  border-color: #304138;
  background: #202f27;
}
html[data-theme="dark"] .app2 .tb-live-toast,
html[data-theme="dark"] .app2 .tb-popover {
  border-color: #304138;
  background: #1b2921;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 .tb-live-toast strong,
html[data-theme="dark"] .app2 .tb-popover b { color: #cbd5ce; }
html[data-theme="dark"] .app2 .tb-live-toast small,
html[data-theme="dark"] .app2 .tb-popover small { color: #a0b0a6; }
html[data-theme="dark"] .app2 .tb-notifications-titre,
html[data-theme="dark"] .app2 .tb-notification-ligne { border-color: #304138; }
html[data-theme="dark"] .app2 .tb-notification-ligne.non-lue { background: #24372b; }
html[data-theme="dark"] .app2 .tb-notification-ligne strong { color: #cbd5ce; }
html[data-theme="dark"] .app2 .tb-notification-ligne p,
html[data-theme="dark"] .app2 .tb-notification-ligne small { color: #a0b0a6; }
html[data-theme="dark"] .confirmation-dialog,
html[data-theme="dark"] .notification:not(.succes):not(.erreur),
html[data-theme="dark"] .notification.succes .notification-contenu,
html[data-theme="dark"] .notification.erreur .notification-contenu {
  border-color: #304138;
  background: #19251f;
  color: #cbd5ce;
}
html[data-theme="dark"] .confirmation-dialog h2,
html[data-theme="dark"] .notification h3 { color: #cbd5ce; }
html[data-theme="dark"] .confirmation-dialog p,
html[data-theme="dark"] .notification p,
html[data-theme="dark"] .notification ul { color: #aebbb2; }
html[data-theme="dark"] .confirmation-actions button:not(.confirmation-confirmer) {
  border-color: #3a4d41;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .confirmation-fermer { color: #f08b83; }
html[data-theme="dark"] .confirmation-fermer:hover { background: #3b2625; }

html[data-theme="dark"] .app2 main .st-page {
  --st-texte: #cbd5ce;
  --st-muet: #a0b0a6;
  --st-trait: #304138;
}
html[data-theme="dark"] .app2 main .st-surtitre {
  color: #83c99b;
}
html[data-theme="dark"] .app2 main :is(.st-carte:not(.st-carte-accent), .st-graphique, .st-annee) {
  border-color: #304138;
  background: #19251f;
  color: #cbd5ce;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.14);
}
html[data-theme="dark"] .app2 main .st-vide {
  border-color: #3a4d41;
  background: #111c16;
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .st-carte-accent {
  border-color: #405448;
  background: linear-gradient(145deg, #205d3b, #14271c);
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .st-carte-accent :is(span, small) {
  color: rgba(241, 244, 249, 0.88);
}
html[data-theme="dark"] .app2 main .st-chart .recharts-cartesian-grid line {
  stroke: #304138;
}
html[data-theme="dark"] .app2 main .st-chart .recharts-cartesian-axis-line {
  stroke: #405448;
}
html[data-theme="dark"] .app2 main .st-chart :is(.recharts-cartesian-axis-tick-value, .recharts-legend-item-text) {
  fill: #a0b0a6;
  color: #a0b0a6;
}
html[data-theme="dark"] .app2 main .recharts-default-tooltip {
  border-color: #304138 !important;
  background: #202f27 !important;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .pr .pr-form .pr-btn-clair,
html[data-theme="dark"] .app2 main .pr .pr-btn-clair {
  border-color: #3a4d41 !important;
  background: #202f27 !important;
  color: #c2cec6 !important;
  box-shadow: none !important;
}
html[data-theme="dark"] .app2 main .pr .pr-form .pr-btn-clair:hover,
html[data-theme="dark"] .app2 main .pr .pr-btn-clair:hover {
  background: #26382d !important;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes > summary {
  border-color: #3a4d41;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes > summary > span,
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-niveau-menu > summary,
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-niveau-menu > summary small {
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-multi-menu-contenu {
  border-color: #3a4d41;
  background: #19251f;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-niveau-menu {
  border-color: #3a4d41;
  background: #202f27;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-niveau-menu > summary > span,
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-niveau-menu > summary small {
  background: #243d30;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-options-parcours .pr-case {
  border-color: #3a4d41;
  background: #24372b;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-options-parcours .pr-case:has(input:checked) {
  border-color: #4b9b68;
  background: #315b40;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .pr-multi-menu-classes .pr-options-parcours .pr-case:has(input:disabled) {
  background: #17221b;
}
html[data-theme="dark"] .app2 main .enr-bouton:not(.principal),
html[data-theme="dark"] .app2 main .dz-btn:not(.plein) {
  border-color: #3a4d41;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .enr-bouton:not(.principal):hover:not(:disabled),
html[data-theme="dark"] .app2 main .dz-btn:not(.plein):hover {
  background: #26382d;
}
html[data-theme="dark"] .app2 main :is(
  .enr-champ, .enr-case, .enr-pastilles span,
  .dc-info, .dc-compte, .dc-examen > span:not(.dc-examen-date):not(.dc-examen-bas),
  .dc-examen-bas, .dc-etape-titre > div > span, .dc-signature-enregistree span,
  .vd-en-direct, .vd-carte-examen > span:not(.vd-phase):not(.vd-carte-bas):not(.vd-mini-progression),
  .vd-carte-bas, .vd-compteur, .vd-camera-titre, .vd-table th, .vd-table td,
  .an-carte-surtitre, .an-dates, .an-sessions-titre,
  .pl-nomlien, .pl-titre-liste, .pl-nom h3,
  .ps-case, .ps-plan-tete h3, .ps-table-num,
  .st-chart .recharts-cartesian-axis-tick-value,
  .st-chart .recharts-legend-item-text
) {
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main :is(.vd-phase.en_cours, .vd-phase.a_venir, .vd-phase.terminee) {
  border: 1px solid #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .vd-phase.cloture {
  border: 1px solid #615331;
  background: #3a3426;
  color: #e6cc83;
}
html[data-theme="dark"] .app2 main .vd-en-direct,
html[data-theme="dark"] .app2 main .vd-en-direct.active {
  border-color: #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .dz-tag {
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .dz-ico.t0,
html[data-theme="dark"] .app2 main .dz-ico.t1,
html[data-theme="dark"] .app2 main .dz-ico.t2,
html[data-theme="dark"] .app2 main .dz-ico.t3 {
  background: #24372b;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .dz-stat.vedette button {
  border-color: #b5e6c6;
  background: #20372a;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .enr-intro {
  border-color: #304138;
  background: radial-gradient(ellipse at 85% 0%, rgba(55, 91, 67, 0.18), transparent 42%), #19251f;
}
html[data-theme="dark"] .app2 main .enr-carte,
html[data-theme="dark"] .app2 main .enr-carte-capture {
  border-color: #304138;
  background: #19251f;
  box-shadow: 0 5px 18px rgba(0, 0, 0, 0.16);
}
html[data-theme="dark"] .app2 main .enr-carte h4,
html[data-theme="dark"] .app2 main .enr-intro h3 {
  color: #d1e5d7;
}
html[data-theme="dark"] .app2 main .enr-champ {
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main .enr-champ input,
html[data-theme="dark"] .app2 main .enr-champ select,
html[data-theme="dark"] .app2 main .enr-recherche,
html[data-theme="dark"] .app2 main .enr-filtre-bouton {
  border-color: #3a4d41;
  background: #202f27;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .enr-recherche input {
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .enr-champ input::placeholder,
html[data-theme="dark"] .app2 main .enr-recherche input::placeholder {
  color: #91a097;
}
html[data-theme="dark"] .app2 main .enr-filtre-bouton:hover,
html[data-theme="dark"] .app2 main .enr-filtre-bouton.actif {
  border-color: #4b765b;
  background: #26382d;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .enr-filtre-menu {
  border-color: #3a4d41;
  background: #19251f;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32);
}
html[data-theme="dark"] .app2 main .enr-filtre-menu > b,
html[data-theme="dark"] .app2 main .enr-etudiant-selectionne strong {
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .enr-menu-bas {
  border-color: #304138;
}
html[data-theme="dark"] .app2 main .enr-menu-bas button {
  color: #8bd4a8;
}
html[data-theme="dark"] .app2 main .enr-etudiant-selectionne,
html[data-theme="dark"] .app2 main .enr-case {
  border-color: #365a43;
  background: #202f27;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main .enr-resume {
  border-color: #3a4d41;
  background: #202f27;
}
html[data-theme="dark"] .app2 main .enr-annee,
html[data-theme="dark"] .app2 main .enr-etat,
html[data-theme="dark"] .app2 main .enr-etat.pret {
  border-color: #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .enr-resume-chiffres strong {
  color: #8bd4a8;
}
html[data-theme="dark"] .app2 main .enr-resume-chiffres strong small,
html[data-theme="dark"] .app2 main .enr-resume-chiffres > span,
html[data-theme="dark"] .app2 main .enr-pourcentage {
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .enr-barre-progression {
  background: #304138;
}
html[data-theme="dark"] .app2 main .enr-etudiant-selectionne {
  border-color: #365a43;
  background: #202f27;
}
html[data-theme="dark"] .app2 main .enr-avatar-etudiant {
  background: #243d30;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .enr-etudiant-selectionne strong {
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .enr-etudiant-selectionne small {
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .enr-etat-etudiant,
html[data-theme="dark"] .app2 main .enr-etat-etudiant.deja-enrole {
  border: 1px solid #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .enr-pastilles span {
  border-color: #3a4d41;
  background: #202f27;
  color: #b6c3ba;
}
html[data-theme="dark"] .app2 main .enr-pastilles span.prise {
  border-color: #365a43;
  background: #20372a;
  color: #b5e6c6;
}
html[data-theme="dark"] .app2 main .enr-apercu-photo {
  border-color: #365a43;
  background: #202f27;
}
html[data-theme="dark"] .app2 main .enr-apercu-photo img {
  border-color: #4b765b;
}
html[data-theme="dark"] .app2 main .enr-bouton.principal {
  border-color: #28764d;
  background: #28764d;
  color: #d5dfd8;
}
html[data-theme="dark"] .app2 main .enr-bouton.principal:hover:not(:disabled) {
  background: #33885a;
  filter: none;
}
html[data-theme="dark"] .app2 main :is(.ps-classe, .ps-classe small, .ps-num, .ps-porte, .ps-front, .ps-table.vide) {
  border-color: #3a4d41 !important;
  background: #26382d !important;
  color: #c2cec6 !important;
}
html[data-theme="dark"] .app2 main .ps-classe.niveau-l1,
html[data-theme="dark"] .app2 main .ps-classe.niveau-l1 small {
  border-color: #426c50 !important;
  background: #20372a !important;
  color: #a8e5bf !important;
}
html[data-theme="dark"] .app2 main .ps-classe.niveau-l2,
html[data-theme="dark"] .app2 main .ps-classe.niveau-l2 small {
  border-color: #42667a !important;
  background: #233b4a !important;
  color: #a9d8ef !important;
}
html[data-theme="dark"] .app2 main .ps-classe.niveau-l3,
html[data-theme="dark"] .app2 main .ps-classe.niveau-l3 small {
  border-color: #80613b !important;
  background: #493725 !important;
  color: #f0cb8b !important;
}
html[data-theme="dark"] .app2 main .ps-classe.niveau-m1,
html[data-theme="dark"] .app2 main .ps-classe.niveau-m1 small {
  border-color: #695083 !important;
  background: #382b49 !important;
  color: #d0b5ed !important;
}
html[data-theme="dark"] .app2 main .ps-classe.niveau-m2,
html[data-theme="dark"] .app2 main .ps-classe.niveau-m2 small {
  border-color: #805044 !important;
  background: #492e29 !important;
  color: #f0b7a5 !important;
}
html[data-theme="dark"] .app2 main .ps-rangee-tables .ps-table,
html[data-theme="dark"] .app2 main .ps-rangee-tables .ps-table.vide {
  border: 1.5px solid #607669 !important;
  background: #1b2b22 !important;
  color: #cbd5ce;
  box-shadow: 0 3px 9px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(203, 213, 206, 0.05);
}
html[data-theme="dark"] .app2 main .ps-rangee-tables .ps-table:hover {
  border-color: #8cac94 !important;
  box-shadow: 0 5px 13px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(140, 172, 148, 0.12);
}
html[data-theme="dark"] .app2 main .ps-rangee-tables .ps-table::before,
html[data-theme="dark"] .app2 main .ps-rangee-tables .ps-table::after {
  background: #607669 !important;
}
html[data-theme="dark"] .app2 main .ps-table-num {
  background: #315b40;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .ps-libre {
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .ps-sans {
  border-color: #304138;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .dz-chart-tooltip,
html[data-theme="dark"] .app2 main .recharts-default-tooltip {
  border-color: #3a4d41 !important;
  background: #202f27 !important;
  color: #c2cec6 !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
}
html[data-theme="dark"] .app2 main .recharts-tooltip-item,
html[data-theme="dark"] .app2 main .recharts-tooltip-label {
  color: #c2cec6 !important;
}
html[data-theme="dark"] .app2 main .recharts-text {
  fill: #aebbb2;
}
html[data-theme="dark"] .app2 main .recharts-legend-item-text {
  color: #aebbb2 !important;
}
html[data-theme="dark"] .app2 .tb-separateur {
  color: #9eaea4;
}
html[data-theme="dark"] .app2 main :is(button, a, summary, input, select, textarea):disabled {
  opacity: 0.72;
}
html[data-theme="dark"] .app2 main .profil-photo-zone {
  border-color: #3a4d41;
  background: #202f27;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .profil-photo-zone:hover:not(:disabled) {
  border-color: #4b765b;
  background: #26382d;
  color: #cbd5ce;
}
html[data-theme="dark"] .app2 main .profil-photo-zone-texte strong {
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .profil-photo-zone-texte small {
  color: #aebbb2;
}
html[data-theme="dark"] .app2 main .profil-photo-camera {
  background: #304237;
  color: #c2cec6;
}
html[data-theme="dark"] .app2 main .profil-mot-de-passe-toggle {
  color: #a0b0a6;
}
html[data-theme="dark"] .app2 main .profil-mot-de-passe-toggle:hover:not(:disabled) {
  background: #24372b;
  color: #b5d2be;
}
`;

const CHEMINS = {
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cam: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  redo: '<path d="M23 4v6h-6"/><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  bar: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  plan: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  bas: '<path d="M6 9l6 6 6-6"/>',
  barres: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  croix: '<path d="M6 6l12 12M18 6L6 18"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z"/>',
  sliders: '<path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3"/><path d="M2 14h4m4-6h4m4 8h4"/>',
  settingsRound: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8.5"/><path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.57 4.57l1.42 1.42m12.02 12.02 1.42 1.42m0-14.86-1.42 1.42M5.99 18.01l-1.42 1.42"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  salle: '<path d="M3 21h18"/><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><path d="M15 12h.01"/>',
  board: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  moon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
};

// Icône d'un sous-menu : celle du menu si elle existe, sinon déduite du nom (étudiants, salles…)
const ICONES_SOUS = [
  ['etudiant', 'cap'],
  ['enseignant', 'board'],
  ['matiere', 'book'],
  ['salle', 'salle'],
  ['surveillant', 'shield'],
  ['classe', 'users'],
  ['annee', 'cal'],
];
function iconeSous(s) {
  if (s.icone) return s.icone;
  const cle = `${s.chemin} ${s.label}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const trouve = ICONES_SOUS.find(([mot]) => cle.includes(mot));
  return trouve ? trouve[1] : 'list';
}

export function Icone({ nom }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: CHEMINS[nom] }}
    />
  );
}

// Vrai quand l'écran est une tablette ou un téléphone (le menu devient glissant)
function useEcranPetit(largeur = 1024) {
  const requete = `(max-width: ${largeur}px)`;
  const [petit, setPetit] = useState(() => typeof window !== 'undefined' && window.matchMedia(requete).matches);
  useEffect(() => {
    const m = window.matchMedia(requete);
    const maj = () => setPetit(m.matches);
    maj();
    m.addEventListener('change', maj);
    return () => m.removeEventListener('change', maj);
  }, [requete]);
  return petit;
}

export default function Layout() {
  const { utilisateur, deconnexion } = useAuth();
  const { modeSombre, definirModeSombre } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { annees, annee, semestre, choisir, choisirSemestre } = useAnnee();
  const [contexteFiltresTitre, setContexteFiltresTitre] = useState([]);
  // état d'ouverture choisi par l'utilisateur pour chaque groupe (ex : { referentiels: true })
  const [ouverts, setOuverts] = useState({});

  // Tablette et téléphone : menu glissant
  const petit = useEcranPetit();
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [panneau, setPanneau] = useState(null);
  const panneauRef = useRef(null);
  const menuFlottantRef = useRef(null);
  const declencheurGroupeRef = useRef(null);
  const [menuFlottant, setMenuFlottant] = useState(null);
  const [confirmationDeconnexion, setConfirmationDeconnexion] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationsErreur, setNotificationsErreur] = useState('');
  const [notificationToast, setNotificationToast] = useState(null);
  const [recherchePage, setRecherchePage] = useState({ pathname: '', query: '' });

  // Barre latérale réduite (icônes seules), mémorisée d'une visite à l'autre
  const [reduit, setReduit] = useState(() => {
    try {
      return localStorage.getItem('menu-reduit') === '1';
    } catch {
      return false;
    }
  });
  const basculerMenu = () =>
    setReduit((r) => {
      const suivant = !r;
      try {
        localStorage.setItem('menu-reduit', suivant ? '1' : '0');
      } catch {
        /* stockage indisponible : on ignore */
      }
      return suivant;
    });

  // Le mode « icônes seules » n'existe que sur ordinateur
  const modeReduit = reduit && !petit;

  // Fond dégradé de la maquette pour les pages de l'application
  useEffect(() => {
    document.body.classList.add('isApp');
    return () => document.body.classList.remove('isApp');
  }, []);

  // le menu glissant se ferme quand on change de page ou quand l'écran devient grand
  useEffect(() => {
    setMenuOuvert(false);
    setPanneau(null);
    setMenuFlottant(null);
    const minuterie = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent(PAGE_SEARCH_EVENT, { detail: { query: '' } }));
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [pathname]);
  useEffect(() => {
    if (!modeReduit) setMenuFlottant(null);
  }, [modeReduit]);
  useEffect(() => {
    if (!petit) setMenuOuvert(false);
  }, [petit]);

  useEffect(() => {
    if (!utilisateur?.id || !annee?.id) return undefined;
    let actif = true;
    let initialise = false;
    let precedente = new Map();
    let minuterieReconnect;
    let controleur;

    function recevoirInstantane(data) {
      setNotificationsErreur('');
      const courante = new Map(data.map((carte) => [carte.examen.id, carte]));
      const nouvelles = [];
      if (initialise) {
        for (const carte of data) {
          const avant = precedente.get(carte.examen.id);
          if (!avant) {
            nouvelles.push({
              id: `examen-${carte.examen.id}`,
              titre: 'Nouvel examen planifié',
              texte: `${carte.examen.matiere} · ${carte.examen.niveau} ${libelleParcoursNiveau(carte.examen.niveau, carte.examen.parcours)} ${carte.examen.groupe}`,
              creeLe: new Date().toISOString(),
              lue: false,
            });
            continue;
          }
          if (avant.phase === 'a_venir' && carte.phase === 'en_cours') {
            nouvelles.push({
              id: `debut-${carte.examen.id}`,
              titre: 'Un examen vient de commencer',
              texte: `${carte.examen.matiere} · ${carte.examen.salle}`,
              creeLe: new Date().toISOString(),
              lue: false,
            });
          }
          const difference = carte.presents - avant.presents;
          if (difference > 0) {
            nouvelles.push({
              id: `presence-${carte.examen.id}-${carte.presents}-${Date.now()}`,
              titre: difference === 1 ? 'Nouvelle présence détectée' : `${difference} nouvelles présences détectées`,
              texte: `${carte.examen.matiere} · ${carte.examen.niveau} ${libelleParcoursNiveau(carte.examen.niveau, carte.examen.parcours)} ${carte.examen.groupe}`,
              creeLe: new Date().toISOString(),
              lue: false,
            });
          }
        }
      }
      precedente = courante;
      initialise = true;
      if (nouvelles.length) {
        setNotifications((actuelles) => [...[...nouvelles].reverse(), ...actuelles].slice(0, 30));
        setNotificationToast(nouvelles[nouvelles.length - 1]);
      }
    }

    function recevoirEvenement(trame) {
      const lignes = trame.split(/\r?\n/);
      const donnees = lignes.filter((ligne) => ligne.startsWith('data:'))
        .map((ligne) => ligne.slice(5).trim())
        .join('\n');
      if (!donnees) return;
      try {
        const valeur = JSON.parse(donnees);
        if (lignes.some((ligne) => ligne === 'event: error')) {
          setNotificationsErreur(valeur.erreur || 'Les notifications ne peuvent pas être actualisées.');
          return;
        }
        recevoirInstantane(valeur);
      } catch {
        setNotificationsErreur('Une notification reçue est invalide.');
      }
    }

    async function connecter() {
      while (actif) {
        controleur = new AbortController();
        try {
          const params = new URLSearchParams({ annee_id: String(annee.id) });
          const token = localStorage.getItem('token');
          const reponse = await fetch(`${api.defaults.baseURL}/presences/direct/flux?${params}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: controleur.signal,
          });
          if (!reponse.ok || !reponse.body) {
            throw new Error(`Connexion aux notifications impossible (${reponse.status}).`);
          }
          setNotificationsErreur('');
          const lecteur = reponse.body.getReader();
          const decodeur = new TextDecoder();
          let buffer = '';
          while (actif) {
            const { value, done } = await lecteur.read();
            if (done) break;
            buffer += decodeur.decode(value, { stream: true });
            const trames = buffer.split(/\r?\n\r?\n/);
            buffer = trames.pop() || '';
            trames.forEach(recevoirEvenement);
          }
        } catch (erreur) {
          if (!actif) break;
          setNotificationsErreur(erreur.message || 'Les notifications ne peuvent pas être actualisées.');
        }
        if (actif) {
          await new Promise((resolve) => {
            minuterieReconnect = window.setTimeout(resolve, 3000);
          });
        }
      }
    }

    connecter();
    return () => {
      actif = false;
      controleur?.abort();
      window.clearTimeout(minuterieReconnect);
    };
  }, [utilisateur?.id, annee?.id]);

  useEffect(() => {
    if (!notificationToast) return undefined;
    const minuterie = window.setTimeout(() => setNotificationToast(null), 6000);
    return () => window.clearTimeout(minuterie);
  }, [notificationToast]);

  // Échap ferme le menu glissant, et la page ne défile pas derrière
  useEffect(() => {
    if (!menuOuvert) return undefined;
    const fermer = (e) => e.key === 'Escape' && setMenuOuvert(false);
    window.addEventListener('keydown', fermer);
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', fermer);
      document.body.style.overflow = avant;
    };
  }, [menuOuvert]);

  useEffect(() => {
    if (!panneau) return undefined;
    const fermer = (e) => e.key === 'Escape' && setPanneau(null);
    window.addEventListener('keydown', fermer);
    return () => window.removeEventListener('keydown', fermer);
  }, [panneau]);
  useEffect(() => {
    if (!menuFlottant) return undefined;
    const fermer = (e) => e.key === 'Escape' && setMenuFlottant(null);
    window.addEventListener('keydown', fermer);
    return () => window.removeEventListener('keydown', fermer);
  }, [menuFlottant]);
  useEffect(() => {
    if (!menuFlottant) return undefined;
    const fermerAuClicExterieur = (e) => {
      if (
        !menuFlottantRef.current?.contains(e.target) &&
        !declencheurGroupeRef.current?.contains(e.target)
      ) {
        setMenuFlottant(null);
      }
    };
    document.addEventListener('pointerdown', fermerAuClicExterieur);
    return () => document.removeEventListener('pointerdown', fermerAuClicExterieur);
  }, [menuFlottant]);
  useEffect(() => {
    if (!panneau) return undefined;
    const fermerAuClicExterieur = (e) => {
      if (panneauRef.current && !panneauRef.current.contains(e.target)) setPanneau(null);
    };
    document.addEventListener('pointerdown', fermerAuClicExterieur);
    return () => document.removeEventListener('pointerdown', fermerAuClicExterieur);
  }, [panneau]);

  // Sécurité : pas d'utilisateur connecté, on n'affiche rien
  if (!utilisateur) return null;

  const admin = utilisateur.role === 'admin';
  const base = `/${utilisateur.role}`;
  const menu = (MENUS[utilisateur.role] || []).map((item) => ({
    ...item,
    label: t(item.label),
    titre: t(item.titre),
    sous: item.sous?.map((subitem) => ({
      ...subitem,
      label: t(subitem.label),
      titre: t(subitem.titre),
    })),
  }));
  const appliquerOuvertureGroupe = (cheminOuvert = null) =>
    setOuverts(Object.fromEntries(menu.filter((item) => item.sous).map((item) => [item.chemin, item.chemin === cheminOuvert])));

  // ex : "referentiels/etudiants"
  const reste = pathname.slice(base.length).replace(/^\/|\/$/g, '');
  const premier = reste.split('/')[0];

  // Liste à plat (avec les sous-menus) pour retrouver le titre de la page
  const plat = menu.flatMap((m) =>
    m.sous ? m.sous.map((s) => ({ ...s, chemin: `${m.chemin}/${s.chemin}` })) : [m]
  );
  const courant = plat.find((m) => m.chemin === reste) || menu.find((m) => m.chemin === premier);

  // Un groupe est ouvert s'il est dans la page courante, sauf si l'utilisateur l'a refermé
  const dansGroupe = (m) => premier === m.chemin;
  const estOuvert = (m) => (m.chemin in ouverts ? ouverts[m.chemin] : dansGroupe(m));

  // En mode réduit, les sous-menus s'ouvrent à côté de la barre sans l'élargir.
  const cliquerGroupe = (m, event) => {
    if (modeReduit) {
      if (menuFlottant?.chemin === m.chemin) {
        setMenuFlottant(null);
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      declencheurGroupeRef.current = event.currentTarget;
      setMenuFlottant({
        chemin: m.chemin,
        gauche: rect.right + 8,
        haut: Math.max(8, Math.min(rect.top, window.innerHeight - 240)),
      });
      return;
    }
    setMenuFlottant(null);
    const ouvrir = !estOuvert(m);
    appliquerOuvertureGroupe(ouvrir ? m.chemin : null);
  };

  // Le serveur peut envoyer le nom sous plusieurs noms de champ
  const nom =
    utilisateur.nom ||
    utilisateur.nom_affiche ||
    utilisateur.nomAffiche ||
    utilisateur.identifiant ||
    '';
  const photoProfil = utilisateur.photo_profil || utilisateur.photo || null;

  const libToggle = petit ? 'Fermer le menu' : modeReduit ? 'Agrandir le menu' : 'Réduire le menu';
  const basculerPanneau = (nomPanneau) => setPanneau((ouvert) => ouvert === nomPanneau ? null : nomPanneau);
  const nombreNotificationsNonLues = notifications.filter((notification) => !notification.lue).length;
  const supprimerNotification = (id) => {
    setNotifications((actuelles) => actuelles.filter((notification) => notification.id !== id));
    setNotificationToast((actuelle) => actuelle?.id === id ? null : actuelle);
  };
  const supprimerToutesNotifications = () => {
    setNotifications([]);
    setNotificationToast(null);
  };
  const ouvrirNotifications = () => {
    const ouvrir = panneau !== 'notifications';
    setPanneau(ouvrir ? 'notifications' : null);
    if (ouvrir) {
      setNotifications((actuelles) => actuelles.map((notification) => ({ ...notification, lue: true })));
    }
  };
  return (
    <div className="shell">
      <style>{STYLES}</style>

      {/* fond sombre derrière le menu glissant (tablette et téléphone) */}
      <div className={`voile ${menuOuvert ? 'visible' : ''}`} onClick={() => setMenuOuvert(false)} aria-hidden="true" />

      <div className={`app2 ${modeReduit ? 'reduit' : ''}`}>
        <nav className={`side ${menuOuvert ? 'ouvert' : ''}`} aria-label="Navigation">
          {/* haut fixe : logo + bouton de réduction (ou de fermeture sur tablette et téléphone) */}
          <div className="side-tete">
            <div className="logo">
              <img className="logo-img" src={logoEni} alt="Logo de l’ENI" />
              <span className="lib">eni-exam</span>
              <i aria-hidden="true" />
            </div>
            <button
              type="button"
              className="toggle"
              aria-label={libToggle}
              aria-expanded={petit ? menuOuvert : !modeReduit}
              title={libToggle}
              onClick={petit ? () => setMenuOuvert(false) : basculerMenu}
            >
              <Icone nom={petit ? 'croix' : 'bas'} />
            </button>
          </div>

          {/* seule cette zone défile */}
          <div className="side-menu">
            <span className="side-menu-titre">{t('Menu')}</span>
            <div className="side-menu-scroll">
              {menu.map((m) => {
                // Bouton simple
                if (!m.sous) {
                  return (
                    <button
                      key={m.chemin || 'accueil'}
                      title={m.label}
                      aria-current={m.chemin === premier ? 'page' : undefined}
                      onClick={() => {
                        appliquerOuvertureGroupe();
                        navigate(m.chemin ? `${base}/${m.chemin}` : base);
                      }}
                    >
                      <Icone nom={m.icone} />
                      <span className="lib">{m.label}</span>
                    </button>
                  );
                }

                // Groupe avec flèche et sous-boutons
                const ouvert = estOuvert(m);
                return (
                  <Fragment key={m.chemin}>
                    <button
                      className={`groupe ${ouvert ? 'groupe-ouvert' : ''}`}
                      title={m.label}
                      aria-expanded={modeReduit ? menuFlottant?.chemin === m.chemin : ouvert}
                      onClick={(event) => cliquerGroupe(m, event)}
                    >
                      <Icone nom={m.icone} />
                      <span className="lib">{m.label}</span>
                      <span className="groupe-fleche">
                        <Icone nom="bas" />
                      </span>
                    </button>
                    {ouvert && (
                      <div className="sous-liste">
                        {m.sous.map((s) => {
                          const complet = `${m.chemin}/${s.chemin}`;
                          return (
                            <button
                              key={complet}
                              className="sous-item"
                              aria-current={reste === complet ? 'page' : undefined}
                              title={s.label}
                              onClick={() => {
                                appliquerOuvertureGroupe(m.chemin);
                                navigate(`${base}/${complet}`);
                              }}
                            >
                              <Icone nom={iconeSous(s)} />
                              <span className="lib">{s.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>
          </div>

          {/* bas fixe : déconnexion */}
          <div className="side-pied">
            <button type="button" title="Déconnexion" onClick={() => setConfirmationDeconnexion(true)}>
              <Icone nom="out" />
              <span className="lib">Déconnexion</span>
            </button>
          </div>
        </nav>

        <div className="mainc">
          <div className="tb">
            <button
              type="button"
              className="burger"
              aria-label="Ouvrir le menu"
              aria-expanded={menuOuvert}
              onClick={() => setMenuOuvert(true)}
            >
              <Icone nom="barres" />
            </button>

            <div className="tb-page" aria-label="Fil d’Ariane">
              <span>Pages</span>
              <span className="tb-separateur">/</span>
              <b>{courant?.titre || 'Accueil'}</b>
            </div>

            <div className="tb-actions">
              <button
                type="button"
                className="tb-icon tb-theme-toggle"
                aria-label={t(modeSombre ? 'Activer le mode clair' : 'Activer le mode sombre')}
                aria-pressed={modeSombre}
                title={t(modeSombre ? 'Activer le mode clair' : 'Activer le mode sombre')}
                onClick={() => definirModeSombre(!modeSombre)}
              >
                <Icone nom={modeSombre ? 'sun' : 'moon'} />
              </button>

              <LanguageSelector language={language} setLanguage={setLanguage} t={t} />

              <div className="tb-action tb-selecteur tb-selecteur-entete" ref={['annee', 'semestre'].includes(panneau) ? panneauRef : null}>
                <button
                  type="button"
                  className="tb-selecteur-declencheur"
                  aria-label={t('Choisir une année universitaire')}
                  aria-expanded={panneau === 'annee'}
                  onClick={() => basculerPanneau('annee')}
                  disabled={!annees.length}
                >
                  <Icone nom="cal" />
                  <span><small>{t('Année')}</small><strong>{annee?.libelle || t('Aucune')}</strong></span>
                  <span className="tb-selecteur-chevron"><Icone nom="bas" /></span>
                </button>
                {panneau === 'annee' && (
                  <div className="tb-popover tb-selection-menu">
                    <b>{t('Choisir une année universitaire')}</b>
                    <div className="tb-profil-actions">
                      {annees.map((a) => (
                        <button
                          type="button"
                          key={a.id}
                          className="tb-selection-option"
                          aria-pressed={annee?.id === a.id}
                          onClick={() => {
                            choisir(a.id);
                            setPanneau(null);
                          }}
                        >
                          <span>{a.libelle}</span>
                          {annee?.id === a.id && <small>{t('Active')}</small>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="tb-action tb-selecteur tb-selecteur-entete" ref={panneau === 'semestre' ? panneauRef : null}>
                <button
                  type="button"
                  className="tb-selecteur-declencheur"
                  aria-label={`${t('Choisir un semestre')} ${t(semestre === 'S1' ? 'Impair' : 'Pair')} ${annee?.libelle || ''}`}
                  aria-expanded={panneau === 'semestre'}
                  onClick={() => basculerPanneau('semestre')}
                  disabled={!annee}
                >
                  <span><small>{t('Semestre')}</small><strong>{t(semestre === 'S1' ? 'Impair' : 'Pair')}</strong></span>
                  <span className="tb-selecteur-chevron"><Icone nom="bas" /></span>
                </button>
                {panneau === 'semestre' && (
                  <div className="tb-popover tb-selection-menu tb-semestre-menu">
                    <b>{t('Choisir un semestre')}</b>
                    <div className="tb-profil-actions">
                      {['S1', 'S2'].map((valeur) => {
                        const libelle = valeur === 'S1' ? 'Impair' : 'Pair';
                        return (
                        <button
                          type="button"
                          key={valeur}
                          className="tb-selection-option"
                          aria-pressed={semestre === valeur}
                          onClick={() => {
                            choisirSemestre(valeur);
                            setPanneau(null);
                          }}
                        >
                          <span>{t(libelle)}</span>
                          {semestre === valeur && <small>{t('Actif')}</small>}
                        </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <label className="srch" title={t('Rechercher dans cette page')}>
                <Icone nom="search" />
                <input
                  value={recherchePage.pathname === pathname ? recherchePage.query : ''}
                  placeholder={t('Rechercher dans cette page…')}
                  aria-label={t('Rechercher dans cette page')}
                  onChange={(event) => {
                    const query = event.target.value;
                    setRecherchePage({ pathname, query });
                    window.dispatchEvent(new CustomEvent(PAGE_SEARCH_EVENT, { detail: { query } }));
                  }}
                />
              </label>

              <div className="tb-action" ref={panneau === 'notifications' ? panneauRef : null}>
                <button
                  type="button"
                  className="tb-icon"
                  aria-label={t('Notifications')}
                  aria-expanded={panneau === 'notifications'}
                  title={t('Notifications')}
                  onClick={ouvrirNotifications}
                >
                  <Icone nom="bell" />
                  {nombreNotificationsNonLues > 0 && (
                    <span className="tb-notif-compte" aria-label={`${nombreNotificationsNonLues} non lue(s)`}>
                      {nombreNotificationsNonLues > 9 ? '9+' : nombreNotificationsNonLues}
                    </span>
                  )}
                </button>
                {panneau === 'notifications' && (
                  <div className="tb-popover tb-notifications-menu">
                    <div className="tb-notifications-titre">
                      <b>{t('Notifications')}</b>
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          className="tb-notifications-tout-effacer"
                          onClick={supprimerToutesNotifications}
                        >
                          {t('Tout effacer')}
                        </button>
                      )}
                    </div>
                    {notificationsErreur ? (
                      <p className="tb-notifications-erreur">{notificationsErreur}</p>
                    ) : notifications.length ? (
                      <div className="tb-notifications-liste">
                        {notifications.map((notification) => (
                          <div className={`tb-notification-ligne ${notification.lue ? '' : 'non-lue'}`} key={notification.id}>
                            <span className="tb-notification-point" />
                            <div className="tb-notification-contenu">
                              <strong>{notification.titre}</strong>
                              <p>{notification.texte}</p>
                              <small>{new Date(notification.creeLe).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
                            </div>
                            <button
                              type="button"
                              className="tb-notification-supprimer"
                              aria-label={`${t('Supprimer')} : ${notification.titre}`}
                              title={t('Supprimer')}
                              onClick={() => supprimerNotification(notification.id)}
                            >
                              <span aria-hidden="true">×</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>{t('Aucune notification pour le moment. Les présences et examens du jour sont surveillés automatiquement.')}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="tb-action" ref={panneau === 'profil' ? panneauRef : null}>
                <button
                  type="button"
                  className="tb-account-trigger"
                  aria-label="Profil utilisateur"
                  aria-expanded={panneau === 'profil'}
                  title={nom || 'Profil'}
                  onClick={() => basculerPanneau('profil')}
                >
                  <span className="tb-account-avatar" aria-hidden="true">
                    {photoProfil ? <img src={photoProfil} alt="" /> : <Icone nom="user" />}
                  </span>
                  <span className="tb-account-identite">
                    <strong>{nom}</strong>
                    <small>{t(admin ? 'Administrateur' : 'Agent de scolarité')}</small>
                  </span>
                  <span className="tb-account-chevron"><Icone nom="bas" /></span>
                </button>
                {panneau === 'profil' && (
                  <div className="tb-popover tb-profil-menu">
                    <div className="tb-profil-resume">
                      <span className="tb-account-avatar" aria-hidden="true">
                        {photoProfil ? <img src={photoProfil} alt="" /> : <Icone nom="user" />}
                      </span>
                      <span>
                        <strong>{nom}</strong>
                        <small>{t(admin ? 'Administrateur' : 'Agent de scolarité')}</small>
                        <span className="tb-profil-statut"><i />{t('Session connectée')}</span>
                      </span>
                    </div>
                    <div className="tb-profil-actions">
                      <button
                        type="button"
                        aria-current={pathname.endsWith('/profil') ? 'page' : undefined}
                        onClick={() => {
                          setPanneau(null);
                          navigate(`${base}/profil`);
                        }}
                      >
                        <Icone nom="user" /> {t('Mon profil')}
                      </button>
                      <button
                        type="button"
                        className="tb-profil-theme"
                        aria-pressed={modeSombre}
                        onClick={() => definirModeSombre(!modeSombre)}
                      >
                        <span className="tb-profil-theme-libelle">
                          <Icone nom={modeSombre ? 'sun' : 'moon'} /> {t(modeSombre ? 'Mode clair' : 'Mode sombre')}
                        </span>
                        <span className="tb-profil-theme-etat" aria-hidden="true">
                          <Icone nom={modeSombre ? 'sun' : 'moon'} />
                        </span>
                      </button>
                      <button type="button" className="tb-profil-deconnexion" onClick={() => {
                        setPanneau(null);
                        setConfirmationDeconnexion(true);
                      }}>
                        <Icone nom="out" /> {t('Déconnexion')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <main>
            <h2 className="titre-page">
              <span>{courant?.titre}</span>
              {contexteFiltresTitre.length > 0 && (
                <span className="titre-page-filtres">
                  <span className="titre-page-filtre" aria-label={t('Filtres actifs')}>
                    ({contexteFiltresTitre.map((filtre) => filtre.valeur).join(' ')})
                  </span>
                </span>
              )}
            </h2>
            <Outlet context={{ setContexteFiltresTitre }} />
          </main>
        </div>
      </div>
      {menuFlottant && (() => {
        const groupe = menu.find((item) => item.chemin === menuFlottant.chemin);
        if (!groupe?.sous) return null;
        return createPortal(
          <div
            ref={menuFlottantRef}
            className="menu-flottant"
            role="group"
            aria-label={groupe.label}
            style={{ left: menuFlottant.gauche, top: menuFlottant.haut }}
          >
            {groupe.sous.map((s) => {
              const complet = `${groupe.chemin}/${s.chemin}`;
              return (
                <button
                  key={complet}
                  type="button"
                  className="menu-flottant-item"
                  aria-current={reste === complet ? 'page' : undefined}
                  onClick={() => {
                    appliquerOuvertureGroupe(groupe.chemin);
                    setMenuFlottant(null);
                    navigate(`${base}/${complet}`);
                  }}
                >
                  <Icone nom={iconeSous(s)} />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>,
          document.body
        );
      })()}
      {confirmationDeconnexion && (
        <ConfirmationDialog
          type="logout"
          title={t('Se déconnecter ?')}
          message={t('Votre session sera fermée sur cet appareil.')}
          confirmLabel={t('Se déconnecter')}
          onCancel={() => setConfirmationDeconnexion(false)}
          onConfirm={deconnexion}
        />
      )}
      {notificationToast && (
        <aside className="tb-live-toast" role="status" aria-live="polite">
          <span className="tb-live-toast-icone"><Icone nom="bell" /></span>
          <span>
            <strong>{notificationToast.titre}</strong>
            <small>{notificationToast.texte}</small>
          </span>
          <button type="button" onClick={() => setNotificationToast(null)} aria-label={t('Fermer')}>×</button>
        </aside>
      )}
    </div>
  );
}