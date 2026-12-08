/**
 * Assemble les donnees d'une lettre a partir du dossier (etudiant, entreprise, calendrier).
 * Point unique utilise par la signature (PDF definitif) et par les apercus de l'interface.
 */
const { db } = require('../db');
const config = require('../config');
const { contenuLettre } = require('./modeles');
const { periodePour, moisEntre } = require('./calendrier');
const { conflict } = require('../utils/errors');

const titreParDefaut = (niveau) => (niveau === '5A' ? 'DG' : 'D');

/** Periode officielle obligatoire : sans elle, la lettre ne peut pas etre etablie. */
function periodeOuErreur(niveau) {
  const p = periodePour(niveau);
  if (!p) {
    throw conflict(`La période de stage du ${config.niveauLibelle(niveau).toLowerCase()} n’est pas fixée pour ${config.annee}. `
      + 'La Direction doit la renseigner dans « Calendrier des stages » avant d’approuver ou de signer ce dossier.');
  }
  return p;
}

function contenuPourDemande(d, { referenceLettre = '', dateDocument = null, exigerPeriode = true } = {}) {
  const etu = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(d.matricule);
  const ent = db.prepare('SELECT * FROM entreprise WHERE id_entreprise=?').get(d.id_entreprise);
  const periode = exigerPeriode ? periodeOuErreur(etu.niveau) : (periodePour(etu.niveau) || { debut: d.date_debut_stage, fin: d.date_fin_stage, mois: moisEntre(d.date_debut_stage, d.date_fin_stage) });
  return contenuLettre({
    etu, entreprise: ent?.nom || '', destCivilite: d.dest_civilite || 'M', destTitre: d.dest_titre || titreParDefaut(etu.niveau),
    periode, referenceLettre, dateDocument,
  });
}

module.exports = { contenuPourDemande, periodeOuErreur, titreParDefaut };
