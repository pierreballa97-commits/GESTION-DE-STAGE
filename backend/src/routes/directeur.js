const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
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
const { generateLetterPdf, writeFile, certFingerprint } = require('../services/letter');
const { contenuPourDemande } = require('../services/lettreDonnees');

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
  empreinte: (() => { try { return certFingerprint(c.cle_publique); } catch { return null; } })(), typeCle: (() => { try { return algoLabel(crypto.createPublicKey(c.cle_publique)); } catch { return null; } })(),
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

// ====================== Signature ======================
function requireValidCert(userId) {
  const c = activeCert(userId);
  if (!c) throw conflict('Aucun certificat de signature enregistré.');
  if (c.revoque) throw conflict('Votre certificat est révoqué.');
  const now = Date.now();
  if (now < new Date(c.valide_du).getTime() || now > new Date(c.valide_au).getTime()) throw conflict('Votre certificat n\'est pas valide à cette date.');
  return c;
}

// ---- Images de signature manuscrite et de cachet du Directeur ----
const IMG_DIR = () => path.join(config.uploadDir, 'signatures');
const imagePath = (id, kind) => path.join(IMG_DIR(), `${kind}-${id}.png`);
/** Image a apposer : celle du Directeur ; en developpement seulement, le SPECIMEN fourni avec le projet. */
function imageFor(id, kind) {
  const own = imagePath(id, kind);
  if (fs.existsSync(own)) return fs.readFileSync(own);
  if (!config.isProd) {
    const demo = path.join(config.root, 'assets', `${kind}-specimen.png`);
    if (fs.existsSync(demo)) return fs.readFileSync(demo);
  }
  return null;
}
const pngUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1 } });
const isPng = (b) => b && b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

router.get('/images', wrap((req, res) => {
  const etat = (kind) => ({ personnalisee: fs.existsSync(imagePath(req.user.id, kind)), specimen: !fs.existsSync(imagePath(req.user.id, kind)) && !config.isProd });
  res.json({ signature: etat('signature'), cachet: etat('cachet') });
}));
router.get('/images/:kind', wrap((req, res) => {
  const kind = req.params.kind;
  if (!['signature', 'cachet'].includes(kind)) throw notFound('Image inconnue.');
  const buf = imageFor(req.user.id, kind);
  if (!buf) throw notFound('Aucune image enregistrée.');
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}));
router.post('/images/:kind', (req, res, next) => pngUpload.single('image')(req, res, (err) => {
  if (err) return next(err.code === 'LIMIT_FILE_SIZE' ? bad('Image trop volumineuse (1 Mo maximum).') : err);
  try {
    const kind = req.params.kind;
    if (!['signature', 'cachet'].includes(kind)) throw notFound('Image inconnue.');
    if (!isPng(req.file?.buffer)) throw bad('Format refusé : image PNG (fond transparent recommandé) uniquement.');
    fs.mkdirSync(IMG_DIR(), { recursive: true });
    fs.writeFileSync(imagePath(req.user.id, kind), req.file.buffer);
    db.prepare('UPDATE personnel SET signature_image=? WHERE id_personnel=?').run(imagePath(req.user.id, 'signature'), req.user.id);
    audit(req.user, kind === 'signature' ? 'Image de signature enregistrée' : 'Image du cachet enregistrée');
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
}));

/** Supprime une preparation non signee (fichier + ligne). */
function dropPreparation(idDemande) {
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(idDemande);
  if (!l || l.date_signature) return;
  fs.rmSync(l.chemin_brouillon, { force: true });
  db.prepare('DELETE FROM lettre_signee WHERE id_demande=?').run(idDemande);
}

const expired = (l) => !l.prepare_le || Date.now() - new Date(l.prepare_le).getTime() > config.preparationTtlMin * 60000;

/**
 * Prepare (ou reutilise) le PDF FINAL a signer : contenu, signature manuscrite, cachet,
 * certificat, code de verification et QR y figurent deja. Son SHA-256 est la donnee signee.
 */
async function ensurePrepared(d, user, cert) {
  const exist = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (exist && !exist.date_signature && !expired(exist) && exist.id_certificat === cert.id_certificat) return exist;
  dropPreparation(d.id_demande);

  const referenceLettre = `${d.reference.replace('STG-', '')}/UDo/ENSPD/DSE/SFAIP`;
  const dateDocument = nowIso();
  const contenu = contenuPourDemande(d, { referenceLettre, dateDocument });   // modele officiel + periode du calendrier
  const code = verifCode();
  const pdf = await generateLetterPdf({
    reference: d.reference, contenu, dateDocument,
    signataire: user.nom, certificat: cert, codeVerification: code,
    signatureImage: imageFor(user.id, 'signature'), cachetImage: imageFor(user.id, 'cachet'), specimen: !config.isProd,
  });
  // Deux preparations concurrentes (double clic, deux onglets) : la premiere enregistree l'emporte.
  const concurrente = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (concurrente && !concurrente.date_signature && !expired(concurrente) && concurrente.id_certificat === cert.id_certificat) return concurrente;
  const file = writeFile('lettres', `${d.reference}-a-signer-${Date.now()}-${crypto.randomInt(1e6)}.pdf`, pdf);
  const r = db.prepare(`INSERT OR IGNORE INTO lettre_signee (id_demande, reference_lettre, chemin_brouillon, digest_brouillon, code_verification, prepare_le, date_document, id_certificat)
              VALUES (?,?,?,?,?,?,?,?)`).run(d.id_demande, referenceLettre, file, sha256Hex(pdf), code, dateDocument, dateDocument, cert.id_certificat);
  if (!r.changes) { fs.rmSync(file, { force: true }); return db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande); }
  audit(user, 'Lettre préparée pour signature', d.reference, `code ${code}`);
  return db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
}

// 1) Le serveur prepare le PDF final et expose son EMPREINTE. Le serveur ne signe pas.
router.post('/demandes/:id/signature/preparer', wrap(async (req, res) => {
  const d = loadApproved(req, ['approuvee']);
  const cert = requireValidCert(req.user.id);
  const l = await ensurePrepared(d, req.user, cert);
  const key = crypto.createPublicKey(cert.cle_publique);
  res.json({
    reference: d.reference, referenceLettre: l.reference_lettre, codeVerification: l.code_verification,
    digest: l.digest_brouillon, algorithme: 'SHA-256', typeCle: key.asymmetricKeyType, demoSigningDisponible: config.demoServerSigning,
    prepareLe: l.prepare_le, expireLe: new Date(new Date(l.prepare_le).getTime() + config.preparationTtlMin * 60000).toISOString(),
    instruction: 'Signez ce digest SHA-256 avec votre clé privée, sur votre poste ou dispositif sécurisé, puis envoyez la signature en base64.',
    brouillonUrl: `/api/directeur/demandes/${d.id_demande}/signature/brouillon`,
    images: { signature: !!imageFor(req.user.id, 'signature'), cachet: !!imageFor(req.user.id, 'cachet') },
    certificat: certApi(cert),
  });
}));

// PDF exact qui sera signe puis publie (aucune modification apres signature)
router.get('/demandes/:id/signature/brouillon', wrap(async (req, res) => {
  const d = loadApproved(req);
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (!l || !fs.existsSync(l.chemin_brouillon)) throw notFound('Aucun document préparé : relancez la préparation.');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${d.reference}-a-signer.pdf"`);
  fs.createReadStream(l.chemin_brouillon).pipe(res);
}));

// 2) Reception de la signature produite hors serveur, verification, enregistrement.
router.post('/demandes/:id/signature', validate(z.object({ signature: z.string().min(20).max(4000).optional() })), wrap(async (req, res) => {
  const d = loadApproved(req, ['approuvee']);
  const cert = requireValidCert(req.user.id);
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (!l || l.date_signature) throw conflict('Aucun document préparé : relancez la préparation de la signature.');
  if (l.id_certificat !== cert.id_certificat) throw conflict('Le certificat a changé depuis la préparation : relancez la préparation.');
  if (expired(l)) throw conflict(`La préparation a expiré (${config.preparationTtlMin} min) : rechargez la page pour préparer un nouveau document.`);
  const pdf = fs.readFileSync(l.chemin_brouillon);
  if (sha256Hex(pdf) !== l.digest_brouillon) throw conflict('Le document préparé a été altéré : signature refusée.');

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

  // Le PDF publie est EXACTEMENT le PDF signe : on le renomme sans le modifier.
  const file = writeFile('lettres', `${d.reference}-signee.pdf`, pdf);
  if (file !== l.chemin_brouillon) fs.rmSync(l.chemin_brouillon, { force: true });
  const algo = algoLabel(crypto.createPublicKey(cert.cle_publique));
  const recuLe = nowIso();
  db.transaction(() => {
    db.prepare(`UPDATE lettre_signee SET chemin_brouillon=?, chemin_fichier=?, sha256=?, signature=?, algo=?, date_signature=?, id_personnel=?, id_certificat=? WHERE id_demande=?`)
      .run(file, file, l.digest_brouillon, signature, algo, l.date_document || l.prepare_le, req.user.id, cert.id_certificat, d.id_demande);
    db.prepare(`UPDATE demande SET statut='signee', signee_le=?, motif_directeur=NULL WHERE id_demande=?`).run(recuLe, d.id_demande);
  })();
  audit(req.user, 'Lettre signée', d.reference, `${algo} - certificat ${cert.serie} - code ${l.code_verification}`);
  notify({ role: 'direction', type: 'a_publier', titre: 'Lettre signée à vérifier', message: `La lettre ${d.reference} est signée : vérifiez-la puis publiez-la.`, idDemande: d.id_demande });
  res.json(demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(d.id_demande), { forRole: 'directeur' }));
}));

// 3) Le Directeur peut renvoyer un dossier approuve a la Direction (avec motif) au lieu de le signer.
router.post('/demandes/:id/renvoyer', validate(z.object({ motif: z.string().trim().min(10, 'précisez le motif (10 caractères minimum)').max(500) })), wrap((req, res) => {
  const d = loadApproved(req, ['approuvee']);
  db.transaction(() => {
    dropPreparation(d.id_demande);
    db.prepare(`UPDATE demande SET statut='en_controle', approuvee_le=NULL, motif_directeur=? WHERE id_demande=?`).run(req.body.motif, d.id_demande);
  })();
  audit(req.user, 'Dossier renvoyé à la Direction', d.reference, req.body.motif);
  notify({ role: 'direction', type: 'a_corriger', titre: 'Dossier renvoyé par le Directeur', message: `Le Directeur a renvoyé le dossier ${d.reference} : ${req.body.motif}`, idDemande: d.id_demande });
  notify({ role: 'etudiant', destinataireId: d.matricule, type: 'info', titre: 'Dossier en réexamen', message: `Votre dossier ${d.reference} fait l'objet d'un examen complémentaire par la Direction.`, idDemande: d.id_demande });
  res.json(demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(d.id_demande), { forRole: 'directeur' }));
}));

// ====================== Comptes Direction (regles 2 et 3) ======================
const compteApi = (p) => ({ id: p.id_personnel, nom: `${p.prenom} ${p.nom}`.trim(), email: p.email, service: p.service || 'Service des stages', statut: p.statut, archive: !!p.archive, dateArchivage: p.date_archivage, creeLe: p.date_creation, derniere: p.derniere_connexion, derniereConnexion: p.derniere_connexion });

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

router.patch('/comptes/:id/archive', validate(z.object({ archive: z.boolean() })), wrap((req, res) => {
  const p = db.prepare(`SELECT * FROM personnel WHERE id_personnel=? AND fonction='Direction'`).get(Number(req.params.id));
  if (!p) throw notFound('Compte introuvable.');
  const now = req.body.archive ? new Date().toISOString() : null;
  db.prepare('UPDATE personnel SET archive=?, date_archivage=? WHERE id_personnel=?').run(req.body.archive ? 1 : 0, now, p.id_personnel);
  audit(req.user, req.body.archive ? 'Compte Direction archivé' : 'Compte Direction désarchivé', null, p.email);
  res.json(compteApi(db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(p.id_personnel)));
}));

router.patch('/etudiants/:matricule/archive', validate(z.object({ archive: z.boolean() })), wrap((req, res) => {
  const e = db.prepare(`SELECT * FROM etudiant WHERE matricule=?`).get(req.params.matricule);
  if (!e) throw notFound('Étudiant introuvable.');
  const now = req.body.archive ? new Date().toISOString() : null;
  db.prepare('UPDATE etudiant SET archive=?, date_archivage=? WHERE matricule=?').run(req.body.archive ? 1 : 0, now, e.matricule);
  audit(req.user, req.body.archive ? 'Compte étudiant archivé' : 'Compte étudiant désarchivé', null, e.email);
  res.json({ matricule: e.matricule, archive: req.body.archive, dateArchivage: now });
}));

module.exports = router;
