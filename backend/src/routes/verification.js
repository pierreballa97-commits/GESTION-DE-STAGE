const express = require('express');
const fs = require('fs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { db } = require('../db');
const { wrap, bad, notFound } = require('../utils/errors');
const { sha256Hex } = require('../utils/crypto');

const router = express.Router();
router.use(rateLimit({ windowMs: 60 * 1000, limit: config.env === 'test' ? 1000 : 30, standardHeaders: true, legacyHeaders: false,
  message: { erreur: 'Trop de requetes.' } }));

// Regle 11 : uniquement reference + authenticite (SHA-256, signataire, date). Aucune donnee personnelle, aucune piece.
function publicView(l, reference) {
  const signataire = db.prepare('SELECT prenom, nom FROM personnel WHERE id_personnel=?').get(l.id_personnel);
  return {
    reference, authentique: true,
    sha256: l.sha256, signataire: 'Directeur de l\'ENSPD', signataireNom: `${signataire.prenom} ${signataire.nom}`.trim(),
    dateSignature: l.date_signature, algorithme: l.algo, referenceLettre: l.reference_lettre,
  };
}

router.get('/:reference', wrap((req, res) => {
  const ref = String(req.params.reference).toUpperCase();
  if (!/^STG-\d{4}-\d{5}$/.test(ref)) throw notFound('Référence inconnue.');
  const l = db.prepare(`SELECT l.* FROM lettre_signee l JOIN demande d USING(id_demande) WHERE d.reference=? AND l.publiee=1`).get(ref);
  if (!l) throw notFound('Aucune lettre publiée pour cette référence.');
  // On re-verifie que le fichier stocke correspond toujours a l'empreinte enregistree
  const intact = fs.existsSync(l.chemin_fichier) && sha256Hex(fs.readFileSync(l.chemin_fichier)) === l.sha256;
  if (!intact) return res.status(200).json({ reference: ref, authentique: false, message: 'Le document stocké ne correspond plus à l\'empreinte enregistrée.' });
  res.json(publicView(l, ref));
}));

// Controle d'un PDF presente par un tiers (employeur) : compare son empreinte aux lettres publiees.
const mem = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxFileBytes, files: 1 } });
router.post('/', mem.single('fichier'), wrap((req, res) => {
  if (!req.file) throw bad('Joignez le PDF à contrôler (champ « fichier »).');
  const h = sha256Hex(req.file.buffer);
  const l = db.prepare(`SELECT l.*, d.reference FROM lettre_signee l JOIN demande d USING(id_demande) WHERE l.sha256=? AND l.publiee=1`).get(h);
  if (!l) return res.json({ authentique: false, sha256: h, message: 'Aucune lettre publiée ne correspond à ce document.' });
  res.json(publicView(l, l.reference));
}));

module.exports = router;
