/**
 * Calendrier academique des stages (periode officielle imprimee dans la lettre).
 *
 * Les modeles officiels indiquent une periode fixee par l'ENSPD, et non des dates choisies par
 * l'etudiant : "dans la periode allant du ... au ..., selon le calendrier academique de l'ENSPD".
 * La Direction renseigne cette periode pour chaque niveau ; tant qu'elle manque, aucune lettre
 * ne peut etre approuvee ni signee pour ce niveau.
 */
const { db } = require('../db');
const config = require('../config');
const { nowIso } = require('../utils/dates');

const CLE = 'calendrier_stages';

/** Nombre de mois arrondi entre deux dates (au moins 1). */
function moisEntre(debut, fin) {
  const j = (new Date(fin) - new Date(debut)) / 86400000 + 1;
  return Math.max(1, Math.round(j / 30.44));
}

function lire() {
  const row = db.prepare('SELECT valeur, modifie_le, modifie_par FROM parametre WHERE cle=?').get(CLE);
  let val = null;
  try { val = row ? JSON.parse(row.valeur) : null; } catch { val = null; }
  const periodes = { ...config.calendrierDefaut, ...(val?.periodes || {}) };
  for (const n of config.niveaux) if (!periodes[n]) periodes[n] = null;
  return { annee: val?.annee || config.annee, periodes, modifieLe: row?.modifie_le || null, modifiePar: row?.modifie_par || null };
}

/** Periode officielle d'un niveau, ou null si la Direction ne l'a pas encore fixee. */
function periodePour(niveau) {
  const p = lire().periodes[niveau];
  return p && p.debut && p.fin ? { debut: p.debut, fin: p.fin, mois: Number(p.mois) || moisEntre(p.debut, p.fin) } : null;
}

function enregistrer({ annee, periodes }, auteur) {
  const propre = {};
  for (const n of config.niveaux) {
    const p = periodes?.[n];
    propre[n] = p && p.debut && p.fin ? { debut: p.debut, fin: p.fin, mois: Number(p.mois) || moisEntre(p.debut, p.fin) } : null;
  }
  db.prepare(`INSERT INTO parametre (cle, valeur, modifie_le, modifie_par) VALUES (?,?,?,?)
              ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur, modifie_le=excluded.modifie_le, modifie_par=excluded.modifie_par`)
    .run(CLE, JSON.stringify({ annee: annee || config.annee, periodes: propre }), nowIso(), auteur || null);
  return lire();
}

module.exports = { lire, periodePour, enregistrer, moisEntre };
