const express = require('express');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const config = require('./config');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:'],
        'frame-src': ["'self'", 'blob:'],   // visionneuse PDF des pieces (blob: genere par le navigateur)
        'object-src': ["'self'", 'blob:'],
      },
    },
  }));
  app.use(cors({ origin: config.frontendUrl.split(','), credentials: false }));
  if (config.env !== 'test') app.use(morgan(config.isProd ? 'combined' : 'dev'));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/sante', (_req, res) => res.json({ statut: 'ok', service: 'enspd-gestion-stage', annee: config.annee }));
  app.get('/api/constantes', (_req, res) => {
    const { REGIMES, TITRES } = require('./services/modeles');
    const cal = require('./services/calendrier').lire();
    res.json({
      niveaux: config.niveaux.map((code) => ({ code, libelle: config.niveauLibelle(code) })),
      troncsCommuns: config.troncsCommuns, cursus: config.cursus, filieres: config.filieres,
      annee: config.annee, signatureDemo: config.demoServerSigning,
      regimes: Object.values(REGIMES).map(({ code, libelle }) => ({ code, libelle })),
      titres: Object.entries(TITRES).map(([code, t]) => ({ code, M: t.M, F: t.F, en: t.en })),
      calendrier: { annee: cal.annee, periodes: cal.periodes },
      quitusPagesMin: config.quitusPagesMin,
    });
  });
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/demandes', require('./routes/demandes'));
  app.use('/api/direction', require('./routes/direction'));
  app.use('/api/directeur', require('./routes/directeur'));
  app.use('/api/notifications', require('./routes/notifications'));
  app.use('/api/journal', require('./routes/journal'));
  app.use('/api/verification', require('./routes/verification'));
  app.use('/api/parametres', require('./routes/parametres'));

  // Production mono-port : sert le frontend compile (frontend/dist) si present
  const dist = path.resolve(config.root, '../frontend/dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
module.exports = { createApp };
