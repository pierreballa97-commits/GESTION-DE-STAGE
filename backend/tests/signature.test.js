const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { verifyDigestSignature } = require('../src/utils/crypto');

const digest = crypto.createHash('sha256').update('document').digest('hex');
const bytes = Buffer.from(digest, 'hex');

test('signature ECDSA P-256 produite par WebCrypto (format P1363) acceptee', async () => {
  const { subtle } = crypto.webcrypto;
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const sig = Buffer.from(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, bytes)).toString('base64');
  const pem = `-----BEGIN PUBLIC KEY-----\n${Buffer.from(await subtle.exportKey('spki', kp.publicKey)).toString('base64')}\n-----END PUBLIC KEY-----\n`;
  assert.equal(verifyDigestSignature(pem, digest, sig), true);
  assert.equal(verifyDigestSignature(pem, crypto.createHash('sha256').update('autre').digest('hex'), sig), false, 'autre document refuse');
});

test('signatures Ed25519 et RSA (Node) acceptees, signature falsifiee refusee', () => {
  for (const [type, opts, algo] of [['ed25519', {}, null], ['rsa', { modulusLength: 2048 }, 'sha256']]) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync(type, opts);
    const pem = publicKey.export({ type: 'spki', format: 'pem' });
    const sig = crypto.sign(algo, bytes, privateKey);
    assert.equal(verifyDigestSignature(pem, digest, sig.toString('base64')), true, type);
    const bad = Buffer.from(sig); bad[0] ^= 0xff;
    assert.equal(verifyDigestSignature(pem, digest, bad.toString('base64')), false, `${type} falsifiee`);
  }
});
