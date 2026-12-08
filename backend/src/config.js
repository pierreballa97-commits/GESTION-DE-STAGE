require('dotenv').config();
const path = require('path');

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('JWT_SECRET doit être défini (>= 32 caractères) en production.');
}

const root = path.resolve(__dirname, '..');
const abs = (p) => (path.isAbsolute(p) ? p : path.resolve(root, p));

module.exports = {
  env,
  isProd,
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  publicVerifyUrl: process.env.PUBLIC_VERIFY_URL || 'http://localhost:5173/verification',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-not-for-production-use-0123456789',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || (env === 'test' ? 4 : 12)),
  dbPath: process.env.DB_PATH === ':memory:' ? ':memory:' : abs(process.env.DB_PATH || './data/enspd.db'),
  uploadDir: abs(process.env.UPLOAD_DIR || './uploads'),
  maxFileBytes: Number(process.env.MAX_FILE_MB || 5) * 1024 * 1024,
  smtpUrl: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || 'ENSPD <no-reply@enspd.cm>',
  exposeDevSecrets: !isProd && process.env.EXPOSE_DEV_SECRETS !== 'false',
  demoServerSigning: !isProd && process.env.DEMO_SERVER_SIGNING === 'true',
  demoKeyPath: abs(process.env.DEMO_KEY_PATH || './demo-keys/directeur-private.pem'),
  annee: process.env.ANNEE_ACADEMIQUE || '2026-2027',
  // ---- Organisation pedagogique de l'ENSPD ----
  // Niveaux 1 et 2 : tronc commun (classes preparatoires integrees) ; niveaux 3 a 5 : filiere de specialite.
  niveaux: ['TC1', 'TC2', '3A', '4A', '5A'],
  niveauxLibelles: { TC1: 'Niveau 1 (Tronc commun 1)', TC2: 'Niveau 2 (Tronc commun 2)', '3A': 'Niveau 3', '4A': 'Niveau 4', '5A': 'Niveau 5' },
  troncsCommuns: ['Tronc commun – Cursus Ingénieur', 'Tronc commun – Cursus Sciences de l’Ingénieur'],
  cursus: {
    'Cursus Ingénieur': [
      'Génie Civil',
      'Génie Informatique et Télécommunications',
      'Génie Électrique et Systèmes Intelligents',
      'Génie Automobile et Mécatronique',
      'Génie des Procédés',
      'Génie Énergétique',
      'Génie Mécanique',
      'Génie Qualité, Hygiène, Sécurité et Environnement Industriel',
      'Génie Maritime et Portuaire',
    ],
    'Cursus Sciences de l’Ingénieur': [
      'Électronique, Électrotechnique, Automatisme et Télécommunications',
      'Mécanique et Matériaux',
      'Géophysique, Eau et Environnement',
      'Énergie',
      'Science des Données et Intelligence Artificielle',
      'Chimie Industrielle et Bioprocédés Industriels',
    ],
  },
  // Anciennes valeurs acceptees (comptes crees avant la mise a jour)
  filiereAlias: {
    GIT: 'Génie Informatique et Télécommunications',
    'Génie informatique et télécommunications': 'Génie Informatique et Télécommunications',
    GCI: 'Génie Civil', 'Génie civil': 'Génie Civil',
    GEE: 'Génie Électrique et Systèmes Intelligents', 'Génie électrique et énergétique': 'Génie Électrique et Systèmes Intelligents',
    GMI: 'Génie Mécanique', 'Génie mécanique et industriel': 'Génie Mécanique',
  },
  // Identite du signataire imprimee sur les lettres (a renseigner dans .env)
  directeur: {
    titre: process.env.DIRECTEUR_TITRE || 'Le Directeur',
    nom: process.env.DIRECTEUR_NOM_AFFICHE || '',
  },
  etablissement: {
    adresse: process.env.ENSPD_ADRESSE || 'B.P. 2701 Douala – Cameroun',
    contact: process.env.ENSPD_CONTACT || 'contact@enspd-udo.cm',
  },
  // Calendrier academique des stages par defaut (modifiable par la Direction dans l'application).
  // Niveau 5 : periode du modele officiel 2026-2027. Niveaux 1 a 4 : a fixer par la Direction.
  calendrierDefaut: {
    '5A': { debut: '2027-02-08', fin: '2027-07-02', mois: 5 },
  },
  // Quitus et recus de paiement : un seul PDF (quitus + recu de visite medicale, quitus + recu d'inscription),
  // donc au moins 4 pages
  quitusPagesMin: Number(process.env.QUITUS_PAGES_MIN || 4),
  // Duree de validite d'un document prepare pour la signature (minutes)
  preparationTtlMin: Number(process.env.SIGNATURE_PREPARATION_TTL_MIN || 30),
  root,
};

const m = module.exports;
m.filieres = [...m.troncsCommuns, ...Object.values(m.cursus).flat()];
m.specialites = Object.values(m.cursus).flat();
/** Filieres autorisees pour un niveau : tronc commun en niveaux 1-2, specialite en niveaux 3-5. */
m.filieresPour = (niveau) => (['TC1', 'TC2'].includes(niveau) ? m.troncsCommuns : m.specialites);
m.normFiliere = (v) => m.filiereAlias[String(v || '').trim()] || m.filiereAlias[String(v || '').trim().toUpperCase()] || String(v || '').trim();
m.niveauLibelle = (n) => m.niveauxLibelles[n] || n;
