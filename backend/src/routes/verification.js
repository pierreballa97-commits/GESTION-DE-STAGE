const express = require('express');
const fs = require('fs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { db } = require('../db');
const { wrap, bad, notFound } = require('../utils/errors');
const { sha256Hex, verifyDigestSignature } = require('../utils/crypto');
const { verifyBuffer } = require('../services/signature');
const { certFingerprint } = require('../services/letter');

const router = express.Router();
router.use(rateLimit({ windowMs: 60 * 1000, limit: config.env === 'test' ? 1000 : 30, standardHeaders: true, legacyHeaders: false,
  message: { erreur: 'Trop de requêtes. Réessayez dans une minute.' } }));

const REF = /^STG-\d{4}-\d{5}$/;
const CODE = /^[0-9A-F]{5}-[0-9A-F]{5}$/;

/** Recherche par reference de dossier (STG-AAAA-NNNNN) ou par code de verification imprime (XXXXX-XXXXX). */
function findPublished(saisie) {
  const v = String(saisie || '').trim().toUpperCase();
  if (REF.test(v)) return db.prepare(`SELECT l.*, d.reference FROM lettre_signee l JOIN demande d USING(id_demande) WHERE d.reference=? AND l.publiee=1`).get(v);
  if (CODE.test(v)) return db.prepare(`SELECT l.*, d.reference FROM lettre_signee l JOIN demande d USING(id_demande) WHERE l.code_verification=? AND l.publiee=1`).get(v);
  return null;
}

// Regle 11 : uniquement l'authenticite (empreinte, signataire, date, certificat). Aucune donnee personnelle, aucune piece.
function publicView(l, cert, { integre, signatureOk }) {
  return {
    reference: l.reference,
    referenceLettre: l.reference_lettre,
    authentique: integre && signatureOk,
    integre, signatureValide: signatureOk,
    sha256: l.sha256,
    signataire: 'Directeur de l’ENSPD',
    dateSignature: l.date_signature,
    algorithme: l.algo,
    certificat: cert ? { serie: cert.serie, autorite: cert.autorite, empreinte: certFingerprint(cert.cle_publique), revoque: !!cert.revoque } : null,
  };
}

function check(l) {
  const cert = db.prepare('SELECT * FROM certificat WHERE id_certificat=?').get(l.id_certificat);
  let hash = null;
  try { if (fs.existsSync(l.chemin_fichier)) hash = sha256Hex(fs.readFileSync(l.chemin_fichier)); } catch { /* ko */ }
  const integre = !!hash && hash === l.sha256;
  let signatureOk = false;
  try { signatureOk = integre && verifyDigestSignature(cert.cle_publique, hash, l.signature); } catch { signatureOk = false; }
  return { cert, integre, signatureOk };
}

router.get('/:saisie', wrap((req, res) => {
  const l = findPublished(req.params.saisie);
  if (!l) throw notFound('Aucune lettre publiée ne correspond à cette référence ou à ce code.');
  const r = check(l);
  const out = publicView(l, r.cert, r);
  if (!out.authentique) out.message = 'Le document enregistré ne correspond plus à sa signature : il ne doit pas être considéré comme authentique.';
  res.json(out);
}));

// Preuve de signature telechargeable : permet une verification independante (openssl, Node, etc.)
router.get('/:saisie/preuve', wrap((req, res) => {
  const l = findPublished(req.params.saisie);
  if (!l) throw notFound('Aucune lettre publiée pour cette référence.');
  const cert = db.prepare('SELECT * FROM certificat WHERE id_certificat=?').get(l.id_certificat);
  const preuve = {
    type: 'ENSPD - preuve de signature electronique',
    reference: l.reference, referenceLettre: l.reference_lettre,
    document: { algorithme: 'SHA-256', empreinte: l.sha256 },
    signature: { algorithme: l.algo, valeurBase64: l.signature, portee: 'Signature des 32 octets de l’empreinte SHA-256 du PDF publié' },
    certificat: { serie: cert.serie, autorite: cert.autorite, valideDu: cert.valide_du, valideAu: cert.valide_au, clePublique: cert.cle_publique, empreinte: certFingerprint(cert.cle_publique) },
    dateSignature: l.date_signature,
    verification: 'sha256(fichier) == document.empreinte, puis verify(clePublique, empreinte, signature)',
  };
  res.setHeader('Content-Disposition', `attachment; filename="preuve-signature-${l.reference}.json"`);
  res.json(preuve);
}));

// Controle d'un PDF presente par un tiers (employeur) : empreinte + signature cryptographique.
const mem = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxFileBytes, files: 1 } });
router.post('/', mem.single('fichier'), wrap((req, res) => {
  if (!req.file) throw bad('Joignez le PDF à contrôler (champ « fichier »).');
  const r = verifyBuffer(req.file.buffer);
  if (!r.l) return res.json({ authentique: false, sha256: r.h, message: 'Ce fichier ne correspond à aucune lettre publiée : il a pu être modifié ou ne provient pas de la plateforme.' });
  res.json(publicView(r.l, r.cert, { integre: true, signatureOk: r.ok }));
}));

module.exports = router;
