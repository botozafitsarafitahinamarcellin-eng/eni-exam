import { useEffect, useState } from 'react';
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
import Notification from '../components/Notification';
import './Statistiques.css';

const COULEURS = ['#238a57', '#62b98b', '#a5d8bd', '#d4ebde', '#7d9c89'];
const VIDE = {
  resume: null,
  examensParMois: [],
  examensParNiveau: [],
  presencesParNiveau: [],
  presencesParMethode: [],
};

function StatistiquesAnnee({ annee }) {
  const { t, language } = useLanguage();
  const [donnees, setDonnees] = useState(VIDE);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    let actif = true;
    if (!annee?.id) {
      return () => { actif = false; };
    }
    api.get('/statistiques', { params: { annee_id: annee.id } })
      .then(({ data }) => {
        if (actif) setDonnees(data);
      })
      .catch((e) => {
        if (actif) setErreur(e.response?.data?.erreur || 'Impossible de charger les statistiques.');
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => { actif = false; };
  }, [annee?.id]);

  if (!annee?.id) {
    return <div className="st-page"><div className="st-vide">{t('Aucune année sélectionnée')}</div></div>;
  }

  const resume = donnees.resume;
  const tauxEnrolement = resume?.etudiants
    ? Math.round((resume.enroles * 100) / resume.etudiants)
    : 0;
  const tauxPresence = resume?.effectif_examens_termines
    ? Math.round((resume.presents * 100) / resume.effectif_examens_termines)
    : 0;
  const examensParMois = donnees.examensParMois.map((ligne) => ({
    ...ligne,
    libelle: new Date(`${ligne.mois}-01T00:00:00`).toLocaleDateString(
      { fr: 'fr-FR', en: 'en-US', mg: 'mg-MG' }[language],
      { month: 'short', year: '2-digit' }
    ),
  }));
  const presenceParNiveau = donnees.presencesParNiveau.map((ligne) => ({
    ...ligne,
    absents: Math.max(0, ligne.effectif - ligne.presents),
  }));
  const presencesParMethode = donnees.presencesParMethode.map((ligne) => ({
    ...ligne,
    nom: t(ligne.methode === 'faciale' ? 'Faciale' : 'Manuelle'),
  }));

  return (
    <div className="st-page">
      {erreur && <Notification type="err" message={t(erreur)} onClose={() => setErreur('')} />}
      <div className="st-entete">
        <div>
          <span className="st-surtitre">{t('STATISTIQUES')}</span>
          <h3>{t('Statistiques')}</h3>
        </div>
        <span className="st-annee">{annee.libelle}</span>
      </div>

      {chargement ? (
        <div className="st-vide">{t('Chargement…')}</div>
      ) : erreur ? null : !resume ? (
        <div className="st-vide">{t('Aucune donnée à afficher.')}</div>
      ) : (
        <>
          <section className="st-cartes" aria-label={t('Résumé')}>
            <article className="st-carte">
              <span>{t('Étudiants')}</span>
              <strong>{resume.etudiants}</strong>
              <small>{resume.classes} {t('classes')}</small>
            </article>
            <article className="st-carte">
              <span>{t('Étudiants enrôlés')}</span>
              <strong>{tauxEnrolement}%</strong>
              <small>{resume.enroles} / {resume.etudiants} {t('étudiants')}</small>
            </article>
            <article className="st-carte">
              <span>{t('Examens planifiés')}</span>
              <strong>{resume.examens}</strong>
              <small>{resume.salles} {t('salles')}</small>
            </article>
            <article className="st-carte st-carte-accent">
              <span>{t('Présence aux examens terminés')}</span>
              <strong>{tauxPresence}%</strong>
              <small>{resume.presents} / {resume.effectif_examens_termines} {t('présences')}</small>
            </article>
          </section>

          <section className="st-graphiques">
            <article className="st-graphique st-large">
              <h4>{t('Examens par mois')}</h4>
              {examensParMois.length ? (
                <div className="st-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={examensParMois} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e9efeb" />
                      <XAxis dataKey="libelle" tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                      <Tooltip formatter={(value) => [value, t('examens')]} />
                      <Bar dataKey="nombre" name={t('Examens')} fill="#238a57" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucun examen enregistré.')}</p>}
            </article>

            <article className="st-graphique">
              <h4>{t('Examens par niveau')}</h4>
              {donnees.examensParNiveau.length ? (
                <div className="st-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={donnees.examensParNiveau} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e9efeb" />
                      <XAxis dataKey="niveau" tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                      <Tooltip formatter={(value) => [value, t('Examens')]} />
                      <Bar dataKey="nombre" name={t('Examens')} fill="#62b98b" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucun examen enregistré.')}</p>}
            </article>

            <article className="st-graphique st-large">
              <h4>{t('Présences par niveau')}</h4>
              {presenceParNiveau.length ? (
                <div className="st-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={presenceParNiveau} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e9efeb" />
                      <XAxis dataKey="niveau" tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="presents" name={t('Présents')} stackId="presence" fill="#238a57" />
                      <Bar dataKey="absents" name={t('Absents')} stackId="presence" fill="#d8e0da" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucune présence sur un examen terminé.')}</p>}
            </article>

            <article className="st-graphique">
              <h4>{t('Méthode de présence')}</h4>
              {presencesParMethode.length ? (
                <div className="st-chart st-chart-donut">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={presencesParMethode} dataKey="nombre" nameKey="nom" innerRadius={58} outerRadius={94} paddingAngle={3}>
                        {presencesParMethode.map((ligne, index) => (
                          <Cell key={ligne.methode} fill={COULEURS[index % COULEURS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value, name) => [value, name]} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="st-vide">{t('Aucune présence sur un examen terminé.')}</p>}
            </article>
          </section>
        </>
      )}
    </div>
  );
}

export default function Statistiques() {
  const { annee } = useAnnee();
  return <StatistiquesAnnee key={annee?.id ?? 'sans-annee'} annee={annee} />;
}
