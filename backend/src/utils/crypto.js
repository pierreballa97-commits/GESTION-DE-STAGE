const crypto = require('crypto');
const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const hashToken = (t) => sha256Hex(Buffer.from(t, 'utf8'));
const code6 = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const verifCode = () => crypto.randomBytes(5).toString('hex').toUpperCase().replace(/(.{5})(.{5})/, '$1-$2');

// Algorithme de signature selon le type de cle (contrat partage avec le poste du Directeur)
function signAlgoFor(keyObject) {
  const t = keyObject.asymmetricKeyType;
  return t === 'ed25519' || t === 'ed448' ? null : 'sha256';
}
// Accepte les signatures ECDSA au format DER (Node/OpenSSL) comme IEEE-P1363 (WebCrypto du navigateur).
function verifyDigestSignature(publicKeyPem, digestHex, signatureB64) {
  const key = crypto.createPublicKey(publicKeyPem);
  const data = Buffer.from(digestHex, 'hex');
  const sig = Buffer.from(signatureB64, 'base64');
  const algo = signAlgoFor(key);
  if (crypto.verify(algo, data, key, sig)) return true;
  if (key.asymmetricKeyType === 'ec') return crypto.verify(algo, data, { key, dsaEncoding: 'ieee-p1363' }, sig);
  return false;
}
function algoLabel(keyObject) {
  const t = keyObject.asymmetricKeyType;
  return t === 'rsa' ? 'RSA-SHA256' : t === 'ec' ? 'ECDSA-SHA256' : t.toUpperCase();
}
module.exports = { sha256Hex, randomToken, hashToken, code6, verifCode, signAlgoFor, verifyDigestSignature, algoLabel };
