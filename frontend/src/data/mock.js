// Constantes d'affichage (statuts, étapes, filières). Les données métier proviennent de l'API (backend Node/Express).

export const STATUTS = {
  brouillon: { label: 'Brouillon', court: 'Brouillon', tone: 'neutral' },
  soumise: { label: 'Soumise', court: 'Soumise', tone: 'info' },
  en_controle: { label: 'En cours de contrôle', court: 'En cours', tone: 'info' },
  a_corriger: { label: 'À corriger', court: 'À corriger', tone: 'warn' },
  approuvee: { label: 'Approuvée pour signature', court: 'Approuvée', tone: 'ok' },
  signee: { label: 'Signée – en attente de publication', court: 'Signée', tone: 'info' },
  publiee: { label: 'Publiée – disponible au téléchargement', court: 'Publiée', tone: 'ok' },
  refusee: { label: 'Refus définitif', court: 'Refus définitif', tone: 'err' },
};

export const ETAPES = [
  { titre: 'Demande créée', texte: 'Vos informations ont été enregistrées' },
  { titre: 'Dossier soumis', texte: 'Les deux justificatifs ont été reçus' },
  { titre: 'Contrôle administratif', texte: 'Votre dossier est en cours d’examen' },
  { titre: 'Dossier approuvé', texte: 'Après validation de la conformité' },
  { titre: 'Signature cryptographique', texte: 'Le Directeur signe le PDF au moyen de son certificat' },
  { titre: 'Publication par la Direction', texte: 'La Direction vérifie la signature PAdES puis publie la lettre' },
  { titre: 'Lettre disponible', texte: 'Le téléchargement s’active après publication' },
];

// Index de l'étape courante selon le statut (les étapes précédentes sont terminées)
export const ETAPE_COURANTE = {
  brouillon: 0, soumise: 2, en_controle: 2, a_corriger: 2, refusee: 2,
  approuvee: 4, signee: 5, publiee: 7,
};

export const FILIERES = [
  'Génie informatique et télécommunications',
  'Génie électrique et énergétique',
  'Génie civil',
  'Génie mécanique et industriel',
  'Génie des procédés',
];
export const FILIERE_CODE = {
  'Génie informatique et télécommunications': 'GIT',
  'Génie électrique et énergétique': 'GEE',
  'Génie civil': 'GCI',
  'Génie mécanique et industriel': 'GMI',
  'Génie des procédés': 'GPR',
};
export const NIVEAUX = ['TC1', 'TC2', '3A', '4A', '5A'];
export const ANNEE = '2026-2027';

