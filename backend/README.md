# ENSPD – Gestion de stage : API Node.js (backend)

Backend de la plateforme de demande de lettre de recommandation de stage (ENSPD Douala).
Node.js + Express, base **SQLite** (fichier, zéro installation), JWT + bcrypt, Multer, pdf-lib, QRCode, Nodemailer, Zod.

## Démarrage

```bash
npm install
cp .env.example .env        # puis changez JWT_SECRET en production
npm run seed                # crée le Directeur + un certificat de DÉMO (clé privée dans demo-keys/)
npm start                   # http://localhost:4000
npm test                    # 24 tests d'intégration (flux complet, signature, filières, contrôles d'accès)
```

Compte Directeur initial : `directeur@enspd-udo.cm` / `Directeur@2026` (changement exigé à la première connexion).
Le frontend (dossier `../frontend`) est déjà relié à cette API.

## Règles métier → où elles sont appliquées

| # | Règle | Implémentation |
|---|-------|----------------|
| 1 | Un login par espace, pas de sélecteur de rôle | `/auth/etudiant|direction|directeur/connexion` ; un compte ne se connecte que dans son espace |
| 2 | Inscription libre = étudiants seulement | `/auth/inscription` ; comptes Direction créés par le Directeur (`/directeur/comptes`) |
| 3 | Invitation individuelle, temporaire, à usage unique | jeton aléatoire (hash SHA-256 en base), 72 h, aucun mot de passe provisoire |
| 4 | 1 demande = 1 entreprise = 1 lettre | refus (409) d'une 2e demande active pour la même entreprise |
| 5 | 2 pièces : **un seul PDF « quitus et reçus de paiement »** + certificat de scolarité ; lettre générée selon les modèles officiels | Multer (PDF/JPG/PNG, 5 Mo, contrôle du contenu réel) ; quitus + reçus : PDF unique d’au moins `QUITUS_PAGES_MIN` pages (4) dans l’ordre quitus de visite médicale, reçu, quitus d’inscription, reçu — ou les 4 pièces (`quitus_medical`, `recu_medical`, `quitus_inscription`, `recu_inscription`) réunies par le serveur en un seul PDF, nom de la pièce en tête de chaque page ; lettre : `services/modeles.js` (modèles NIV 3-4, N5 FI, N5 ALT, N5 MP) + `services/letter.js` (pdf-lib) ; période = calendrier académique (`/api/parametres/calendrier`) |
| 5b | Tous niveaux : TC1-TC2 (tronc commun) puis 3A-5A (15 filières) | `config.js` (`filieresPour`) + Zod : cohérence niveau/filière à l'inscription et au changement de niveau |
| 5c | Consentement (loi n° 2024/017) | `consentement: true` obligatoire à l'inscription, date conservée (`consentement_le`) |
| 6 | Direction : approuver ou renvoyer avec motif précis | `/direction/demandes/:id/approuver` · `renvoyer` (motif ≥ 10 car.) · `refuser` |
| 7 | Clé privée jamais sur le serveur ; signature sur le PDF FINAL | le serveur génère la lettre définitive (signature manuscrite, cachet, code, QR) puis expose son SHA-256 ; le Directeur signe ce digest dans son navigateur ; le fichier publié est le fichier signé, octet pour octet |
| 7b | Le Directeur peut renvoyer un dossier | `POST /directeur/demandes/:id/renvoyer` (motif ≥ 10 car.) → retour en contrôle, motif visible par la Direction |
| 8 | Après signature : « Signée – en attente de publication » ; Directeur sans téléchargement ni publication | statut `signee` ; `/lettre` et `/publier` interdits au Directeur |
| 9 | Direction vérifie le PDF signé puis publie | `GET …/verification-signature` (6 contrôles) ; `POST …/publier` refusé (422) si un contrôle échoue |
| 10 | Téléchargement seulement après publication | `GET /demandes/:id/lettre` → 403 tant que non publiée |
| 11 | Vérification publique sans données personnelles | `GET /verification/:ref-ou-code` : intégrité + signature recalculées ; `GET /verification/:ref/preuve` : preuve JSON (clé publique, signature) ; `POST /verification` : contrôle d'un PDF déposé |

Cycle de statuts : `brouillon → soumise → en_controle → a_corriger | approuvee | refusee → signee → publiee`.

## Signature : comment ça marche

1. `POST /directeur/demandes/:id/signature/preparer` → le serveur génère la **lettre définitive** (en-tête, corps, signature
   manuscrite et cachet du Directeur, certificat, code de vérification, QR) et renvoie son SHA-256 (`digest`), le code et
   la date d'expiration (30 min). Deux préparations concurrentes renvoient le même document.
2. Le navigateur du Directeur signe ce digest avec sa clé privée (WebCrypto ; ou `node scripts/signer-local.js <digest> <cle.pem>`).
3. `POST /directeur/demandes/:id/signature {"signature":"…"}` → le serveur vérifie la signature avec la clé publique et
   enregistre le PDF **sans le modifier**.
4. La Direction relance 6 contrôles (`GET /direction/demandes/:id/verification-signature`) avant de publier.

> **Portée juridique** : signature électronique avancée interne (certificat ENSPD auto-émis). Pour une signature qualifiée
> (loi n° 2010/021), brancher une autorité de certification agréée dans `src/services/signature.js`.
>
> **Spécimens** : en développement, la signature et le cachet de `assets/*-specimen.png` sont utilisés et la lettre porte le
> filigrane « SPÉCIMEN – DÉMONSTRATION ». En production, seules les images téléversées par le Directeur sont apposées.

## Endpoints

Authentification : en-tête `Authorization: Bearer <token>`. Erreurs : `{ "erreur": "...", "details": [...] }`.

**Public**
- `GET /api/sante` · `GET /api/constantes`
- `GET /api/verification/:reference-ou-code` · `GET /api/verification/:reference/preuve` · `POST /api/verification` (multipart `fichier`)

**Auth** (`/api/auth`)
- `POST /inscription` · `POST /activation {email,code}` · `POST /activation/renvoyer`
- `POST /etudiant/connexion {identifiant,password}` · `POST /direction/connexion {email,password}` · `POST /directeur/connexion`
- `GET /invitation/:token` · `POST /invitation/:token {password}` (première connexion Direction)
- `POST /mot-de-passe-oublie {email}` · `POST /reinitialiser {token,password}`
- `GET|PATCH /moi` · `POST /moi/mot-de-passe {actuel,nouveau}`

**Étudiant** (`/api/demandes`, multipart pour création/modification)
- `GET /` · `POST /` (champs : entreprise, adresse, ville, emailEntreprise, destCivilite `M|F`, destTitre `DG|D`, mission, debut, fin (seulement si la période du niveau n’est pas fixée), soumettre ; fichiers `quitus` (PDF unique) ou `quitus_medical` + `recu_medical` + `quitus_inscription` + `recu_inscription`, et `certificat_scolarite`)
- `POST /apercu-lettre` · `GET /:id/apercu-lettre` : contenu exact de la lettre (même texte que le PDF)
- `GET /:id` · `PUT /:id` (brouillon ou à corriger) · `POST /:id/soumettre` · `DELETE /:id` (brouillon)
- `GET /:id/pieces/:idPiece` · `GET /:id/lettre` (après publication)

**Direction** (`/api/direction`)
- `GET /stats` · `GET /demandes?statut=&q=` · `GET /demandes/:id`
- `POST /demandes/:id/controle|approuver|renvoyer|refuser|publier|anomalie` · `GET /demandes/:id/verification-signature` · `GET /demandes/:id/lettre`

**Directeur** (`/api/directeur`)
- `GET /demandes` (dossiers approuvés et suivants)
- `GET|POST /certificat` · `POST /certificat/revoquer`
- `POST /demandes/:id/signature/preparer` · `GET /demandes/:id/signature/brouillon` · `POST /demandes/:id/signature` · `POST /demandes/:id/renvoyer`
- `GET /images` · `GET|POST /images/signature|cachet` (PNG, 1 Mo)
- `GET|POST /comptes` · `POST /comptes/:id/invitation` · `PATCH /comptes/:id/statut`

**Transverse** : `GET /api/notifications` · `POST /api/notifications/lues` · `POST /api/notifications/:id/lue` · `GET /api/journal?limite=&q=` (Direction, Directeur)

Les objets « demande » reprennent les noms du frontend (`id` = référence `STG-2026-00001`, `etu{}`, `entreprise`, `destinataire`, `mission`, `duree`, `debut`, `fin`, `statut`, `soumiseLe`, `approuveeLe`, `signeLe`, `publieeLe`, `motif`, `docMotif`, `certificat`), plus `idDemande` (id numérique pour les URLs) et `pieces[]`.

## Signature depuis l'interface (déjà branchée)

Page **Directeur → Certificat de signature** : « Créer mon certificat » génère une paire de clés ECDSA P-256 *dans le navigateur*,
envoie la clé publique au serveur et télécharge la clé privée (`.pem`) sur votre poste.
Page **Signer** : on charge ce fichier `.pem`, le navigateur signe le digest et n'envoie que la signature.
`scripts/signer-local.js` reste disponible pour signer en ligne de commande (tests, Postman).

## Sécurité en place
bcrypt (coût 12) · mot de passe initial du Directeur à changer · JWT court (8 h) relu en base à chaque requête (compte désactivé = coupé aussitôt) · limitation de débit sur la connexion, l'inscription, les mots de passe et la vérification publique (pas sur le profil) · helmet · CORS restreint · validation Zod · requêtes SQL paramétrées · fichiers renommés (UUID), type MIME **et** signature binaire contrôlés · réponses neutres (mot de passe oublié, 404 plutôt que 403 sur les dossiers d'autrui) · journal d'audit de chaque action sensible.

## Passer à MySQL / PostgreSQL
Le schéma (`src/db/schema.sql`) suit le MLD ; `docs/schema-mysql.sql` en donne une version MySQL (non testée ici). Les requêtes sont du SQL standard, mais `better-sqlite3` est synchrone : pour MySQL il faut remplacer `src/db/index.js` par `mysql2/promise` et passer les accès en `await`.

## Structure
```
src/ app.js server.js config.js
  db/ schema.sql index.js seed.js
  middleware/ auth validate upload errors
  routes/ auth demandes direction directeur notifications journal verification
  services/ letter(PDF definitif) signature mail audit notify serializers
  assets/ logo, signature-specimen.png, cachet-specimen.png
  utils/ crypto dates errors
scripts/signer-local.js   (poste du Directeur simulé)
tests/flux-complet.test.js signature.test.js
```

## Modèles officiels de lettre (DSE / SFAIP)

| Niveau | Modèle | Particularités |
|---|---|---|
| 1, 2, 3, 4 | `RECOMMANDATION_NIV_3_&_4` | « Monsieur le Directeur / The Manager » par défaut, durée et période du calendrier |
| 5 – Cursus Ingénieur Formation initiale | `Recommandation_N5_FI_ING` | bandeau « CURSUS INGENIEUR FORMATION INITIALE », « Monsieur le Directeur Général » par défaut |
| 5 – Cursus Ingénieur Alternance | `Recommandation_ALT` | bandeau « CURSUS INGENIEUR ALTERNANCE » |
| 5 – Cursus Master professionnel | `Recommandation_MP` | bandeau « CURSUS MASTER PROFESSIONNEL » |

Les parties en rouge des modèles sont remplacées par les données du dossier : accords (étudiant / étudiante, il / elle, him / her…)
selon le **sexe** de l’étudiant, **titre et civilité** du destinataire, **nom de l’entreprise**, nom, niveau et filière.
Le reste du texte est repris mot pour mot. La **période** (« du 08 février au 02 juillet 2027 ») et la durée (« cinq (05) mois »)
viennent du **calendrier des stages** renseigné par la Direction (menu *Calendrier des stages*) : sans période fixée pour un niveau,
ses dossiers ne peuvent être ni approuvés ni signés.

- `GET /api/parametres/calendrier` · `PUT /api/parametres/calendrier` (Direction, Directeur) : `{ annee, periodes: { TC1|TC2|3A|4A|5A: { debut, fin, mois } | null } }`
