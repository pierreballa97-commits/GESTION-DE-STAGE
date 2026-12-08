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
const { periodePour, moisEntre } = require('../services/calendrier');
const { contenuLettre } = require('../services/modeles');
const { contenuPourDemande, titreParDefaut } = require('../services/lettreDonnees');

const router = express.Router();
router.use(authenticate);

const TYPES = ['quitus', 'certificat_scolarite'];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date AAAA-MM-JJ').refine((s) => !Number.isNaN(Date.parse(s)), 'date invalide');
const bool = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true');

const demandeSchema = z.object({
  entreprise: z.string().trim().min(2).max(120),
  adresse: z.string().trim().max(200).optional().default(''),
  ville: z.string().trim().max(80).optional().default(''),
  emailEntreprise: z.string().trim().email().optional().or(z.literal('')).default(''),
  destinataire: z.string().trim().max(120).optional().default(''),
  service: z.string().trim().max(120).optional().default(''),
  mission: z.string().trim().max(300).optional().default(''),
  duree: z.any().optional(),            // ignore : la duree est toujours calculee a partir des dates
  // Periode : celle du calendrier academique de l'ENSPD (modeles officiels). Les dates saisies ne servent
  // que si la Direction n'a pas encore fixe la periode du niveau.
  debut: day.optional(), fin: day.optional(),
  destCivilite: z.enum(['M', 'F']).optional().default('M'),
  destTitre: z.enum(['DG', 'D']).optional(),
  soumettre: bool.optional().default(false),
}).refine((d) => !d.debut || !d.fin || d.fin > d.debut, { path: ['fin'], message: 'la date de fin doit suivre la date de début' })
  .refine((d) => !d.debut || !d.fin || (new Date(d.fin) - new Date(d.debut)) / 86400000 <= 366, { path: ['fin'], message: 'un stage ne peut pas dépasser 12 mois' });

/** Periode retenue : calendrier officiel du niveau, sinon dates saisies (obligatoires dans ce cas). */
function periodeDemande(b, matricule) {
  const etu = db.prepare('SELECT niveau FROM etudiant WHERE matricule=?').get(matricule);
  const p = periodePour(etu.niveau);
  if (p) return { debut: p.debut, fin: p.fin, niveau: etu.niveau };
  if (!b.debut || !b.fin) throw bad('Données invalides.', [{ champ: 'debut', message: 'la période officielle de votre niveau n’est pas encore publiée : indiquez les dates prévues' }]);
  return { debut: b.debut, fin: b.fin, niveau: etu.niveau };
}
const semaines = (b) => String(Math.max(1, Math.round((new Date(b.fin) - new Date(b.debut)) / 86400000 / 7)));

function ownDemande(req) {
  const id = Number(req.params.id);
  const d = Number.isInteger(id) ? db.prepare('SELECT * FROM demande WHERE id_demande=?').get(id) : null;
  if (!d) throw notFound('Demande introuvable.');
  if (req.user.role === 'etudiant' && d.matricule !== req.user.matricule) throw notFound('Demande introuvable.'); // pas de fuite d'existence
  if (req.user.role !== 'etudiant' && d.statut === 'brouillon') throw notFound('Demande introuvable.');           // un brouillon reste prive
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
  if (countPieces(d.id_demande) < 2) throw bad('Les pièces sont obligatoires : le PDF unique des quitus et reçus (visite médicale et inscription) et le certificat de scolarité.');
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
    if (b.soumettre && !(req.files?.quitus && req.files?.certificat_scolarite)) throw bad('Joignez les pièces avant de soumettre : quitus et reçu de visite médicale, quitus et reçu d’inscription, certificat de scolarité.');
    const per = periodeDemande(b, req.user.matricule);

    const id = db.transaction(() => {
      const ent = db.prepare('INSERT INTO entreprise (nom, adresse, ville, email_contact, service) VALUES (?,?,?,?,?)').run(b.entreprise, b.adresse, b.ville, b.emailEntreprise || null, b.service || null);
      const r = db.prepare(`INSERT INTO demande (reference, date_depot, date_debut_stage, date_fin_stage, statut, matricule, id_entreprise, destinataire, mission, duree, dest_civilite, dest_titre)
                            VALUES (?,?,?,?, 'brouillon', ?,?,?,?,?,?,?)`)
        .run(`TMP-${crypto.randomUUID()}`, nowIso(), per.debut, per.fin, req.user.matricule, ent.lastInsertRowid, b.destinataire, b.mission, semaines(per),
          b.destCivilite, b.destTitre || titreParDefaut(per.niveau));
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

// Apercu fidele de la lettre (meme contenu que le PDF signe) avant creation du dossier
router.post('/apercu-lettre', requireRole('etudiant'), wrap((req, res) => {
  const r = z.object({ entreprise: z.string().trim().max(120).optional().default(''), destCivilite: z.enum(['M', 'F']).optional().default('M'),
    destTitre: z.enum(['DG', 'D']).optional(), debut: day.optional().catch(undefined), fin: day.optional().catch(undefined) }).safeParse(req.body || {});
  if (!r.success) throw bad('Données invalides.');
  const b = r.data;
  const etu = db.prepare('SELECT * FROM etudiant WHERE matricule=?').get(req.user.matricule);
  const p = periodePour(etu.niveau);
  res.json({ periodeOfficielle: !!p, contenu: contenuLettre({ etu, entreprise: b.entreprise, destCivilite: b.destCivilite,
    destTitre: b.destTitre || titreParDefaut(etu.niveau),
    periode: p || (b.debut && b.fin && b.fin > b.debut ? { debut: b.debut, fin: b.fin, mois: moisEntre(b.debut, b.fin) } : { debut: nowIso().slice(0, 10), fin: nowIso().slice(0, 10), mois: 1 }) }) });
}));

// Apercu d'un dossier existant (etudiant proprietaire, Direction, Directeur)
router.get('/:id/apercu-lettre', wrap((req, res) => {
  const d = ownDemande(req);
  const l = db.prepare('SELECT reference_lettre, date_document FROM lettre_signee WHERE id_demande=?').get(d.id_demande);
  const etu = db.prepare('SELECT niveau FROM etudiant WHERE matricule=?').get(d.matricule);
  res.json({ periodeOfficielle: !!periodePour(etu.niveau),
    contenu: contenuPourDemande(d, { exigerPeriode: false, referenceLettre: l?.reference_lettre || '', dateDocument: l?.date_document || null }) });
}));

router.get('/:id', wrap((req, res) => res.json(demandeApi(ownDemande(req), { forRole: req.user.role }))));

router.put('/:id', requireRole('etudiant'), receivePieces, wrap((req, res, next) => {
  try {
    const d = ownDemande(req);
    if (!['brouillon', 'a_corriger'].includes(d.statut)) throw conflict('Cette demande ne peut plus être modifiée.');
    const parsed = demandeSchema.safeParse(req.body);
    if (!parsed.success) throw bad('Données invalides.', parsed.error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message })));
    const b = parsed.data;
    const per = periodeDemande(b, req.user.matricule);
    const other = db.prepare(`SELECT d.reference FROM demande d JOIN entreprise e USING(id_entreprise)
                              WHERE d.matricule=? AND lower(e.nom)=lower(?) AND d.statut<>'refusee' AND d.id_demande<>?`).get(req.user.matricule, b.entreprise, d.id_demande);
    if (other) throw conflict(`Une demande existe déjà pour cette entreprise (${other.reference}).`);
    db.transaction(() => {
      db.prepare('UPDATE entreprise SET nom=?, adresse=?, ville=?, email_contact=?, service=? WHERE id_entreprise=?').run(b.entreprise, b.adresse, b.ville, b.emailEntreprise || null, b.service || null, d.id_entreprise);
      db.prepare('UPDATE demande SET date_debut_stage=?, date_fin_stage=?, destinataire=?, mission=?, duree=?, dest_civilite=?, dest_titre=? WHERE id_demande=?')
        .run(per.debut, per.fin, b.destinataire, b.mission, semaines(per), b.destCivilite, b.destTitre || titreParDefaut(per.niveau), d.id_demande);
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
