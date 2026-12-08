# ENSPD – Gestion de stage : API Node.js (backend)

Backend de la plateforme de demande de lettre de recommandation de stage (ENSPD Douala).
Node.js + Express, base **SQLite** (fichier, zéro installation), JWT + bcrypt, Multer, pdf-lib, QRCode, Nodemailer, Zod.

## Démarrage

```bash
npm install
cp .env.example .env        # puis changez JWT_SECRET en production
npm run seed                # crée le Directeur + un certificat de DÉMO (clé privée dans demo-keys/)
npm start                   # http://localhost:4000
npm test                    # 15 tests d'intégration (flux complet + contrôles d'accès)
```

Compte Directeur initial : `directeur@enspd-udo.cm` / `Directeur@2026` (à changer).
Le frontend (dossier `../frontend`) est déjà relié à cette API.

## Règles métier → où elles sont appliquées

| # | Règle | Implémentation |
|---|-------|----------------|
| 1 | Un login par espace, pas de sélecteur de rôle | `/auth/etudiant|direction|directeur/connexion` ; un compte ne se connecte que dans son espace |
| 2 | Inscription libre = étudiants seulement | `/auth/inscription` ; comptes Direction créés par le Directeur (`/directeur/comptes`) |
| 3 | Invitation individuelle, temporaire, à usage unique | jeton aléatoire (hash SHA-256 en base), 72 h, aucun mot de passe provisoire |
| 4 | 1 demande = 1 entreprise = 1 lettre | refus (409) d'une 2e demande active pour la même entreprise |
| 5 | 5 pièces (quitus et reçu de la pension, quitus et reçu de la visite médicale, certificat de scolarité), lettre générée | Multer (PDF/JPG/PNG, 5 Mo, contrôle du contenu réel) ; PDF généré avec pdf-lib |
| 6 | Direction : approuver ou renvoyer avec motif précis | `/direction/demandes/:id/approuver` · `renvoyer` (motif ≥ 10 car.) · `refuser` |
| 7 | Clé privée jamais sur le serveur | le serveur ne stocke que la **clé publique** ; il fournit le *digest* à signer, le Directeur signe sur son poste/dispositif et renvoie la signature, vérifiée côté serveur |
| 8 | Après signature : « Signée – en attente de publication » ; Directeur sans téléchargement ni publication | statut `signee` ; `/lettre` et `/publier` interdits au Directeur |
| 9 | Direction vérifie le PDF signé puis publie | `GET …/verification-signature` (6 contrôles) ; `POST …/publier` refusé (422) si un contrôle échoue |
| 10 | Téléchargement seulement après publication | `GET /demandes/:id/lettre` → 403 tant que non publiée |
| 11 | Vérification publique sans données personnelles | `GET /verification/:ref` : référence, SHA-256, signataire, date uniquement |

Cycle de statuts : `brouillon → soumise → en_controle → a_corriger | approuvee | refusee → signee → publiee`.

## Signature : comment ça marche (et ses limites)

1. `POST /directeur/demandes/:id/signature/preparer` → le serveur génère le PDF et renvoie `digest` (SHA-256).
2. Sur **son poste** : `node scripts/signer-local.js <digest> demo-keys/directeur-private.pem` → signature base64
   (en production : jeton USB / HSM / application de signature).
3. `POST /directeur/demandes/:id/signature {"signature":"…"}` → le serveur vérifie avec la clé publique du certificat,
   horodate, appose le bloc visuel + QR, calcule le SHA-256 final.

> **Honnêteté technique** : c'est une signature détachée **de type PAdES simplifié** (bloc visible + signature
> conservée en base + empreinte), pas une signature PAdES-B/T/LT conforme eIDAS. La validation de la chaîne
> d'une vraie autorité de certification (OCSP/CRL, horodatage RFC 3161) est à brancher dans
> `src/services/signature.js`. Le contrôle « chaîne de confiance » vérifie ici que le certificat est enregistré
> et rattaché au Directeur.
>
> **Mode démo** : `DEMO_SERVER_SIGNING=true` permet de signer depuis l'interface sans poste dédié, avec la clé de
> démonstration. Désactivé par défaut et **impossible en production**.

## Endpoints

Authentification : en-tête `Authorization: Bearer <token>`. Erreurs : `{ "erreur": "...", "details": [...] }`.

**Public**
- `GET /api/sante` · `GET /api/constantes`
- `GET /api/verification/:reference` · `POST /api/verification` (multipart `fichier` : contrôle d'un PDF)

**Auth** (`/api/auth`)
- `POST /inscription` · `POST /activation {email,code}` · `POST /activation/renvoyer`
- `POST /etudiant/connexion {identifiant,password}` · `POST /direction/connexion {email,password}` · `POST /directeur/connexion`
- `GET /invitation/:token` · `POST /invitation/:token {password}` (première connexion Direction)
- `POST /mot-de-passe-oublie {email}` · `POST /reinitialiser {token,password}`
- `GET|PATCH /moi` · `POST /moi/mot-de-passe {actuel,nouveau}`

**Étudiant** (`/api/demandes`, multipart pour création/modification)
- `GET /` · `POST /` (champs : entreprise, adresse, ville, emailEntreprise, destinataire, mission, duree, debut, fin, soumettre ; fichiers `quitus_pension`, `recu_pension`, `quitus_medical`, `recu_medical`, `certificat_scolarite`)
- `GET /:id` · `PUT /:id` (brouillon ou à corriger) · `POST /:id/soumettre` · `DELETE /:id` (brouillon)
- `GET /:id/pieces/:idPiece` · `GET /:id/lettre` (après publication)

**Direction** (`/api/direction`)
- `GET /stats` · `GET /demandes?statut=&q=` · `GET /demandes/:id`
- `POST /demandes/:id/controle|approuver|renvoyer|refuser|publier` · `GET /demandes/:id/verification-signature`

**Directeur** (`/api/directeur`)
- `GET /demandes` (dossiers approuvés et suivants)
- `GET|POST /certificat` · `POST /certificat/revoquer`
- `POST /demandes/:id/signature/preparer` · `GET /demandes/:id/signature/brouillon` · `POST /demandes/:id/signature`
- `GET|POST /comptes` · `POST /comptes/:id/invitation` · `PATCH /comptes/:id/statut`

**Transverse** : `GET /api/notifications` · `POST /api/notifications/lues` · `POST /api/notifications/:id/lue` · `GET /api/journal?limite=&q=` (Direction, Directeur)

Les objets « demande » reprennent les noms du frontend (`id` = référence `STG-2026-00001`, `etu{}`, `entreprise`, `destinataire`, `mission`, `duree`, `debut`, `fin`, `statut`, `soumiseLe`, `approuveeLe`, `signeLe`, `publieeLe`, `motif`, `docMotif`, `certificat`), plus `idDemande` (id numérique pour les URLs) et `pieces[]`.

## Signature depuis l'interface (déjà branchée)

Page **Directeur → Certificat de signature** : « Créer mon certificat » génère une paire de clés ECDSA P-256 *dans le navigateur*,
envoie la clé publique au serveur et télécharge la clé privée (`.pem`) sur votre poste.
Page **Signer** : on charge ce fichier `.pem`, le navigateur signe le digest et n'envoie que la signature.
`scripts/signer-local.js` reste disponible pour signer en ligne de commande (tests, Postman).

## Sécurité en place
bcrypt (coût 12) · JWT court (8 h) relu en base à chaque requête (compte désactivé = coupé aussitôt) · limitation de débit sur l'auth et la vérification publique · helmet · CORS restreint · validation Zod · requêtes SQL paramétrées · fichiers renommés (UUID), type MIME **et** signature binaire contrôlés · réponses neutres (mot de passe oublié, 404 plutôt que 403 sur les dossiers d'autrui) · journal d'audit de chaque action sensible.

## Passer à MySQL / PostgreSQL
Le schéma (`src/db/schema.sql`) suit le MLD ; `docs/schema-mysql.sql` en donne une version MySQL (non testée ici). Les requêtes sont du SQL standard, mais `better-sqlite3` est synchrone : pour MySQL il faut remplacer `src/db/index.js` par `mysql2/promise` et passer les accès en `await`.

## Structure
```
src/ app.js server.js config.js
  db/ schema.sql index.js seed.js
  middleware/ auth validate upload errors
  routes/ auth demandes direction directeur notifications journal verification
  services/ letter(PDF) signature mail audit notify serializers
  utils/ crypto dates errors
scripts/signer-local.js   (poste du Directeur simulé)
tests/flux-complet.test.js
```
