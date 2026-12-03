// Signature dans le NAVIGATEUR (WebCrypto) : la clé privée reste sur le poste du Directeur
// et n'est jamais envoyée au serveur. Seule la signature du digest et la clé PUBLIQUE sont transmises.
// Nécessite un contexte sécurisé (https ou localhost).

const toB64 = (buf) => { let s = ''; new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toPem = (buf, label) => `-----BEGIN ${label}-----\n${toB64(buf).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
const pemBody = (pem) => pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
const hexToBytes = (hex) => Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));

export const signingSupported = () => !!(globalThis.crypto && globalThis.crypto.subtle);

/** Génère une paire ECDSA P-256 : renvoie la clé privée (PKCS#8 PEM, à conserver) et la clé publique (SPKI PEM). */
export async function generateKeyPair() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return {
    privatePem: toPem(await crypto.subtle.exportKey('pkcs8', kp.privateKey), 'PRIVATE KEY'),
    publicPem: toPem(await crypto.subtle.exportKey('spki', kp.publicKey), 'PUBLIC KEY'),
  };
}

let cached = null; // clé importée gardée en mémoire pour la session de l'onglet (jamais stockée)
export const hasKey = () => !!cached;
export const forgetKey = () => { cached = null; };

/** Importe une clé privée PKCS#8 (ECDSA P-256 ou RSA >= 2048) depuis le texte PEM. */
export async function importPrivateKey(pemText) {
  if (!pemText.includes('BEGIN PRIVATE KEY')) throw new Error('Fichier invalide : une clé privée PKCS#8 (.pem) est attendue.');
  const der = fromB64(pemBody(pemText));
  const attempts = [
    [{ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' }],
    [{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, { name: 'RSASSA-PKCS1-v1_5' }],
  ];
  for (const [importAlg, signAlg] of attempts) {
    try { cached = { key: await crypto.subtle.importKey('pkcs8', der, importAlg, false, ['sign']), signAlg }; return; } catch { /* essai suivant */ }
  }
  throw new Error('Type de clé non pris en charge par le navigateur (utilisez ECDSA P-256 ou RSA).');
}

/** Signe les 32 octets du digest SHA-256 fourni par le serveur ; renvoie la signature en base64. */
export async function signDigest(digestHex) {
  if (!cached) throw new Error('Aucune clé privée chargée.');
  return toB64(await crypto.subtle.sign(cached.signAlg, cached.key, hexToBytes(digestHex)));
}
