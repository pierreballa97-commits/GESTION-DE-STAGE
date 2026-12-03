# ENSPD – Gestion de stage

Plateforme en ligne de demande de **lettre de recommandation de stage** à l'ENSPD (Douala) : l'étudiant dépose sa demande
avec 2 justificatifs, la Direction contrôle la conformité, le Directeur signe numériquement, la Direction vérifie le PDF signé
puis le publie, et l'étudiant le télécharge. Toute lettre publiée est vérifiable publiquement.

```
enspd-gestion-stage/
├── frontend/   React 18 + Vite (interface : 3 espaces + pages publiques)
├── backend/    Node.js + Express + SQLite (API, PDF, signature, audit)
├── scripts/    setup.js (installation en une commande)
└── package.json
```

## Démarrage rapide (Node.js 22 LTS ou 24 recommandé)

```bash
npm run setup      # installe tout, crée backend/.env, crée le compte Directeur + certificat de démo
npm run dev        # API :4000 + interface :5173  ->  ouvrir http://localhost:5173
```

Mode « production » sur un seul port : `npm run build` puis `npm start` -> http://localhost:4000

| Espace | Connexion | Premier accès |
|---|---|---|
| Étudiant | `/connexion` | inscription libre sur `/inscription` (code d'activation à 6 chiffres) |
| Direction | `/direction/connexion` | compte créé par le Directeur ; invitation par lien personnel à usage unique |
| Directeur | `/directeur/connexion` | `directeur@enspd-udo.cm` / `Directeur@2026` (à changer) |
| Vérification publique | `/verification` | référence `STG-2026-00001`… ou téléversement du PDF |

## Parcours de démonstration (≈ 5 minutes)

1. **Étudiant** : créer un compte (le code d'activation s'affiche à l'écran en mode développement), puis *Nouvelle demande* avec 2 PDF.
2. **Directeur** : *Certificat de signature* → « Remplacer le certificat » → la clé privée `.pem` est téléchargée. *Comptes Direction* → créer un agent : le lien d'invitation s'affiche (mode développement).
3. **Direction** : ouvrir le lien, définir le mot de passe, instruire le dossier (visionneuse des pièces), approuver — ou renvoyer avec un motif.
4. **Directeur** : *Signatures en attente* → signer en chargeant le fichier `.pem`.
5. **Direction** : *Lettres à publier* → lancer la vérification (6 contrôles) → publier.
6. **Étudiant** : télécharger la lettre signée. **Public** : vérifier la référence ou le PDF.

## Règles métier appliquées

Un login par espace · inscription libre réservée aux étudiants · comptes Direction par invitation à usage unique ·
une demande = une entreprise = une lettre · 2 justificatifs · retour motivé · signature uniquement sur dossier approuvé ·
**clé privée jamais sur le serveur** · « Signée – en attente de publication » (le Directeur ne télécharge ni ne publie) ·
vérification du PDF avant publication · téléchargement seulement après publication · vérification publique sans donnée personnelle.
Détail et correspondance avec le code : `backend/README.md`.

## Configuration

`backend/.env` (modèle : `backend/.env.example`) : `JWT_SECRET`, `FRONTEND_URL`, `SMTP_URL` (e-mails réels), `DB_PATH`, `MAX_FILE_MB`.
Sans `SMTP_URL`, les e-mails sont seulement journalisés, et en développement les codes/liens sont aussi renvoyés à l'écran.
**En production** : `NODE_ENV=production` (désactive ces affichages et le mode démo), `JWT_SECRET` long et secret, HTTPS obligatoire
(la signature dans le navigateur exige HTTPS ou localhost).

## Limites connues (à connaître avant une mise en service réelle)

- Signature **de type PAdES simplifié** (bloc visible + signature détachée + empreinte), pas une signature PAdES conforme eIDAS.
  Brancher une vraie autorité de certification (jeton USB/HSM, OCSP/CRL, horodatage RFC 3161) dans `backend/src/services/signature.js`.
- Base **SQLite** (fichier ; moteur `better-sqlite3` si disponible, sinon module `node:sqlite` intégré à Node 22.13+, sans compilation) : adaptée à une démonstration ou un petit volume ; pour MySQL/PostgreSQL voir `backend/docs/schema-mysql.sql`
  (non testé) et `backend/README.md`.
- Pas de champ « adresse de résidence » ni « service/contact » de l'entreprise : absents du modèle de données (MCD).
- Sauvegardes : copier `backend/data/` et `backend/uploads/`.

## Tests

`npm test` : 17 tests d'intégration backend (flux complet, contrôles d'accès, signatures RSA / Ed25519 / ECDSA navigateur).

## Dépannage Windows

- `npm run setup` affiche des « warn deprecated » ou « cleanup EPERM » : sans gravité (antivirus/OneDrive). Fermez les anciens terminaux et relancez `npm run setup`.
- Erreur `node-gyp` / `Visual Studio` : ne bloque plus l'installation (le moteur intégré à Node prend le relais). Si l'API ne démarre pas, vérifiez `node -v` (22 ou plus).
- Travaillez de préférence hors de OneDrive (ex. `C:\\projets`), qui verrouille parfois `node_modules`.
