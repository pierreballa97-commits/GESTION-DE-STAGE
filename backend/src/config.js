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
  filieres: ['Génie informatique et télécommunications', 'Génie électrique et énergétique', 'Génie civil', 'Génie mécanique et industriel', 'Génie des procédés'],
  filiereCodes: { GIT: 'Génie informatique et télécommunications', GEE: 'Génie électrique et énergétique', GCI: 'Génie civil', GMI: 'Génie mécanique et industriel', GPR: 'Génie des procédés' },
  niveaux: ['1', '2', '3', '4', '5'], // niveau d'études : 1 à 5
  root,
};
