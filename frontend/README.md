# Frontend – ENSPD Gestion de stage

React 18 + Vite + react-router. Il dialogue avec le backend Node/Express via `src/api/client.js`
(jeton JWT conservé dans `sessionStorage`, envoyé en `Authorization: Bearer`).

```bash
npm install
npm run dev      # http://localhost:5173  (le proxy Vite relaie /api vers http://localhost:4000)
npm run build    # production -> dist/ (servi automatiquement par le backend s'il est présent)
```

Variables (`.env`, facultatif) : `VITE_API_URL` pour un backend hébergé ailleurs, `VITE_BACKEND_URL` pour changer la cible du proxy de développement.

## Où est le lien avec le backend

| Fichier | Rôle |
|---|---|
| `src/api/client.js` | `fetch` unique : jeton, erreurs lisibles, fichiers protégés (blob) |
| `src/context/AuthContext.jsx` | connexion par espace, session, déconnexion automatique si le jeton expire |
| `src/context/StageContext.jsx` | charge demandes / notifications / comptes / journal selon le rôle, actualisation toutes les 20 s, toutes les actions métier |
| `src/crypto/signing.js` | génération de clés et signature **dans le navigateur** (WebCrypto) |
| `src/components/PieceViewer.jsx` | affiche les justificatifs stockés par le backend |
