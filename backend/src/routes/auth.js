const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { db } = require('../db');
const { signToken, authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { wrap, bad, unauthorized, forbidden, notFound } = require('../utils/errors');
const { code6, randomToken, hashToken } = require('../utils/crypto');
const { nowIso, inMinutes, isPast } = require('../utils/dates');
const { sendMail } = require('../services/mail');
const { audit } = require('../services/audit');

const router = express.Router();
// Limitation de debit UNIQUEMENT sur les operations sensibles (connexion, inscription, codes, mots de passe).
// Les routes de profil (/moi) n'y sont pas soumises : une demonstration ne peut plus etre bloquee par erreur.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.env === 'test' ? 1000 : Number(process.env.AUTH_RATE_LIMIT || 60),
  standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
  message: { erreur: 'Trop de tentatives infructueuses. Réessayez dans quelques minutes.' } });

const password = z.string().min(8, '8 caractères minimum').max(72).regex(/[A-Za-z]/, 'au moins une lettre').regex(/\d/, 'au moins un chiffre');
const email = z.string().trim().toLowerCase().email('e-mail invalide');
const phone = z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, 'téléphone invalide'));
const DUMMY = bcrypt.hashSync('dummy-password-for-timing', 4);

const staffUser = (p) => ({ role: p.fonction === 'Directeur' ? 'directeur' : 'direction', id: p.id_personnel, nom: `${p.prenom} ${p.nom}`.trim(), email: p.email, fonction: p.fonction,
  sous: p.fonction === 'Directeur' ? 'Directeur' : (p.service || 'Agent Direction'), doitChangerMdp: !!p.doit_changer_mdp });
const etuUser = (e) => ({ role: 'etudiant', id: e.matricule, matricule: e.matricule, nom: `${e.prenom} ${e.nom}`, prenom: e.prenom, email: e.email, filiere: e.filiere,
  niveau: e.niveau, niveauLibelle: config.niveauLibelle(e.niveau), telephone: e.telephone, tel: e.telephone || '',
  sexe: e.sexe || null, regime: e.regime || null });

// Coherence niveau / filiere : tronc commun en niveaux 1-2, filiere de specialite en niveaux 3-5
const parcours = (b, ctx) => {
  if (b.niveau && b.filiere && !config.filieresPour(b.niveau).includes(b.filiere)) {
    ctx.addIssue({ code: 'custom', path: ['filiere'], message: ['TC1', 'TC2'].includes(b.niveau)
      ? 'en niveaux 1 et 2, choisissez le tronc commun de votre cursus' : 'à partir du niveau 3, choisissez votre filière de spécialité' });
  }
};
const sexeZ = z.enum(['M', 'F'], { error: 'indiquez Masculin ou Féminin' });
const regimeZ = z.preprocess((v) => (v === '' ? null : v), z.enum(['FI', 'ALT', 'MP'], { error: 'régime inconnu' }).nullable());
const filiereZ = z.string().trim().transform((v) => config.normFiliere(v)).pipe(z.enum(config.filieres, { error: 'filière inconnue' }));

// ---------- Inscription libre (etudiants uniquement) ----------
router.post('/inscription', limiter, validate(z.object({
  matricule: z.string().trim().toUpperCase().regex(/^\d{2}G\d{5}$/, 'matricule invalide : année d’entrée + G + 5 chiffres (ex. 23G00587)'),
  nom: z.string().trim().min(2).max(60), prenom: z.string().trim().min(2).max(60),
  email, password, niveau: z.enum(config.niveaux, { error: 'niveau inconnu' }),
  filiere: filiereZ,
  sexe: sexeZ,
  regime: regimeZ.optional(),
  telephone: phone.optional(),
  // Loi n° 2024/017 : le traitement des donnees personnelles exige un consentement prealable
  consentement: z.literal(true, { error: 'le consentement au traitement des données personnelles est obligatoire' }),
}).superRefine(parcours)), wrap(async (req, res) => {
  const b = req.body;
  const dup = db.prepare('SELECT matricule, actif FROM etudiant WHERE matricule=? OR email=?').get(b.matricule, b.email);
  if (dup && dup.actif) throw bad('Un compte existe déjà avec ce matricule ou cet e-mail.');
  const code = code6();
  const hash = bcrypt.hashSync(b.password, config.bcryptRounds);
  if (dup) { // compte non active : on le met a jour (nouvelle tentative d'inscription)
    db.prepare(`UPDATE etudiant SET matricule=?, nom=?, prenom=?, email=?, mot_de_passe=?, filiere=?, niveau=?, telephone=?, code_activation=?, code_expire=?, consentement_le=?, sexe=?, regime=? WHERE matricule=?`)
      .run(b.matricule, b.nom, b.prenom, b.email, hash, b.filiere, b.niveau, b.telephone ?? null, bcrypt.hashSync(code, 4), inMinutes(15), nowIso(), b.sexe, b.regime ?? null, dup.matricule);
  } else {
    db.prepare(`INSERT INTO etudiant (matricule, nom, prenom, email, mot_de_passe, filiere, niveau, telephone, actif, code_activation, code_expire, consentement_le, sexe, regime)
                VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?)`)
      .run(b.matricule, b.nom, b.prenom, b.email, hash, b.filiere, b.niveau, b.telephone ?? null, bcrypt.hashSync(code, 4), inMinutes(15), nowIso(), b.sexe, b.regime ?? null);
  }
  await sendMail({ to: b.email, subject: 'ENSPD - Code d\'activation de votre compte',
    text: `Bonjour ${b.prenom},\n\nVotre code d'activation (valable 15 minutes) : ${code}\n\nENSPD - Gestion de stage` });
  audit({ nom: `${b.prenom} ${b.nom}`, role: 'etudiant' }, 'Inscription étudiant', null, b.matricule);
  res.status(201).json({ message: 'Compte créé. Un code d\'activation a 6 chiffres a été envoyé par e-mail.',
    ...(config.exposeDevSecrets ? { devCode: code } : {}) });
}));

router.post('/activation', limiter, validate(z.object({ email, code: z.string().regex(/^\d{6}$/, 'code à 6 chiffres') })), wrap((req, res) => {
  const e = db.prepare('SELECT * FROM etudiant WHERE email=?').get(req.body.email);
  const ok = e && !e.actif && e.code_activation && !isPast(e.code_expire) && bcrypt.compareSync(req.body.code, e.code_activation);
  if (!ok) throw bad('Code invalide ou expiré.');
  db.prepare('UPDATE etudiant SET actif=1, code_activation=NULL, code_expire=NULL WHERE matricule=?').run(e.matricule);
  audit({ nom: `${e.prenom} ${e.nom}`, role: 'etudiant' }, 'Activation du compte', null, e.matricule);
  const user = etuUser({ ...e, actif: 1 });
  res.json({ token: signToken(user), user });
}));

router.post('/activation/renvoyer', limiter, validate(z.object({ email })), wrap(async (req, res) => {
  const e = db.prepare('SELECT * FROM etudiant WHERE email=? AND actif=0').get(req.body.email);
  let code;
  if (e) {
    code = code6();
    db.prepare('UPDATE etudiant SET code_activation=?, code_expire=? WHERE matricule=?').run(bcrypt.hashSync(code, 4), inMinutes(15), e.matricule);
    await sendMail({ to: e.email, subject: 'ENSPD - Nouveau code d\'activation', text: `Votre nouveau code (15 minutes) : ${code}` });
  }
  res.json({ message: 'Si un compte en attente existe, un nouveau code a été envoyé.', ...(config.exposeDevSecrets && code ? { devCode: code } : {}) });
}));

// ---------- Connexions : un espace = une connexion (pas de choix de role) ----------
router.post('/etudiant/connexion', limiter, validate(z.object({ identifiant: z.string().trim().min(3), password: z.string().min(1) })), wrap((req, res) => {
  const e = db.prepare('SELECT * FROM etudiant WHERE matricule=? OR email=?').get(req.body.identifiant.toUpperCase(), req.body.identifiant.toLowerCase());
  const ok = bcrypt.compareSync(req.body.password, e?.mot_de_passe || DUMMY) && e;
  if (!ok) { audit({ nom: req.body.identifiant, role: 'etudiant' }, 'Échec de connexion'); throw unauthorized('Identifiants invalides.'); }
  if (!e.actif) throw forbidden('Compte non activé : saisissez le code reçu par e-mail.');
  audit({ nom: `${e.prenom} ${e.nom}`, role: 'etudiant' }, 'Connexion');
  const user = etuUser(e);
  res.json({ token: signToken(user), user });
}));

function staffLogin(fonction) {
  return wrap((req, res) => {
    const p = db.prepare('SELECT * FROM personnel WHERE email=? AND fonction=?').get(req.body.email, fonction);
    const ok = bcrypt.compareSync(req.body.password, p?.mot_de_passe || DUMMY) && p && p.mot_de_passe;
    if (!ok) { audit({ nom: req.body.email, role: fonction.toLowerCase() }, 'Échec de connexion'); throw unauthorized('Identifiants invalides.'); }
    if (p.statut === 'desactive') throw forbidden('Compte désactivé. Contactez le Directeur.');
    if (p.statut === 'invite') throw forbidden('Compte non activé : utilisez votre lien d\'invitation.');
    db.prepare('UPDATE personnel SET derniere_connexion=? WHERE id_personnel=?').run(nowIso(), p.id_personnel);
    const user = staffUser(p);
    audit(user, 'Connexion');
    res.json({ token: signToken(user), user });
  });
}
const staffCreds = validate(z.object({ email, password: z.string().min(1) }));
router.post('/direction/connexion', limiter, staffCreds, staffLogin('Direction'));
router.post('/directeur/connexion', limiter, staffCreds, staffLogin('Directeur'));

// ---------- Premiere connexion Direction : lien d'invitation individuel, a usage unique ----------
function findInvite(token) {
  const p = db.prepare(`SELECT * FROM personnel WHERE invitation_hash=? AND statut='invite'`).get(hashToken(token));
  if (!p || isPast(p.invitation_expire)) throw notFound('Lien d\'invitation invalide ou expiré.');
  return p;
}
router.get('/invitation/:token', wrap((req, res) => {
  const p = findInvite(req.params.token);
  res.json({ nom: `${p.prenom} ${p.nom}`, email: p.email, fonction: p.fonction });
}));
router.post('/invitation/:token', limiter, validate(z.object({ password })), wrap((req, res) => {
  const p = findInvite(req.params.token);
  db.prepare(`UPDATE personnel SET mot_de_passe=?, statut='actif', invitation_hash=NULL, invitation_expire=NULL, derniere_connexion=? WHERE id_personnel=?`)
    .run(bcrypt.hashSync(req.body.password, config.bcryptRounds), nowIso(), p.id_personnel);
  const user = staffUser(p);
  audit(user, 'Première connexion : mot de passe défini');
  res.json({ token: signToken(user), user });
}));

// ---------- Mot de passe oublie (etudiants + personnel) ----------
router.post('/mot-de-passe-oublie', limiter, validate(z.object({ email })), wrap(async (req, res) => {
  let token;
  const e = db.prepare('SELECT matricule FROM etudiant WHERE email=? AND actif=1').get(req.body.email);
  const p = !e && db.prepare(`SELECT id_personnel FROM personnel WHERE email=? AND statut='actif'`).get(req.body.email);
  if (e || p) {
    token = randomToken();
    db.prepare('INSERT INTO jeton_reset (sujet_type, sujet_id, token_hash, expire) VALUES (?,?,?,?)')
      .run(e ? 'etudiant' : 'personnel', e ? e.matricule : String(p.id_personnel), hashToken(token), inMinutes(30));
    await sendMail({ to: req.body.email, subject: 'ENSPD - Reinitialisation du mot de passe',
      text: `Lien valable 30 minutes, a usage unique :\n${config.frontendUrl}/reinitialiser?token=${token}` });
  }
  // Reponse identique dans tous les cas : ne revele pas l'existence d'un compte
  res.json({ message: 'Si un compte correspond, un lien de réinitialisation a été envoyé.', ...(config.exposeDevSecrets && token ? { devToken: token } : {}) });
}));
router.post('/reinitialiser', limiter, validate(z.object({ token: z.string().min(20), password })), wrap((req, res) => {
  const j = db.prepare('SELECT * FROM jeton_reset WHERE token_hash=? AND utilise=0').get(hashToken(req.body.token));
  if (!j || isPast(j.expire)) throw bad('Lien invalide ou expiré.');
  const hash = bcrypt.hashSync(req.body.password, config.bcryptRounds);
  db.transaction(() => {
    if (j.sujet_type === 'etudiant') db.prepare('UPDATE etudiant SET mot_de_passe=? WHERE matricule=?').run(hash, j.sujet_id);
    else db.prepare('UPDATE personnel SET mot_de_passe=?, doit_changer_mdp=0 WHERE id_personnel=?').run(hash, Number(j.sujet_id));
    db.prepare('UPDATE jeton_reset SET utilise=1 WHERE id=?').run(j.id);
  })();
  audit({ nom: j.sujet_id, role: j.sujet_type }, 'Mot de passe réinitialisé');
  res.json({ message: 'Mot de passe mis à jour. Vous pouvez vous connecter.' });
}));

// ---------- Profil ----------
router.get('/moi', authenticate, wrap((req, res) => {
  if (req.user.role === 'etudiant') {
    return res.json({ user: etuUser(db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(req.user.id)) });
  }
  res.json({ user: staffUser(db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(req.user.id)) });
}));

router.patch('/moi', authenticate, validate(z.object({
  nom: z.string().trim().min(2).max(60).optional(), prenom: z.string().trim().min(2).max(60).optional(),
  telephone: phone.optional(),
  // Passage en annee superieure : niveau et filiere mis a jour ensemble (coherence controlee)
  niveau: z.enum(config.niveaux).optional(), filiere: filiereZ.optional(),
  sexe: sexeZ.optional(), regime: regimeZ.optional(),
}).superRefine(parcours)), wrap((req, res) => {
  const b = req.body;
  if (req.user.role === 'etudiant') {
    const avant = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(req.user.id);
    if ((b.niveau && !b.filiere && !config.filieresPour(b.niveau).includes(avant.filiere)) || (b.filiere && !b.niveau && !config.filieresPour(avant.niveau).includes(b.filiere))) {
      throw bad('Niveau et filière incohérents : en niveaux 1 et 2, tronc commun ; à partir du niveau 3, filière de spécialité.');
    }
    db.prepare('UPDATE etudiant SET nom=COALESCE(?,nom), prenom=COALESCE(?,prenom), telephone=COALESCE(?,telephone), niveau=COALESCE(?,niveau), filiere=COALESCE(?,filiere), sexe=COALESCE(?,sexe) WHERE matricule=?')
      .run(b.nom ?? null, b.prenom ?? null, b.telephone ?? null, b.niveau ?? null, b.filiere ?? null, b.sexe ?? null, req.user.id);
    if (b.regime !== undefined) db.prepare('UPDATE etudiant SET regime=? WHERE matricule=?').run(b.regime, req.user.id);
    if ((b.niveau && b.niveau !== avant.niveau) || (b.filiere && b.filiere !== avant.filiere)) {
      audit(req.user, 'Parcours académique mis à jour', null, `${avant.niveau} / ${avant.filiere} -> ${b.niveau || avant.niveau} / ${b.filiere || avant.filiere}`);
    }
    return res.json({ user: etuUser(db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(req.user.id)) });
  }
  db.prepare('UPDATE personnel SET nom=COALESCE(?,nom), prenom=COALESCE(?,prenom) WHERE id_personnel=?').run(b.nom ?? null, b.prenom ?? null, req.user.id);
  res.json({ user: staffUser(db.prepare('SELECT * FROM personnel WHERE id_personnel=?').get(req.user.id)) });
}));

router.post('/moi/mot-de-passe', authenticate, limiter, validate(z.object({ actuel: z.string().min(1), nouveau: password })), wrap((req, res) => {
  const table = req.user.role === 'etudiant' ? ['etudiant', 'matricule'] : ['personnel', 'id_personnel'];
  const row = db.prepare(`SELECT mot_de_passe FROM ${table[0]} WHERE ${table[1]}=?`).get(req.user.id);
  if (!bcrypt.compareSync(req.body.actuel, row.mot_de_passe)) throw bad('Mot de passe actuel incorrect.');
  if (req.body.nouveau === req.body.actuel) throw bad('Le nouveau mot de passe doit être différent de l’actuel.');
  db.prepare(`UPDATE ${table[0]} SET mot_de_passe=? WHERE ${table[1]}=?`).run(bcrypt.hashSync(req.body.nouveau, config.bcryptRounds), req.user.id);
  if (table[0] === 'personnel') db.prepare('UPDATE personnel SET doit_changer_mdp=0 WHERE id_personnel=?').run(req.user.id);
  audit(req.user, 'Changement de mot de passe');
  res.json({ message: 'Mot de passe modifié.' });
}));

module.exports = router;
