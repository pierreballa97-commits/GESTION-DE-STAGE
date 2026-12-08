-- Version MySQL du schema (mise a jour : tronc commun, consentement, signature sur PDF final). Non testee automatiquement.
-- Version MySQL 8 du schéma (équivalente à src/db/schema.sql) -- NON TESTÉE dans cet environnement.
-- Les types des clés étrangères sont identiques à ceux des clés référencées.
CREATE TABLE etudiant (matricule VARCHAR(15) PRIMARY KEY, nom VARCHAR(60) NOT NULL, prenom VARCHAR(60) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE, mot_de_passe VARCHAR(100) NOT NULL, filiere VARCHAR(10) NOT NULL, niveau VARCHAR(5) NOT NULL,
  telephone VARCHAR(20), actif TINYINT(1) NOT NULL DEFAULT 0, code_activation VARCHAR(100), code_expire DATETIME,
  date_inscription DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, consentement_le DATETIME,
  sexe ENUM('M','F'), regime ENUM('FI','ALT','MP'));
CREATE TABLE personnel (id_personnel INT AUTO_INCREMENT PRIMARY KEY, nom VARCHAR(60) NOT NULL, prenom VARCHAR(60) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE, mot_de_passe VARCHAR(100), fonction ENUM('Direction','Directeur') NOT NULL,
  statut ENUM('actif','invite','desactive') NOT NULL DEFAULT 'invite', invitation_hash CHAR(64), invitation_expire DATETIME,
  derniere_connexion DATETIME, date_creation DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  doit_changer_mdp TINYINT(1) NOT NULL DEFAULT 0, signature_image VARCHAR(300));
CREATE TABLE certificat (id_certificat INT AUTO_INCREMENT PRIMARY KEY, id_personnel INT NOT NULL, serie VARCHAR(80) NOT NULL UNIQUE,
  autorite VARCHAR(120) NOT NULL, valide_du DATETIME NOT NULL, valide_au DATETIME NOT NULL, cle_publique TEXT NOT NULL,
  revoque TINYINT(1) NOT NULL DEFAULT 0, actif TINYINT(1) NOT NULL DEFAULT 1, FOREIGN KEY (id_personnel) REFERENCES personnel(id_personnel));
CREATE TABLE entreprise (id_entreprise INT AUTO_INCREMENT PRIMARY KEY, nom VARCHAR(120) NOT NULL, adresse VARCHAR(200), ville VARCHAR(80),
  email_contact VARCHAR(120), telephone VARCHAR(20), service VARCHAR(120));
CREATE TABLE demande (id_demande INT AUTO_INCREMENT PRIMARY KEY, reference VARCHAR(20) NOT NULL UNIQUE,
  date_depot DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, date_debut_stage DATE NOT NULL, date_fin_stage DATE NOT NULL,
  statut ENUM('brouillon','soumise','en_controle','a_corriger','approuvee','signee','publiee','refusee') NOT NULL DEFAULT 'brouillon',
  matricule VARCHAR(15) NOT NULL, id_entreprise INT NOT NULL, destinataire VARCHAR(120), mission VARCHAR(500), duree VARCHAR(40),
  motif_retour VARCHAR(500), doc_motif VARCHAR(30), soumise_le DATETIME, approuvee_le DATETIME, signee_le DATETIME, publiee_le DATETIME, motif_directeur VARCHAR(500), dest_civilite ENUM('M','F'), dest_titre ENUM('DG','D'),
  FOREIGN KEY (matricule) REFERENCES etudiant(matricule), FOREIGN KEY (id_entreprise) REFERENCES entreprise(id_entreprise));
CREATE TABLE piece_justificative (id_piece INT AUTO_INCREMENT PRIMARY KEY, type_piece ENUM('quitus','certificat_scolarite') NOT NULL, -- quitus = PDF unique quitus + recus de paiement
  nom_fichier VARCHAR(200) NOT NULL, chemin_fichier VARCHAR(300) NOT NULL, mime VARCHAR(40) NOT NULL, taille INT NOT NULL,
  date_ajout DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, id_demande INT NOT NULL, UNIQUE (id_demande, type_piece),
  FOREIGN KEY (id_demande) REFERENCES demande(id_demande) ON DELETE CASCADE);
CREATE TABLE decision (id_decision INT AUTO_INCREMENT PRIMARY KEY, resultat ENUM('approuvee','a_corriger','refusee') NOT NULL,
  motif VARCHAR(500), doc_motif VARCHAR(30), date_decision DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, id_demande INT NOT NULL, id_personnel INT NOT NULL,
  FOREIGN KEY (id_demande) REFERENCES demande(id_demande) ON DELETE CASCADE, FOREIGN KEY (id_personnel) REFERENCES personnel(id_personnel));
CREATE TABLE lettre_signee (id_lettre INT AUTO_INCREMENT PRIMARY KEY, id_demande INT NOT NULL UNIQUE, reference_lettre VARCHAR(60) NOT NULL,
  chemin_brouillon VARCHAR(300) NOT NULL, digest_brouillon CHAR(64) NOT NULL, prepare_le DATETIME, date_document DATETIME, chemin_fichier VARCHAR(300), code_verification VARCHAR(20),
  sha256 CHAR(64), signature TEXT, algo VARCHAR(20), date_signature DATETIME, id_personnel INT, id_certificat INT, publiee TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (id_demande) REFERENCES demande(id_demande) ON DELETE CASCADE,
  FOREIGN KEY (id_personnel) REFERENCES personnel(id_personnel), FOREIGN KEY (id_certificat) REFERENCES certificat(id_certificat));
CREATE TABLE notification (id_notification INT AUTO_INCREMENT PRIMARY KEY, role ENUM('etudiant','direction','directeur') NOT NULL,
  destinataire_id VARCHAR(15), type VARCHAR(30) NOT NULL, titre VARCHAR(120) NOT NULL, message VARCHAR(500) NOT NULL,
  date_envoi DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, lue TINYINT(1) NOT NULL DEFAULT 0, id_demande INT,
  FOREIGN KEY (id_demande) REFERENCES demande(id_demande) ON DELETE CASCADE);
CREATE TABLE notification_lue (id_notification INT NOT NULL, id_personnel INT NOT NULL, PRIMARY KEY (id_notification, id_personnel),
  FOREIGN KEY (id_notification) REFERENCES notification(id_notification) ON DELETE CASCADE, FOREIGN KEY (id_personnel) REFERENCES personnel(id_personnel));
CREATE TABLE jeton_reset (id INT AUTO_INCREMENT PRIMARY KEY, sujet_type ENUM('etudiant','personnel') NOT NULL, sujet_id VARCHAR(20) NOT NULL,
  token_hash CHAR(64) NOT NULL, expire DATETIME NOT NULL, utilise TINYINT(1) NOT NULL DEFAULT 0);
CREATE TABLE journal_audit (id INT AUTO_INCREMENT PRIMARY KEY, date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, utilisateur VARCHAR(120) NOT NULL,
  role VARCHAR(20) NOT NULL, action VARCHAR(120) NOT NULL, reference VARCHAR(20), detail VARCHAR(500));

-- Parametres (calendrier academique des stages, JSON)
CREATE TABLE parametre (cle VARCHAR(60) PRIMARY KEY, valeur JSON NOT NULL, modifie_le DATETIME, modifie_par VARCHAR(120));
