#!/usr/bin/env node
/**
 * Simule le POSTE / DISPOSITIF SECURISE du Directeur : la cle privee reste ici, jamais sur le serveur.
 * Usage : node scripts/signer-local.js <digest-hex> [chemin-cle-privee.pem]
 * Affiche la signature base64 a envoyer a POST /api/directeur/demandes/:id/signature
 */
const fs = require('fs');
const crypto = require('crypto');
const [digest, keyPath = './demo-keys/directeur-private.pem'] = process.argv.slice(2);
if (!/^[0-9a-f]{64}$/i.test(digest || '')) { console.error('Usage: signer-local.js <digest-sha256-hex> [cle.pem]'); process.exit(1); }
const key = crypto.createPrivateKey(fs.readFileSync(keyPath));
const t = key.asymmetricKeyType;
console.log(crypto.sign(t === 'ed25519' || t === 'ed448' ? null : 'sha256', Buffer.from(digest, 'hex'), key).toString('base64'));
