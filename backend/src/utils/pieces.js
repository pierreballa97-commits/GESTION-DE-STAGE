// Pieces justificatives d'un dossier : source unique pour l'upload, la validation et les libelles.
const PIECES = [
  { type: 'quitus_pension', libelle: 'Quitus de pension' },
  { type: 'recu_pension', libelle: 'Reçu de paiement de la pension' },
  { type: 'quitus_medical', libelle: 'Quitus de visite médicale' },
  { type: 'recu_medical', libelle: 'Reçu de paiement de la visite médicale' },
  { type: 'certificat_scolarite', libelle: 'Certificat de scolarité' },
];
const TYPES = PIECES.map((p) => p.type);
const LIBELLES = Object.fromEntries(PIECES.map((p) => [p.type, p.libelle]));
module.exports = { PIECES, TYPES, LIBELLES };
