const fs = require('fs');
const { db } = require('../db');
const { sha256Hex, verifyDigestSignature } = require('../utils/crypto');

/**
 * Controles effectues par la Direction avant publication (regle 9) :
 * integrite, signature, certificat, chaine de confiance, revocation, horodatage.
 */
function verifySignedLetter(idDemande) {
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(idDemande);
  const checks = [];
  const add = (code, libelle, ok, detail) => checks.push({ code, libelle, ok: !!ok, detail });
  if (!l || !l.date_signature || !l.chemin_fichier) return { ok: false, checks: [{ code: 'presence', libelle: 'Lettre signée présente', ok: false }] };
  const cert = db.prepare('SELECT * FROM certificat WHERE id_certificat=?').get(l.id_certificat);

  let hashActuel = null;
  try { if (fs.existsSync(l.chemin_fichier)) hashActuel = sha256Hex(fs.readFileSync(l.chemin_fichier)); } catch { /* ko */ }
  add('integrite', 'Intégrité : le PDF stocké est exactement celui qui a été signé', !!hashActuel && hashActuel === l.sha256 && l.sha256 === l.digest_brouillon,
    hashActuel ? `SHA-256 ${hashActuel.slice(0, 16)}…` : 'fichier introuvable');

  // La signature porte sur le SHA-256 du fichier publie lui-meme (et non sur un brouillon)
  let sigOk = false;
  try { sigOk = !!hashActuel && verifyDigestSignature(cert.cle_publique, hashActuel, l.signature); } catch { /* ko */ }
  add('signature', 'Signature cryptographique du Directeur valide sur ce fichier', sigOk, l.algo);

  const t = new Date(l.date_signature).getTime();
  const validAtSign = cert && t >= new Date(cert.valide_du).getTime() && t <= new Date(cert.valide_au).getTime();
  add('certificat', 'Certificat valide à la date de signature', validAtSign, cert && `${cert.serie} (${cert.valide_du.slice(0, 10)} -> ${cert.valide_au.slice(0, 10)})`);

  add('chaine', 'Certificat enregistré et rattaché au Directeur signataire', cert && cert.id_personnel === l.id_personnel,
    cert && `Autorité : ${cert.autorite}. Validation de la chaîne AC réelle : à brancher (OCSP/CRL) en production.`);
  add('revocation', 'Certificat non révoqué', cert && !cert.revoque);
  add('horodatage', 'Horodatage serveur cohérent', t <= Date.now() + 60000 && t >= new Date(cert?.valide_du || 0).getTime());

  return { ok: checks.every((c) => c.ok), checks, sha256: l.sha256, dateSignature: l.date_signature };
}
/** Verification autonome d'un PDF quelconque (verification publique) : empreinte + signature. */
function verifyBuffer(buf) {
  const h = sha256Hex(buf);
  const l = db.prepare(`SELECT l.*, d.reference FROM lettre_signee l JOIN demande d USING(id_demande) WHERE l.sha256=? AND l.publiee=1`).get(h);
  if (!l) return { h, l: null, ok: false };
  const cert = db.prepare('SELECT * FROM certificat WHERE id_certificat=?').get(l.id_certificat);
  let ok = false;
  try { ok = verifyDigestSignature(cert.cle_publique, h, l.signature); } catch { ok = false; }
  return { h, l, cert, ok };
}
module.exports = { verifySignedLetter, verifyBuffer };
