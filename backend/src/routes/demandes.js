const express = require('express');
const fs = require('fs');
const crypto = require('crypto');
const { z } = require('zod');
const { db } = require('../db');
const config = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const { receivePieces, cleanup } = require('../middleware/upload');
const { wrap, bad, notFound, forbidden, conflict } = require('../utils/errors');
const { nowIso } = require('../utils/dates');
const { audit } = require('../services/audit');
const { notify } = require('../services/notify');
const { demandeApi } = require('../services/serializers');

const router = express.Router();
router.use(authenticate);

const { TYPES } = require('../utils/pieces');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date AAAA-MM-JJ').refine((s) => !Number.isNaN(Date.parse(s)), 'date invalide');
const bool = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true');

const demandeSchema = z.object({
  entreprise: z.string().trim().min(2).max(120),
  adresse: z.string().trim().max(200).optional().default(''),
  ville: z.string().trim().max(80).optional().default(''),
  emailEntreprise: z.string().trim().email().optional().or(z.literal('')).default(''),
  destinataire: z.string().trim().max(120).optional().default(''),
  mission: z.string().trim().max(500).optional().default(''),
  duree: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1).max(40)),
  debut: day, fin: day,
  soumettre: bool.optional().default(false),
}).refine((d) => d.fin > d.debut, { path: ['fin'], message: 'la date de fin doit suivre la date de debut' });

function ownDemande(req) {
  const id = Number(req.params.id);
  const d = Number.isInteger(id) ? db.prepare('SELECT * FROM demande WHERE id_demande=?').get(id) : null;
  if (!d) throw notFound('Demande introuvable.');
  if (req.user.role === 'etudiant' && d.matricule !== req.user.matricule) throw notFound('Demande introuvable.'); // pas de fuite d'existence
  if (req.user.role === 'directeur' && !['approuvee', 'signee', 'publiee'].includes(d.statut)) throw forbidden('Dossier non encore approuvé par la Direction.');
  return d;
}
const countPieces = (id) => db.prepare('SELECT COUNT(*) n FROM piece_justificative WHERE id_demande=?').get(id).n;

function savePieces(files, idDemande) {
  const up = db.prepare('SELECT * FROM piece_justificative WHERE id_demande=? AND type_piece=?');
  for (const type of TYPES) {
    const f = files?.[type]?.[0];
    if (!f) continue;
    const old = up.get(idDemande, type);
    if (old) {
      fs.rmSync(old.chemin_fichier, { force: true });
      db.prepare('UPDATE piece_justificative SET nom_fichier=?, chemin_fichier=?, mime=?, taille=?, date_ajout=? WHERE id_piece=?')
        .run(f.originalname.slice(0, 200), f.path, f.mimetype, f.size, nowIso(), old.id_piece);
    } else {
      db.prepare('INSERT INTO piece_justificative (type_piece, nom_fichier, chemin_fichier, mime, taille, date_ajout, id_demande) VALUES (?,?,?,?,?,?,?)')
        .run(type, f.originalname.slice(0, 200), f.path, f.mimetype, f.size, nowIso(), idDemande);
    }
  }
}

function submit(d, user) {
  if (countPieces(d.id_demande) < TYPES.length) throw bad(`Les ${TYPES.length} pièces justificatives (quitus et reçu de la pension, quitus et reçu de la visite médicale, certificat de scolarité) sont obligatoires.`);
  const resub = d.statut === 'a_corriger';
  db.prepare(`UPDATE demande SET statut='soumise', soumise_le=?, motif_retour=NULL, doc_motif=NULL WHERE id_demande=?`).run(nowIso(), d.id_demande);
  audit(user, resub ? 'Demande resoumise' : 'Demande soumise', d.reference);
  notify({ role: 'direction', type: 'nouvelle_demande', titre: resub ? 'Dossier resoumis' : 'Nouvelle demande',
    message: `${user.nom} (${user.matricule}) ${resub ? 'a resoumis' : 'a depose'} le dossier ${d.reference}.`, idDemande: d.id_demande });
}

// ---------------- Espace etudiant ----------------
router.get('/', requireRole('etudiant'), wrap((req, res) => {
  const rows = db.prepare('SELECT * FROM demande WHERE matricule=? ORDER BY id_demande DESC').all(req.user.matricule);
  res.json(rows.map((d) => demandeApi(d)));
}));

router.post('/', requireRole('etudiant'), receivePieces, wrap((req, res, next) => {
  const parsed = demandeSchema.safeParse(req.body);
  if (!parsed.success) { cleanup(req.files); throw bad('Données invalides.', parsed.error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message }))); }
  const b = parsed.data;
  try {
    const dup = db.prepare(`SELECT d.reference FROM demande d JOIN entreprise e USING(id_entreprise)
                            WHERE d.matricule=? AND lower(e.nom)=lower(?) AND d.statut NOT IN ('refusee')`).get(req.user.matricule, b.entreprise);
    if (dup) throw conflict(`Une demande existe déjà pour cette entreprise (${dup.reference}). Une demande = une entreprise = une lettre.`);
    if (b.soumettre && !TYPES.every((t) => req.files?.[t])) throw bad(`Joignez les ${TYPES.length} pièces justificatives avant de soumettre.`);

    const id = db.transaction(() => {
      const ent = db.prepare('INSERT INTO entreprise (nom, adresse, ville, email_contact) VALUES (?,?,?,?)').run(b.entreprise, b.adresse, b.ville, b.emailEntreprise || null);
      const r = db.prepare(`INSERT INTO demande (reference, date_depot, date_debut_stage, date_fin_stage, statut, matricule, id_entreprise, destinataire, mission, duree)
                            VALUES (?,?,?,?, 'brouillon', ?,?,?,?,?)`)
        .run(`TMP-${crypto.randomUUID()}`, nowIso(), b.debut, b.fin, req.user.matricule, ent.lastInsertRowid, b.destinataire, b.mission, b.duree);
      const idd = Number(r.lastInsertRowid);
      db.prepare('UPDATE demande SET reference=? WHERE id_demande=?').run(`STG-${new Date().getFullYear()}-${String(idd).padStart(5, '0')}`, idd);
      savePieces(req.files, idd);
      return idd;
    })();
    let d = db.prepare('SELECT * FROM demande WHERE id_demande=?').get(id);
    audit(req.user, 'Demande créée (brouillon)', d.reference);
    if (b.soumettre) { submit(d, req.user); d = db.prepare('SELECT * FROM demande WHERE id_demande=?').get(id); }
    res.status(201).json(demandeApi(d));
  } catch (e) { cleanup(req.files); next(e); }
}));

router.get('/:id', wrap((req, res) => res.json(demandeApi(ownDemande(req), { forRole: req.user.role }))));

router.put('/:id', requireRole('etudiant'), receivePieces, wrap((req, res, next) => {
  try {
    const d = ownDemande(req);
    if (!['brouillon', 'a_corriger'].includes(d.statut)) throw conflict('Cette demande ne peut plus être modifiée.');
    const parsed = demandeSchema.safeParse(req.body);
    if (!parsed.success) throw bad('Données invalides.', parsed.error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message })));
    const b = parsed.data;
    const other = db.prepare(`SELECT d.reference FROM demande d JOIN entreprise e USING(id_entreprise)
                              WHERE d.matricule=? AND lower(e.nom)=lower(?) AND d.statut<>'refusee' AND d.id_demande<>?`).get(req.user.matricule, b.entreprise, d.id_demande);
    if (other) throw conflict(`Une demande existe déjà pour cette entreprise (${other.reference}).`);
    db.transaction(() => {
      db.prepare('UPDATE entreprise SET nom=?, adresse=?, ville=?, email_contact=? WHERE id_entreprise=?').run(b.entreprise, b.adresse, b.ville, b.emailEntreprise || null, d.id_entreprise);
      db.prepare('UPDATE demande SET date_debut_stage=?, date_fin_stage=?, destinataire=?, mission=?, duree=? WHERE id_demande=?').run(b.debut, b.fin, b.destinataire, b.mission, b.duree, d.id_demande);
      savePieces(req.files, d.id_demande);
    })();
    audit(req.user, 'Demande modifiée', d.reference);
    if (b.soumettre) submit(d, req.user);
    res.json(demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(d.id_demande)));
  } catch (e) { cleanup(req.files); next(e); }
}));

router.post('/:id/soumettre', requireRole('etudiant'), wrap((req, res) => {
  const d = ownDemande(req);
  if (!['brouillon', 'a_corriger'].includes(d.statut)) throw conflict('Cette demande a déjà été soumise.');
  submit(d, req.user);
  res.json(demandeApi(db.prepare('SELECT * FROM demande WHERE id_demande=?').get(d.id_demande)));
}));

router.delete('/:id', requireRole('etudiant'), wrap((req, res) => {
  const d = ownDemande(req);
  if (d.statut !== 'brouillon') throw conflict('Seul un brouillon peut être supprimé.');
  const pieces = db.prepare('SELECT chemin_fichier FROM piece_justificative WHERE id_demande=?').all(d.id_demande);
  db.transaction(() => {
    db.prepare('DELETE FROM demande WHERE id_demande=?').run(d.id_demande);
    db.prepare('DELETE FROM entreprise WHERE id_entreprise=?').run(d.id_entreprise);
  })();
  pieces.forEach((p) => fs.rmSync(p.chemin_fichier, { force: true }));
  audit(req.user, 'Brouillon supprime', d.reference);
  res.status(204).end();
}));

// ---------------- Telechargements ----------------
// Piece : proprietaire, Direction (controle), Directeur (uniquement dossiers approuves ou plus avances)
router.get('/:id/pieces/:idPiece', wrap((req, res) => {
  const d = ownDemande(req);
  const p = db.prepare('SELECT * FROM piece_justificative WHERE id_piece=? AND id_demande=?').get(Number(req.params.idPiece), d.id_demande);
  if (!p || !fs.existsSync(p.chemin_fichier)) throw notFound('Pièce introuvable.');
  audit(req.user, 'Consultation de pièce', d.reference, p.type_piece);
  res.setHeader('Content-Type', p.mime);
  res.setHeader('Content-Disposition', `inline; filename="${p.type_piece}-${d.reference}${p.mime === 'application/pdf' ? '.pdf' : p.mime === 'image/png' ? '.png' : '.jpg'}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(p.chemin_fichier).pipe(res);
}));

// Lettre signee : etudiant proprietaire, UNIQUEMENT apres publication par la Direction
router.get('/:id/lettre', requireRole('etudiant'), wrap((req, res) => {
  const d = ownDemande(req);
  const l = db.prepare('SELECT * FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  if (d.statut !== 'publiee' || !l?.publiee || !l.chemin_fichier) throw forbidden('La lettre n\'est pas encore publiée par la Direction.');
  audit(req.user, 'Téléchargement de la lettre', d.reference);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Lettre-recommandation-${d.reference}.pdf"`);
  fs.createReadStream(l.chemin_fichier).pipe(res);
}));

module.exports = router;
