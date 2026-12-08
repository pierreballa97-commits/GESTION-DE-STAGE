const express = require('express');
const fs = require('fs');
const crypto = require('crypto');
const { z } = require('zod');
const { db } = require('../db');
const config = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { wrap, bad, notFound, conflict } = require('../utils/errors');
const { nowIso, inDays } = require('../utils/dates');
const { randomToken, hashToken, verifCode, signAlgoFor, verifyDigestSignature, sha256Hex, algoLabel } = require('../utils/crypto');
const { audit } = require('../services/audit');
const { notify } = require('../services/notify');
const { sendMail } = require('../services/mail');
const { demandeApi } = require('../services/serializers');
const { generateLetterPdf, stampSignedPdf, writeFile } = require('../services/letter');
const visuel = require('../services/visuel');
const multer = require('multer');

const router = express.Router();
router.use(authenticate, requireRole('directeur'));

// ====================== Demandes a signer ======================
router.get('/demandes', wrap((req, res) => {
  const rows = db.prepare(`SELECT * FROM demande WHERE statut IN ('approuvee','signee','publiee') ORDER BY COALESCE(approuvee_le, date_depot) DESC`).all();
  res.json(rows.map((d) => demandeApi(d, { forRole: 'directeur' })));
}));

function loadApproved(req, allowed) {
  const d = db.prepare('SELECT * FROM demande WHERE id_demande=?').get(Number(req.params.id));
  if (!d || !['approuvee', 'signee', 'publiee'].includes(d.statut)) throw notFound('Dossier introuvable ou non approuvé par la Direction.');
  if (allowed && !allowed.includes(d.statut)) throw conflict(`Action impossible depuis le statut « ${d.statut} ».`);
  return d;
}

// ====================== Certificat du Directeur (cle PUBLIQUE uniquement) ======================
const activeCert = (idPersonnel) => db.prepare('SELECT * FROM certificat WHERE id_personnel=? AND actif=1 ORDER BY id_certificat DESC').get(idPersonnel);
const certApi = (c) => c && ({ id: c.id_certificat, serie: c.serie, autorite: c.autorite, validiteDu: c.valide_du, validiteAu: c.valide_au, revoque: !!c.revoque,
  valide: !c.revoque && new Date(c.valide_du) <= new Date() && new Date(c.valide_au) >= new Date() });

router.get('/certificat', wrap((req, res) => res.json({ certificat: certApi(activeCert(req.user.id)) || null })));

router.post('/certificat', validate(z.object({
  serie: z.string().trim().min(4).max(80), autorite: z.string().trim().min(2).max(120),
  validiteDu: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  validiteAu: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  clePublique: z.string().min(50).max(5000),
})), wrap((req, res) => {
  const b = req.body;
  let key;
  try { key = crypto.createPublicKey(b.clePublique); } catch { throw bad('Clé publique PEM invalide.'); }
  if (b.clePublique.includes('PRIVATE')) throw bad('Ne transmettez JAMAIS une clé privée : seule la clé publique est acceptée.');
  if (key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength < 2048) throw bad('Clé RSA >= 2048 bits requise.');
  if (new Date(b.validiteAu) <= new Date(b.validiteDu)) throw bad('Période de validité incohérente.');
  if (db.prepare('SELECT 1 FROM certificat WHERE serie=?').get(b.serie)) throw conflict('Un certificat porte déjà ce numéro de série.');
  db.transaction(() => {
    db.prepare('UPDATE certificat SET actif=0 WHERE id_personnel=?').run(req.user.id);
    db.prepare('INSERT INTO certificat (id_personnel, serie, autorite, valide_du, valide_au, cle_publique) VALUES (?,?,?,?,?,?)')
      .run(req.user.id, b.serie, b.autorite, new Date(b.validiteDu).toISOString(), new Date(b.validiteAu).toISOString(), b.clePublique);
  })();
  audit(req.user, 'Certificat de signature enregistré', null, b.serie);
  res.status(201).json({ certificat: certApi(activeCert(req.user.id)) });
}));

router.post('/certificat/revoquer', wrap((req, res) => {
  const c = activeCert(req.user.id);
  if (!c) throw notFound('Aucun certificat actif.');
  db.prepare('UPDATE certificat SET revoque=1 WHERE id_certificat=?').run(c.id_certificat);
  audit(req.user, 'Certificat révoqué', null, c.serie);
  res.json({ message: 'Certificat révoqué. Aucune nouvelle signature n\'est possible avant d\'en enregistrer un autre.' });
}));

// ====================== Visuel de signature : signature personnelle + cachet ======================
// Images fournies par le Directeur lui-meme ; apposees sur la lettre au moment de la signature.
const visuelUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 2 } })
  .fields([{ name: 'signature', maxCount: 1 }, { name: 'cachet', maxCount: 1 }]);

router.get('/visuel', wrap((req, res) => res.json(visuel.has(req.user.id))));

router.post('/visuel', (req, res, next) => visuelUpload(req, res, (err) => {
  if (err) return next(err.code === 'LIMIT_FILE_SIZE' ? bad('Image trop volumineuse (2 Mo maximum).') : bad('Envoi invalide.'));
  next();
}), wrap((req, res) => {
  let n = 0;
  for (const type of visuel.TYPES) {
    const f = req.files?.[type]?.[0];
    if (!f) continue;
    if (!visuel.save(req.user.id, type, f.buffer)) throw bad(`Le fichier « ${type === 'cachet' ? 'cachet' : 'signature'} » doit être une image PNG ou JPG.`);
    n += 1;
  }
  if (!n) throw bad('Aucune image reçue : envoyez la signature et/ou le cachet.');
  audit(req.user, 'Visuel de signature mis à jour', null, visuel.TYPES.filter((t) => req.files?.[t]).join(' + '));
  res.json(visuel.has(req.user.id));
}));

router.get('/visuel/:type', wrap((req, res) => {
  const buf = visuel.get(req.user.id, req.params.type);
  if (!buf) throw notFound('Aucune image enregistrée.');
  res.setHeader('Content-Type', visuel.kindOf(buf) === 'png' ? 'image/png' : 'image/jpeg');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}));

router.delete('/visuel/:type', wrap((req, res) => {
  if (!visuel.TYPES.includes(req.params.type)) throw notFound('Type inconnu.');
  visuel.remove(req.user.id, req.params.type);
  audit(req.user, 'Visuel de signature supprimé', null, req.params.type);
  res.json(visuel.has(req.user.id));
}));

// ====================== Signature ======================
function requireValidCert(userId) {
  const c = activeCert(userId);
  if (!c) throw conflict('Aucun certificat de signature enregistré.');
  if (c.revoque) throw conflict('Votre certificat est révoqué.');
  const now = Date.now();
  if (now < new Date(c.valide_du).getTime() || now > new Date(c.valide_au).getTime()) throw conflict('Votre certificat n\'est pas valide à cette date.');
  return c;
}

async function ensureDraft(d, user) {
  let l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (l) return l;
  const etu = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(d.matricule);
  const ent = db.prepare('SELECT * FROM entreprise WHERE id_entreprise=?').get(d.id_entreprise);
  const referenceLettre = `${d.reference.replace('STG-', '')}/UDo/ENSPD/DSE/SFAIP`;
  const pdf = await generateLetterPdf({ reference: d.reference, referenceLettre, etu, entreprise: ent.nom, destinataire: d.destinataire,
    adresse: [ent.adresse, ent.ville].filter(Boolean).join(', '), mission: d.mission, duree: d.duree, debut: d.date_debut_stage, fin: d.date_fin_stage, dateEmission: nowIso() });
  const file = writeFile('lettres', `${d.reference}-brouillon.pdf`, pdf);
  db.prepare(`INSERT OR IGNORE INTO lettre_signee (id_demande, reference_lettre, chemin_brouillon, digest_brouillon) VALUES (?,?,?,?)`)
    .run(d.id_demande, referenceLettre, file, sha256Hex(pdf));
  audit(user, 'Lettre générée (à signer)', d.reference);
  return db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
}

// 1) Le serveur prepare le PDF et expose l'EMPREINTE a signer. Le serveur ne signe pas.
router.post('/demandes/:id/signature/preparer', wrap(async (req, res) => {
  const d = loadApproved(req, ['approuvee']);
  const cert = requireValidCert(req.user.id);
  const l = await ensureDraft(d, req.user);
  const key = crypto.createPublicKey(cert.cle_publique);
  res.json({
    reference: d.reference, referenceLettre: l.reference_lettre,
    digest: l.digest_brouillon, algorithme: 'SHA-256', typeCle: key.asymmetricKeyType, demoSigningDisponible: config.demoServerSigning,
    instruction: 'Signez les 32 octets de ce digest (hex) avec votre clé privée, sur votre poste/dispositif sécurisé, puis envoyez la signature en base64.',
    brouillonUrl: `/api/directeur/demandes/${d.id_demande}/signature/brouillon`,
    certificat: certApi(cert), visuel: visuel.has(req.user.id),
  });
}));

router.get('/demandes/:id/signature/brouillon', wrap(async (req, res) => {
  const d = loadApproved(req);
  const l = await ensureDraft(d, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${d.reference}-a-signer.pdf"`);
  fs.createReadStream(l.chemin_brouillon).pipe(res);
}));

// 2) Reception de la signature produite hors serveur, verification, apposition.
router.post('/demandes/:id/signature', validate(z.object({ signature: z.string().min(20).max(4000).optional() })), wrap(async (req, res) => {
  const d = loadApproved(req, ['approuvee']);
  const cert = requireValidCert(req.user.id);
  const l = await ensureDraft(d, req.user);
  let signature = req.body.signature;

  if (!signature) {
    // Mode DEMO explicitement active (jamais en production) : cle de demonstration lue sur disque
    if (!config.demoServerSigning) throw bad('Signature manquante : signez le digest sur votre dispositif sécurisé (la clé privée n\'est jamais sur le serveur).');
    const priv = crypto.createPrivateKey(fs.readFileSync(config.demoKeyPath));
    signature = crypto.sign(signAlgoFor(priv), Buffer.from(l.digest_brouillon, 'hex'), priv).toString('base64');
  }
  let valid = false;
  try { valid = verifyDigestSignature(cert.cle_publique, l.digest_brouillon, signature); } catch { valid = false; }
  if (!valid) {
    audit(req.user, 'Signature rejetée (invalide)', d.reference);
    throw bad('Signature invalide pour ce document et ce certificat.');
  }

  const dateSignature = nowIso();          // horodatage serveur
  const code = verifCode();
  const signedPdf = await stampSignedPdf({
    unsignedBytes: fs.readFileSync(l.chemin_brouillon), signataire: req.user.nom, fonction: 'Directeur de l\'ENSPD',
    dateSignature, certificat: cert, digestHex: l.digest_brouillon, signatureB64: signature,
    codeVerification: code, reference: d.reference, referenceLettre: l.reference_lettre,
    signatureImage: visuel.get(req.user.id, 'signature'), cachetImage: visuel.get(req.user.id, 'cachet'),
  });
  const file = writeFile('lettres', `${d.reference}-signee.pdf`, signedPdf);
  const algo = algoLabel(crypto.createPublicKey(cert.cle_publique));

  db.transaction(() => {
    db.prepare(`UPDATE lettre_signee SET chemin_fichier=?, code_verification=?, sha256=?, signature=?, algo=?, date_signature=?, id_personnel=?, id_certificat=? WHERE id_demande=?`)
      .run(file, code, sha256Hex(signedPdf), signature, algo, dateSignature, req.user.id, cert.id_certificat, d.id_demande);
    db.prepare(`UPDATE demande SET statut='signee', signee_le=? WHERE id_demande=?`).run(dateSignature, d.id_demande);
  })();
  audit(req.user, 'Lettre signée', d.reference, `${algo} - certificat ${cert.serie}`);
  // Regle 8 : apres signature = "Signee - en attente de publication". Aucun telechargement cote Directeur.
  notify({ role: 'direction', type: 'a_publier', titre: 'Lettre signée à vérifier', message: `La lettre ${d.reference} est signée : vérifiez-la puis publiez-la.`, idDemande: d.id_demande });
  res.json(demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(d.id_demande), { forRole: 'directeur' }));
}));

// ====================== Comptes Direction (regles 2 et 3) ======================
const compteApi = (p) => ({ id: p.id_personnel, nom: `${p.prenom} ${p.nom}`.trim(), email: p.email, service: p.service || 'Service des stages', statut: p.statut, creeLe: p.date_creation, derniere: p.derniere_connexion, derniereConnexion: p.derniere_connexion });

async function invite(p) {
  const token = randomToken();
  db.prepare('UPDATE personnel SET invitation_hash=?, invitation_expire=?, statut=\'invite\' WHERE id_personnel=?').run(hashToken(token), inDays(3), p.id_personnel);
  const lien = `${config.frontendUrl}/direction/activation?token=${token}`;
  await sendMail({ to: p.email, subject: 'ENSPD - Invitation a rejoindre la Direction',
    text: `Bonjour ${p.prenom},\n\nLe Directeur vous a créé un compte "Direction". Définissez votre mot de passe via ce lien personnel (valable 72 h, usage unique) :\n${lien}\n` });
  return lien;
}

router.get('/comptes', wrap((_req, res) => {
  res.json(db.prepare(`SELECT * FROM personnel WHERE fonction='Direction' ORDER BY id_personnel DESC`).all().map(compteApi));
}));

router.post('/comptes', validate(z.object({
  nom: z.string().trim().min(2).max(60), prenom: z.string().trim().max(60).optional().default(''), email: z.string().trim().toLowerCase().email(),
  service: z.string().trim().max(60).optional().default('Service des stages'),
})), wrap(async (req, res) => {
  const b = req.body;
  if (db.prepare('SELECT 1 FROM personnel WHERE email=?').get(b.email) || db.prepare('SELECT 1 FROM etudiant WHERE email=?').get(b.email)) throw conflict('Cet e-mail est déjà utilisé.');
  const r = db.prepare(`INSERT INTO personnel (nom, prenom, email, fonction, service, statut, date_creation) VALUES (?,?,?,'Direction',?,'invite',?)`).run(b.nom, b.prenom, b.email, b.service, nowIso());
  const p = db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(r.lastInsertRowid);
  const lien = await invite(p);
  audit(req.user, 'Compte Direction créé', null, b.email);
  res.status(201).json({ compte: compteApi(db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(p.id_personnel)), ...(config.exposeDevSecrets ? { devLienInvitation: lien } : {}) });
}));

router.post('/comptes/:id/invitation', wrap(async (req, res) => {
  const p = db.prepare(`SELECT * FROM personnel WHERE id_personnel=? AND fonction='Direction'`).get(Number(req.params.id));
  if (!p) throw notFound('Compte introuvable.');
  if (p.statut === 'actif') throw conflict('Ce compte a déjà défini son mot de passe.');
  const lien = await invite(p);
  audit(req.user, 'Invitation renvoyée', null, p.email);
  res.json({ message: 'Nouvelle invitation envoyée (l\'ancien lien est invalide).', ...(config.exposeDevSecrets ? { devLienInvitation: lien } : {}) });
}));

router.patch('/comptes/:id/statut', validate(z.object({ statut: z.enum(['actif', 'desactive']) })), wrap((req, res) => {
  const p = db.prepare(`SELECT * FROM personnel WHERE id_personnel=? AND fonction='Direction'`).get(Number(req.params.id));
  if (!p) throw notFound('Compte introuvable.');
  // Reactiver un compte qui n'a jamais defini de mot de passe le remet en "invite"
  const statut = req.body.statut === 'actif' && !p.mot_de_passe ? 'invite' : req.body.statut;
  db.prepare('UPDATE personnel SET statut=? WHERE id_personnel=?').run(statut, p.id_personnel);
  audit(req.user, statut === 'desactive' ? 'Compte Direction désactivé' : 'Compte Direction réactivé', null, p.email);
  res.json(compteApi(db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(p.id_personnel)));
}));

module.exports = router;
