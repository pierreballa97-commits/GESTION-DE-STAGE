const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { wrap, notFound, conflict, bad } = require('../utils/errors');
const { nowIso } = require('../utils/dates');
const { audit } = require('../services/audit');
const { notify } = require('../services/notify');
const { demandeApi } = require('../services/serializers');
const fs = require('fs');
const { verifySignedLetter } = require('../services/signature');
const { sendMail } = require('../services/mail');
const { periodeOuErreur } = require('../services/lettreDonnees');

const router = express.Router();
router.use(authenticate, requireRole('direction'));

const STATUTS = ['soumise', 'en_controle', 'a_corriger', 'approuvee', 'signee', 'publiee', 'refusee'];

function load(req) {
  const d = db.prepare('SELECT * FROM demande WHERE id_demande=?').get(Number(req.params.id));
  if (!d || d.statut === 'brouillon') throw notFound('Demande introuvable.');
  return d;
}
const reload = (id) => demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(id), { forRole: 'direction' });
const needStatut = (d, allowed, msg) => { if (!allowed.includes(d.statut)) throw conflict(msg || `Action impossible depuis le statut « ${d.statut} ».`); };
const etuOf = (d) => db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(d.matricule);

router.get('/stats', wrap((_req, res) => {
  const rows = db.prepare(`SELECT statut, COUNT(*) n FROM demande WHERE statut<>'brouillon' GROUP BY statut`).all();
  const out = Object.fromEntries(STATUTS.map((s) => [s, 0]));
  rows.forEach((r) => { out[r.statut] = r.n; });
  res.json({ parStatut: out, total: Object.values(out).reduce((a, b) => a + b, 0) });
}));

router.get('/demandes', wrap((req, res) => {
  const { statut, q } = req.query;
  if (statut && !STATUTS.includes(statut)) throw bad('Statut inconnu.');
  const rows = db.prepare(`SELECT d.* FROM demande d JOIN etudiant e USING(matricule) JOIN entreprise n USING(id_entreprise)
    WHERE d.statut<>'brouillon' AND (? IS NULL OR d.statut=?)
      AND (? IS NULL OR d.reference LIKE ? OR e.nom LIKE ? OR e.prenom LIKE ? OR e.matricule LIKE ? OR n.nom LIKE ?)
    ORDER BY COALESCE(d.soumise_le, d.date_depot) DESC`)
    .all(statut ?? null, statut ?? null, q ?? null, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  res.json(rows.map((d) => demandeApi(d, { forRole: 'direction' })));
}));

router.get('/demandes/:id', wrap((req, res) => res.json(reload(load(req).id_demande))));

router.post('/demandes/:id/controle', wrap((req, res) => {
  const d = load(req);
  if (d.statut === 'en_controle') return res.json(reload(d.id_demande));
  needStatut(d, ['soumise']);
  db.prepare(`UPDATE demande SET statut='en_controle' WHERE id_demande=?`).run(d.id_demande);
  audit(req.user, 'Début de contrôle', d.reference);
  res.json(reload(d.id_demande));
}));

router.post('/demandes/:id/approuver', wrap((req, res) => {
  const d = load(req);
  needStatut(d, ['soumise', 'en_controle']);
  const n = db.prepare('SELECT COUNT(*) n FROM piece_justificative WHERE id_demande=?').get(d.id_demande).n;
  if (n < 2) throw conflict('Dossier incomplet : les 2 pièces sont requises.');
  const per = periodeOuErreur(etuOf(d).niveau);   // la lettre reprend la periode officielle du calendrier academique
  db.transaction(() => {
    db.prepare('UPDATE demande SET date_debut_stage=?, date_fin_stage=? WHERE id_demande=?').run(per.debut, per.fin, d.id_demande);
    db.prepare(`UPDATE demande SET statut='approuvee', approuvee_le=?, motif_retour=NULL, doc_motif=NULL, motif_directeur=NULL WHERE id_demande=?`).run(nowIso(), d.id_demande);
    db.prepare(`INSERT INTO decision (resultat, date_decision, id_demande, id_personnel) VALUES ('approuvee',?,?,?)`).run(nowIso(), d.id_demande, req.user.id);
  })();
  audit(req.user, 'Dossier approuvé', d.reference);
  notify({ role: 'directeur', type: 'a_signer', titre: 'Dossier à signer', message: `Le dossier ${d.reference} est approuvé et attend votre signature.`, idDemande: d.id_demande });
  notify({ role: 'etudiant', destinataireId: d.matricule, type: 'approuvee', titre: 'Dossier approuvé', message: `Votre dossier ${d.reference} est conforme. Il est transmis au Directeur pour signature.`, idDemande: d.id_demande });
  res.json(reload(d.id_demande));
}));

router.post('/demandes/:id/renvoyer', validate(z.object({
  motif: z.string().trim().min(10, 'précisez le motif (10 caractères minimum)').max(500),
  docMotif: z.enum(['quitus', 'certificat_scolarite', 'autre']).default('autre'),
})), wrap(async (req, res) => {
  const d = load(req);
  needStatut(d, ['soumise', 'en_controle']);
  const { motif, docMotif } = req.body;
  db.transaction(() => {
    db.prepare(`UPDATE demande SET statut='a_corriger', motif_retour=?, doc_motif=? WHERE id_demande=?`).run(motif, docMotif, d.id_demande);
    db.prepare(`INSERT INTO decision (resultat, motif, doc_motif, date_decision, id_demande, id_personnel) VALUES ('a_corriger',?,?,?,?,?)`).run(motif, docMotif, nowIso(), d.id_demande, req.user.id);
  })();
  audit(req.user, 'Dossier renvoyé pour correction', d.reference, motif);
  notify({ role: 'etudiant', destinataireId: d.matricule, type: 'a_corriger', titre: 'Dossier à corriger', message: `Votre dossier ${d.reference} doit être corrigé : ${motif}`, idDemande: d.id_demande });
  const e = etuOf(d);
  await sendMail({ to: e.email, subject: `ENSPD - Dossier ${d.reference} à corriger`, text: `Bonjour ${e.prenom},\n\nVotre dossier doit être corrigé :\n${motif}\n\nConnectez-vous pour le mettre à jour.` });
  res.json(reload(d.id_demande));
}));

router.post('/demandes/:id/refuser', validate(z.object({ motif: z.string().trim().min(10).max(500) })), wrap((req, res) => {
  const d = load(req);
  needStatut(d, ['soumise', 'en_controle']);
  db.transaction(() => {
    db.prepare(`UPDATE demande SET statut='refusee', motif_retour=? WHERE id_demande=?`).run(req.body.motif, d.id_demande);
    db.prepare(`INSERT INTO decision (resultat, motif, date_decision, id_demande, id_personnel) VALUES ('refusee',?,?,?,?)`).run(req.body.motif, nowIso(), d.id_demande, req.user.id);
  })();
  audit(req.user, 'Demande refusée', d.reference, req.body.motif);
  notify({ role: 'etudiant', destinataireId: d.matricule, type: 'refusee', titre: 'Demande refusée', message: `Votre demande ${d.reference} a été refusée : ${req.body.motif}`, idDemande: d.id_demande });
  res.json(reload(d.id_demande));
}));

// PDF signe : la Direction l'ouvre pour le verifier visuellement avant de le publier (regle 9)
router.get('/demandes/:id/lettre', wrap((req, res) => {
  const d = load(req);
  needStatut(d, ['signee', 'publiee'], 'Aucune lettre signée pour ce dossier.');
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (!l?.chemin_fichier || !fs.existsSync(l.chemin_fichier)) throw notFound('Fichier signé introuvable.');
  audit(req.user, 'Consultation de la lettre signée', d.reference);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Lettre-${d.reference}.pdf"`);
  fs.createReadStream(l.chemin_fichier).pipe(res);
}));

// Signalement d'une anomalie sur une lettre signee : trace + alerte au Directeur, publication bloquee de fait
router.post('/demandes/:id/anomalie', validate(z.object({ motif: z.string().trim().min(10, 'décrivez l’anomalie (10 caractères minimum)').max(500) })), wrap((req, res) => {
  const d = load(req);
  needStatut(d, ['signee'], 'Seule une lettre signée non publiée peut faire l’objet d’un signalement.');
  audit(req.user, 'Anomalie signalée sur une lettre signée', d.reference, req.body.motif);
  notify({ role: 'directeur', type: 'a_corriger', titre: 'Anomalie signalée', message: `La Direction signale une anomalie sur la lettre ${d.reference} : ${req.body.motif}`, idDemande: d.id_demande });
  res.json({ message: 'Anomalie enregistrée au journal et transmise au Directeur.' });
}));

// Verification du PDF signe (regle 9) -- consultable avant publication
router.get('/demandes/:id/verification-signature', wrap((req, res) => {
  const d = load(req);
  needStatut(d, ['signee', 'publiee'], 'Aucune lettre signée à vérifier pour ce dossier.');
  const r = verifySignedLetter(d.id_demande);
  audit(req.user, 'Vérification de la signature', d.reference, r.ok ? 'conforme' : 'NON conforme');
  res.json(r);
}));

router.post('/demandes/:id/publier', wrap(async (req, res) => {
  const d = load(req);
  needStatut(d, ['signee'], 'Seule une lettre signée, non encore publiée, peut être publiée.');
  const v = verifySignedLetter(d.id_demande);
  if (!v.ok) {
    audit(req.user, 'Publication refusée : vérification en échec', d.reference);
    return res.status(422).json({ erreur: 'La vérification de la signature a échoué : publication impossible.', ...v });
  }
  db.transaction(() => {
    db.prepare('UPDATE lettre_signee SET publiee=1 WHERE id_demande=?').run(d.id_demande);
    db.prepare(`UPDATE demande SET statut='publiee', publiee_le=? WHERE id_demande=?`).run(nowIso(), d.id_demande);
  })();
  audit(req.user, 'Lettre publiée', d.reference);
  notify({ role: 'etudiant', destinataireId: d.matricule, type: 'publiee', titre: 'Lettre disponible', message: `Votre lettre de recommandation (${d.reference}) est disponible au téléchargement.`, idDemande: d.id_demande });
  const e = etuOf(d);
  await sendMail({ to: e.email, subject: `ENSPD - Votre lettre ${d.reference} est disponible`, text: `Bonjour ${e.prenom},\n\nVotre lettre signée est disponible dans votre espace étudiant.` });
  res.json(reload(d.id_demande));
}));

module.exports = router;

// ====================== Etudiants (consultation + archivage) ======================
router.get('/etudiants', wrap((_req, res) => {
  res.json(db.prepare(`SELECT matricule, nom, prenom, email, filiere, niveau, actif, archive, date_archivage, date_inscription FROM etudiant ORDER BY matricule DESC`).all().map((e) => ({
    matricule: e.matricule, nom: `${e.prenom} ${e.nom}`.trim(), email: e.email, filiere: e.filiere, niveau: e.niveau,
    actif: !!e.actif, archive: !!e.archive, dateArchivage: e.date_archivage, dateInscription: e.date_inscription,
  })));
}));

router.patch('/etudiants/:matricule/archive', validate(z.object({ archive: z.boolean() })), wrap((req, res) => {
  const e = db.prepare(`SELECT * FROM etudiant WHERE matricule=?`).get(req.params.matricule);
  if (!e) throw notFound('Étudiant introuvable.');
  const now = req.body.archive ? new Date().toISOString() : null;
  db.prepare('UPDATE etudiant SET archive=?, date_archivage=? WHERE matricule=?').run(req.body.archive ? 1 : 0, now, e.matricule);
  audit(req.user, req.body.archive ? 'Compte étudiant archivé' : 'Compte étudiant désarchivé', null, e.email);
  res.json({ matricule: e.matricule, archive: req.body.archive, dateArchivage: now });
}));
