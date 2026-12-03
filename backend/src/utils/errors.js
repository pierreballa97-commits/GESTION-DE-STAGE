class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
const bad = (m, d) => new HttpError(400, m, d);
const unauthorized = (m = 'Authentification requise.') => new HttpError(401, m);
const forbidden = (m = 'Accès refusé.') => new HttpError(403, m);
const notFound = (m = 'Ressource introuvable.') => new HttpError(404, m);
const conflict = (m) => new HttpError(409, m);

const wrap = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) { next(e); }
};
module.exports = { HttpError, bad, unauthorized, forbidden, notFound, conflict, wrap };
