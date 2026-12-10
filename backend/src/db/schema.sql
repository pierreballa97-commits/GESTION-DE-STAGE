-- Schema issu du MLD du projet "Gestion de stage" (ENSPD).
-- Tables du MLD : ETUDIANT, PERSONNEL, ENTREPRISE, DEMANDE, PIECE_JUSTIFICATIVE,
-- DECISION, LETTRE_SIGNEE, NOTIFICATION.
-- Tables ajoutees (besoins des maquettes) : CERTIFICAT, JETON_RESET, JOURNAL_AUDIT.
-- Tous les types des cles etrangeres sont identiques a ceux des cles referencees.

CREATE TABLE IF NOT EXISTS etudiant (
  matricule        TEXT PRIMARY KEY,
  nom              TEXT NOT NULL,
  prenom           TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE,
  mot_de_passe     TEXT NOT NULL,
  filiere          TEXT NOT NULL,
  niveau           TEXT NOT NULL,
  telephone        TEXT,
  actif            INTEGER NOT NULL DEFAULT 0,
  archive          INTEGER NOT NULL DEFAULT 0,
  date_archivage   TEXT,
  code_activation  TEXT,
  code_expire      TEXT,
  date_inscription TEXT NOT NULL DEFAULT (datetime('now')),
  consentement_le  TEXT,                                 -- loi n° 2024/017 : date du consentement
  sexe             TEXT CHECK (sexe IN ('M','F')),        -- accords de la lettre (etudiant / etudiante)
  regime           TEXT CHECK (regime IN ('FI','ALT','MP'))  -- niveau 5 : Formation initiale, Alternance, Master professionnel
);

CREATE TABLE IF NOT EXISTS personnel (
  id_personnel      INTEGER PRIMARY KEY AUTOINCREMENT,
  nom               TEXT NOT NULL,
  prenom            TEXT NOT NULL,
  email             TEXT NOT NULL UNIQUE,
  mot_de_passe      TEXT,
  fonction          TEXT NOT NULL CHECK (fonction IN ('Direction','Directeur')),
  service           TEXT,
  statut            TEXT NOT NULL DEFAULT 'invite' CHECK (statut IN ('actif','invite','desactive')),
  archive           INTEGER NOT NULL DEFAULT 0,
  date_archivage    TEXT,
  invitation_hash   TEXT,
  invitation_expire TEXT,
  derniere_connexion TEXT,
  date_creation     TEXT NOT NULL DEFAULT (datetime('now')),
  doit_changer_mdp  INTEGER NOT NULL DEFAULT 0,            -- 1 = mot de passe initial a remplacer
  signature_image   TEXT                                   -- PNG de la signature manuscrite (Directeur)
);

CREATE TABLE IF NOT EXISTS jeton_reset (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  sujet_type  TEXT NOT NULL CHECK (sujet_type IN ('etudiant','personnel')),
  sujet_id    TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  expire      TEXT NOT NULL,
  utilise     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS certificat (
  id_certificat INTEGER PRIMARY KEY AUTOINCREMENT,
  id_personnel  INTEGER NOT NULL REFERENCES personnel(id_personnel),
  serie         TEXT NOT NULL UNIQUE,
  autorite      TEXT NOT NULL,
  valide_du     TEXT NOT NULL,
  valide_au     TEXT NOT NULL,
  cle_publique  TEXT NOT NULL,      -- uniquement la cle PUBLIQUE (la cle privee n'est jamais stockee)
  revoque       INTEGER NOT NULL DEFAULT 0,
  actif         INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS entreprise (
  id_entreprise INTEGER PRIMARY KEY AUTOINCREMENT,
  nom           TEXT NOT NULL,
  adresse       TEXT,
  ville         TEXT,
  email_contact TEXT,
  telephone     TEXT,
  service       TEXT                                     -- service / contact destinataire
);

CREATE TABLE IF NOT EXISTS demande (
  id_demande       INTEGER PRIMARY KEY AUTOINCREMENT,
  reference        TEXT NOT NULL UNIQUE,                 -- STG-2026-00001
  date_depot       TEXT NOT NULL DEFAULT (datetime('now')),
  date_debut_stage TEXT NOT NULL,
  date_fin_stage   TEXT NOT NULL,
  statut           TEXT NOT NULL DEFAULT 'brouillon'
    CHECK (statut IN ('brouillon','soumise','en_controle','a_corriger','approuvee','signee','publiee','refusee')),
  matricule        TEXT NOT NULL REFERENCES etudiant(matricule),
  id_entreprise    INTEGER NOT NULL REFERENCES entreprise(id_entreprise),
  destinataire     TEXT,
  mission          TEXT,
  duree            TEXT,
  motif_retour     TEXT,
  doc_motif        TEXT,
  soumise_le       TEXT,
  approuvee_le     TEXT,
  signee_le        TEXT,
  publiee_le       TEXT,
  motif_directeur  TEXT,                                 -- motif d'un renvoi du Directeur vers la Direction
  dest_civilite    TEXT CHECK (dest_civilite IN ('M','F')),   -- Monsieur / Madame
  dest_titre       TEXT CHECK (dest_titre IN ('DG','D'))      -- Directeur General / Directeur
);
CREATE INDEX IF NOT EXISTS idx_demande_matricule ON demande(matricule);
CREATE INDEX IF NOT EXISTS idx_demande_statut ON demande(statut);

CREATE TABLE IF NOT EXISTS piece_justificative (
  id_piece      INTEGER PRIMARY KEY AUTOINCREMENT,
  type_piece    TEXT NOT NULL CHECK (type_piece IN ('quitus','certificat_scolarite')),
  nom_fichier   TEXT NOT NULL,
  chemin_fichier TEXT NOT NULL,
  mime          TEXT NOT NULL,
  taille        INTEGER NOT NULL,
  date_ajout    TEXT NOT NULL DEFAULT (datetime('now')),
  id_demande    INTEGER NOT NULL REFERENCES demande(id_demande) ON DELETE CASCADE,
  UNIQUE (id_demande, type_piece)
);

CREATE TABLE IF NOT EXISTS decision (
  id_decision   INTEGER PRIMARY KEY AUTOINCREMENT,
  resultat      TEXT NOT NULL CHECK (resultat IN ('approuvee','a_corriger','refusee')),
  motif         TEXT,
  doc_motif     TEXT,
  date_decision TEXT NOT NULL DEFAULT (datetime('now')),
  id_demande    INTEGER NOT NULL REFERENCES demande(id_demande) ON DELETE CASCADE,
  id_personnel  INTEGER NOT NULL REFERENCES personnel(id_personnel)
);

CREATE TABLE IF NOT EXISTS lettre_signee (
  id_lettre        INTEGER PRIMARY KEY AUTOINCREMENT,
  id_demande       INTEGER NOT NULL UNIQUE REFERENCES demande(id_demande) ON DELETE CASCADE,
  reference_lettre TEXT NOT NULL,                        -- N°xxx/UDo/ENSPD/DSE/SFAIP
  chemin_brouillon TEXT NOT NULL,                        -- PDF FINAL prepare (bloc de signature inclus)
  digest_brouillon TEXT NOT NULL,                        -- SHA-256 hex de ce PDF = donnee signee par le Directeur
  prepare_le       TEXT,                                 -- date de preparation (validite limitee)
  date_document    TEXT,                                 -- date imprimee sur la lettre
  chemin_fichier   TEXT,                                 -- PDF signe
  code_verification TEXT,
  sha256           TEXT,                                 -- SHA-256 hex du PDF publie (= digest signe)
  signature        TEXT,                                 -- base64, produite hors serveur
  algo             TEXT,
  date_signature   TEXT,
  id_personnel     INTEGER REFERENCES personnel(id_personnel),
  id_certificat    INTEGER REFERENCES certificat(id_certificat),
  publiee          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notification (
  id_notification INTEGER PRIMARY KEY AUTOINCREMENT,
  role            TEXT NOT NULL CHECK (role IN ('etudiant','direction','directeur')),
  destinataire_id TEXT,                                  -- matricule (etudiant) ou NULL = tout le role
  type            TEXT NOT NULL,
  titre           TEXT NOT NULL,
  message         TEXT NOT NULL,
  date_envoi      TEXT NOT NULL DEFAULT (datetime('now')),
  lue             INTEGER NOT NULL DEFAULT 0,
  id_demande      INTEGER REFERENCES demande(id_demande) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notif_role ON notification(role, destinataire_id);

CREATE TABLE IF NOT EXISTS notification_lue (            -- lecture individuelle des notifications "par role"
  id_notification INTEGER NOT NULL REFERENCES notification(id_notification) ON DELETE CASCADE,
  id_personnel    INTEGER NOT NULL REFERENCES personnel(id_personnel),
  PRIMARY KEY (id_notification, id_personnel)
);

CREATE TABLE IF NOT EXISTS journal_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL DEFAULT (datetime('now')),
  utilisateur TEXT NOT NULL,
  role        TEXT NOT NULL,
  action      TEXT NOT NULL,
  reference   TEXT,
  detail      TEXT
);

-- Parametres modifiables par la Direction (calendrier academique des stages, etc.)
CREATE TABLE IF NOT EXISTS parametre (
  cle        TEXT PRIMARY KEY,
  valeur     TEXT NOT NULL,          -- JSON
  modifie_le TEXT,
  modifie_par TEXT
);
