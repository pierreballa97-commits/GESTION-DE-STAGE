// Pieces justificatives : memes codes que le backend (backend/src/utils/pieces.js).
export const PIECES = [
  { type: 'quitus_pension', libelle: 'Quitus de pension', court: 'Quitus pension' },
  { type: 'recu_pension', libelle: 'Reçu de paiement de la pension', court: 'Reçu pension' },
  { type: 'quitus_medical', libelle: 'Quitus de visite médicale', court: 'Quitus médical' },
  { type: 'recu_medical', libelle: 'Reçu de paiement de la visite médicale', court: 'Reçu médical' },
  { type: 'certificat_scolarite', libelle: 'Certificat de scolarité', court: 'Certificat' },
];
export const PIECE_TYPES = PIECES.map((p) => p.type);
