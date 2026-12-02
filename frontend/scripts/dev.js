import { spawn } from 'node:child_process';
import process from 'node:process';
import { setTimeout as attendre } from 'node:timers/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = resolve(frontendDir, '..', 'backend');
const apiUrl = 'http://localhost:3000/';
const processusLances = [];
let arretEnCours = false;

async function apiRepond() {
  try {
    const reponse = await fetch(apiUrl, { signal: AbortSignal.timeout(1000) });
    if (!reponse.ok) return false;
    const donnees = await reponse.json();
    return donnees.message === 'API eni-exam en marche';
  } catch {
    return false;
  }
}

async function baseDisponible() {
  try {
    const reponse = await fetch(`${apiUrl}test-db`, { signal: AbortSignal.timeout(1000) });
    if (!reponse.ok) return false;
    const donnees = await reponse.json();
    return donnees.connexion === 'OK';
  } catch {
    return false;
  }
}

function arreter(code = 0) {
  if (arretEnCours) return;
  arretEnCours = true;
  processusLances.forEach((processus) => {
    if (processus.exitCode === null) processus.kill('SIGINT');
  });
  process.exitCode = code;
}

async function demarrer() {
  let backend = null;
  if (!(await apiRepond())) {
    console.log('Démarrage de l’API eni-exam…');
    backend = spawn(process.execPath, ['server.js'], {
      cwd: backendDir,
      stdio: 'inherit',
    });
    processusLances.push(backend);
    backend.on('error', (erreur) => {
      console.error('Impossible de démarrer l’API :', erreur.message);
      arreter(1);
    });
  } else {
    console.log('API déjà disponible sur http://localhost:3000.');
  }
  let disponible = false;
  for (let tentative = 0; tentative < 120; tentative += 1) {
    if (backend && backend.exitCode !== null) {
      throw new Error('Le serveur API s’est arrêté avant que la base de données soit disponible.');
    }
    if (await baseDisponible()) {
      disponible = true;
      break;
    }
    await attendre(500);
  }
  if (!disponible) {
    throw new Error('La base de données PostgreSQL ne répond pas. Vérifiez le service postgresql-x64-17 avant de continuer.');
  }

  const vite = spawn(process.execPath, [
    resolve(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host',
    '0.0.0.0',
  ], {
    cwd: frontendDir,
    stdio: 'inherit',
  });
  processusLances.push(vite);
  vite.on('error', (erreur) => {
    console.error('Impossible de démarrer Vite :', erreur.message);
    arreter(1);
  });
  vite.on('exit', (code) => arreter(code || 0));
}

process.on('SIGINT', () => arreter());
process.on('SIGTERM', () => arreter());

demarrer().catch((erreur) => {
  console.error(erreur.message);
  arreter(1);
});
