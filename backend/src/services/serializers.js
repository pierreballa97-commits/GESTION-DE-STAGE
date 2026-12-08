const { db } = require('../db');
const config = require('../config');
const { modelePour, regimePour } = require('./modeles');

const fmtDate = (s) => (s ? String(s) : null);

function piecesOf(idDemande) {
  return db.prepare('SELECT id_piece, type_piece, nom_fichier, taille, mime, date_ajout FROM piece_justificative WHERE id_demande=? ORDER BY type_piece')
    .all(idDemande)
    .map((p) => ({ id: p.id_piece, type: p.type_piece, libelle: p.type_piece === 'quitus' ? 'Quitus et reçus de paiement' : 'Certificat de scolarité', nom: p.nom_fichier, taille: p.taille, mime: p.mime, ajouteLe: p.date_ajout }));
}

/** Forme alignee sur le frontend React (src/data/mock.js). */
function demandeApi(d, { withPieces = true, forRole = 'etudiant' } = {}) {
  const etu = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(d.matricule);
  const ent = db.prepare('SELECT * FROM entreprise WHERE id_entreprise=?').get(d.id_entreprise);
  const lettre = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  const cert = lettre?.id_certificat ? db.prepare('SELECT * FROM certificat WHERE id_certificat=?').get(lettre.id_certificat) : null;

  const out = {
    id: d.reference,
    idDemande: d.id_demande,
    etu: { nom: `${etu.prenom} ${etu.nom}`, matricule: etu.matricule, niveau: etu.niveau, niveauLibelle: config.niveauLibelle(etu.niveau), filiere: etu.filiere,
      sexe: etu.sexe || null, regime: etu.niveau === '5A' ? regimePour(etu) : null },
    modeleLettre: modelePour(etu).code,
    destCivilite: d.dest_civilite || 'M',
    destTitre: d.dest_titre || (etu.niveau === '5A' ? 'DG' : 'D'),
    entreprise: ent.nom,
    destinataire: d.destinataire,
    adresse: [ent.adresse, ent.ville].filter(Boolean).join(', '),
    emailEntreprise: ent.email_contact,
    service: ent.service || '',
    mission: d.mission,
    duree: /^\d+$/.test(d.duree || '') ? Number(d.duree) : d.duree,
    debut: d.date_debut_stage,
    fin: d.date_fin_stage,
    statut: d.statut,
    soumiseLe: fmtDate(d.soumise_le),
    approuveeLe: fmtDate(d.approuvee_le),
    signeLe: fmtDate(d.signee_le),
    publieeLe: fmtDate(d.publiee_le),
    motif: d.motif_retour,
    docMotif: d.doc_motif,
    motifDirecteur: forRole !== 'etudiant' ? d.motif_directeur || null : null,
    docMotifLibelle: ({ quitus: 'Quitus et reçus de paiement', certificat_scolarite: 'Certificat de scolarité', autre: 'Informations de la demande' })[d.doc_motif] || d.doc_motif,
  };
  if (withPieces) out.pieces = piecesOf(d.id_demande);
  if (lettre?.date_signature && cert && forRole !== 'etudiant') {
    out.certificat = { serie: cert.serie, autorite: cert.autorite, validiteDu: cert.valide_du, validiteAu: cert.valide_au };
  }
  if (lettre?.publiee) out.lettreDisponible = true;
  if (lettre?.date_signature && forRole !== 'etudiant') { out.codeVerification = lettre.code_verification; out.sha256 = lettre.sha256; }
  if (lettre?.publiee) out.codeVerification = lettre.code_verification;
  return out;
}
module.exports = { demandeApi, piecesOf };
