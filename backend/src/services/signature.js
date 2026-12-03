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

  let hashOk = false;
  try { hashOk = fs.existsSync(l.chemin_fichier) && sha256Hex(fs.readFileSync(l.chemin_fichier)) === l.sha256; } catch { /* ko */ }
  add('integrite', 'Intégrité du PDF (SHA-256 inchangé depuis la signature)', hashOk);

  let sigOk = false;
  try { sigOk = verifyDigestSignature(cert.cle_publique, l.digest_brouillon, l.signature); } catch { /* ko */ }
  add('signature', 'Signature cryptographique valide', sigOk, l.algo);

  const t = new Date(l.date_signature).getTime();
  const validAtSign = cert && t >= new Date(cert.valide_du).getTime() && t <= new Date(cert.valide_au).getTime();
  add('certificat', 'Certificat valide à la date de signature', validAtSign, cert && `${cert.serie} (${cert.valide_du.slice(0, 10)} -> ${cert.valide_au.slice(0, 10)})`);

  add('chaine', 'Certificat enregistré et rattaché au Directeur signataire', cert && cert.id_personnel === l.id_personnel,
    cert && `Autorité : ${cert.autorite}. Validation de la chaîne AC réelle : à brancher (OCSP/CRL) en production.`);
  add('revocation', 'Certificat non révoqué', cert && !cert.revoque);
  add('horodatage', 'Horodatage serveur cohérent', t <= Date.now() + 60000 && t >= new Date(cert?.valide_du || 0).getTime());

  return { ok: checks.every((c) => c.ok), checks, sha256: l.sha256, dateSignature: l.date_signature };
}
module.exports = { verifySignedLetter };
