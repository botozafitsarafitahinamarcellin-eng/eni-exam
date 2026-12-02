const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const { introuvable, gestionnaire } = require('./middlewares/erreurs');

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '2mb' })); // les signatures sont envoyées en base64

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/etudiants', require('./routes/etudiantRoutes'));
app.use('/api/salles', require('./routes/salleRoutes'));
app.use('/api/examens', require('./routes/examenRoutes'));
app.use('/api/presences', require('./routes/presenceRoutes'));
app.use('/api/decharges', require('./routes/dechargeRoutes'));
app.use('/api/notes', require('./routes/noteRoutes'));
app.use('/api/matieres', require('./routes/matiereRoutes'));
app.use('/api/enseignants', require('./routes/enseignantRoutes'));
app.use('/api/surveillants', require('./routes/surveillantRoutes'));
app.use('/api/repartition', require('./routes/repartition'));
app.use('/api/ref', require('./routes/referentiels'));
app.use('/api/annees', require('./routes/annees'));
app.use('/api/planning', require('./routes/planning'));
app.use('/api/statistiques', require('./routes/statistiques'));
app.use('/api/suivi', require('./routes/suivi'));

app.get('/', (req, res) => res.json({ message: 'API eni-exam en marche' }));

app.get('/test-db', async (req, res) => {
  try {
    const r = await pool.query('SELECT NOW()');
    res.json({ connexion: 'OK', heure: r.rows[0].now });
  } catch (err) {
    res.status(500).json({ connexion: 'ERREUR', detail: err.message });
  }
});

app.use(introuvable);
app.use(gestionnaire);

module.exports = app;