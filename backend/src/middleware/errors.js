const { HttpError } = require('../utils/errors');
const config = require('../config');

const notFoundHandler = (req, _res, next) => next(new HttpError(404, `Route inconnue : ${req.method} ${req.path}`));

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  if (err.type === 'entity.parse.failed') err = new HttpError(400, 'JSON invalide.');
  if (String(err.code || '').startsWith('SQLITE_CONSTRAINT')) err = new HttpError(409, 'Conflit : une donnée identique existe déjà ou une référence est invalide.');
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    erreur: status >= 500 && config.isProd ? 'Erreur interne du serveur.' : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
}
module.exports = { notFoundHandler, errorHandler };
