const jwt = require('jsonwebtoken');
const config = require('../config');
const { db } = require('../db');
const { unauthorized, forbidden } = require('../utils/errors');

const STAFF_ROLE = { Direction: 'direction', Directeur: 'directeur' };

function signToken(user) {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

/** Verifie le jeton ET relit le compte en base (un compte desactive est refuse immediatement). */
function authenticate(req, _res, next) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return next(unauthorized());
  let payload;
  try { payload = jwt.verify(h.slice(7), config.jwtSecret); } catch { return next(unauthorized('Session expirée ou invalide.')); }

  if (payload.role === 'etudiant') {
    const e = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(payload.sub);
    if (!e || !e.actif || e.archive) return next(unauthorized('Compte indisponible.'));
    req.user = { role: 'etudiant', id: e.matricule, matricule: e.matricule, nom: `${e.prenom} ${e.nom}`, email: e.email };
  } else {
    const p = db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(Number(payload.sub));
    if (!p || p.statut !== 'actif' || p.archive || STAFF_ROLE[p.fonction] !== payload.role) return next(unauthorized('Compte indisponible.'));
    req.user = { role: payload.role, id: p.id_personnel, nom: `${p.prenom} ${p.nom}`, email: p.email, fonction: p.fonction };
  }
  next();
}

const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(forbidden('Votre espace n\'autorise pas cette action.'));

module.exports = { signToken, authenticate, requireRole };
