const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { bad } = require('../utils/errors');

const dir = path.join(config.uploadDir, 'pieces');
fs.mkdirSync(dir, { recursive: true });

const ALLOWED = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };

const storage = multer.diskStorage({
  destination: dir,
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${ALLOWED[file.mimetype] || '.bin'}`), // jamais le nom d'origine
});

// Dossier financier : 2 quitus, chacun suivi de son recu, reunis dans CET ordre en un seul PDF
const PAIEMENTS = [
  { champ: 'quitus_medical', libelle: 'Quitus de visite médicale' },
  { champ: 'recu_medical', libelle: 'Reçu de paiement de la visite médicale' },
  { champ: 'quitus_inscription', libelle: 'Quitus d’inscription' },
  { champ: 'recu_inscription', libelle: 'Reçu de paiement de l’inscription' },
];
const uploader = multer({
  storage,
  limits: { fileSize: config.maxFileBytes, files: PAIEMENTS.length + 2 },
  fileFilter: (_req, file, cb) =>
    ALLOWED[file.mimetype] ? cb(null, true) : cb(bad('Format refusé : PDF, JPG ou PNG uniquement.')),
});

// « quitus » = PDF unique deja assemble ; sinon les 4 pieces separees que le serveur reunit en un seul PDF
const pieceFields = uploader.fields([
  { name: 'quitus', maxCount: 1 }, { name: 'certificat_scolarite', maxCount: 1 },
  ...PAIEMENTS.map((p) => ({ name: p.champ, maxCount: 1 })),
]);

// Verifie la signature binaire reelle (le type MIME declare par le client n'est pas fiable)
function magicOk(file) {
  const fd = fs.openSync(file.path, 'r');
  const b = Buffer.alloc(8);
  fs.readSync(fd, b, 0, 8, 0);
  fs.closeSync(fd);
  if (file.mimetype === 'application/pdf') return b.slice(0, 5).toString() === '%PDF-';
  if (file.mimetype === 'image/png') return b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (file.mimetype === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8;
  return false;
}

function cleanup(files) {
  for (const f of Object.values(files || {}).flat()) fs.rm(f.path, { force: true }, () => {});
}

/**
 * Quitus et recus de paiement : un SEUL document PDF est obligatoire, dans cet ordre :
 *   1. quitus de visite medicale  2. recu de visite medicale  3. quitus d'inscription  4. recu d'inscription
 *  - soit l'etudiant fournit ce PDF deja assemble (champ « quitus », au moins 4 pages) ;
 *  - soit il fournit les 4 pieces separement (PDF, JPG ou PNG) : le serveur les reunit dans cet ordre,
 *    et inscrit en tete de chaque page le nom de la piece (ex. « 2/4 – Reçu de paiement de la visite médicale »).
 */
async function assemblerQuitus(req) {
  const files = req.files || {};
  const separes = PAIEMENTS.filter((p) => files[p.champ]?.[0]);
  const unique = files.quitus?.[0];
  if (!separes.length && !unique) return;
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
  const min = config.quitusPagesMin;
  const lirePdf = async (f) => {
    try { return await PDFDocument.load(fs.readFileSync(f.path), { updateMetadata: false }); } catch (e) {
      throw bad(/encrypt/i.test(String(e?.message)) ? `« ${f.originalname} » est protégé par mot de passe : enregistrez-le sans protection puis réessayez.`
        : `« ${f.originalname} » n'est pas un PDF lisible.`);
    }
  };

  if (!separes.length) {
    if (unique.mimetype !== 'application/pdf') throw bad('Le document « quitus et reçus » doit être un fichier PDF. Sinon, déposez les 4 pièces une par une : la plateforme les réunira.');
    const doc = await lirePdf(unique);
    if (doc.getPageCount() < min) {
      throw bad(`Le PDF doit réunir les 4 pièces de paiement (au moins ${min} pages), dans cet ordre : quitus de visite médicale, reçu de visite médicale, `
        + `quitus d’inscription, reçu d’inscription. Votre fichier contient ${doc.getPageCount()} page(s). Vous pouvez aussi déposer les 4 pièces séparément.`);
    }
    return;
  }
  const manquantes = PAIEMENTS.filter((p) => !files[p.champ]?.[0]).map((p) => p.libelle);
  if (manquantes.length) throw bad(`Pièces de paiement manquantes : ${manquantes.join(', ')}. Chaque quitus doit être accompagné de son reçu.`);

  const out = await PDFDocument.create();
  out.setTitle('Quitus et reçus de paiement (visite médicale, inscription)');
  out.setProducer('ENSPD Gestion de stage');
  const font = await out.embedFont(StandardFonts.HelveticaBold);
  const A4 = [595.28, 841.89], marge = 28, bandeau = 20;
  const etiqueter = (page, txt) => {
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 0, y: height - bandeau, width, height: bandeau, color: rgb(0, 0.173, 0.341), opacity: 0.88 });
    page.drawText(txt, { x: 10, y: height - 14, size: 9.5, font, color: rgb(1, 1, 1) });
  };
  for (const [i, p] of PAIEMENTS.entries()) {
    const f = files[p.champ][0];
    const etiquette = `${i + 1}/${PAIEMENTS.length} – ${p.libelle}`;
    if (f.mimetype === 'application/pdf') {
      const src = await lirePdf(f);
      (await out.copyPages(src, src.getPageIndices())).forEach((pg) => { out.addPage(pg); etiqueter(pg, etiquette); });
    } else {
      const bytes = fs.readFileSync(f.path);
      const img = f.mimetype === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
      const paysage = img.width > img.height;
      const [W, H] = paysage ? [A4[1], A4[0]] : A4;
      const k = Math.min((W - 2 * marge) / img.width, (H - 2 * marge - bandeau) / img.height);
      const page = out.addPage([W, H]);
      page.drawImage(img, { x: (W - img.width * k) / 2, y: (H - bandeau - img.height * k) / 2, width: img.width * k, height: img.height * k });
      etiqueter(page, etiquette);
    }
  }
  const buf = Buffer.from(await out.save());
  if (buf.length > config.maxFileBytes * 3) throw bad(`Document trop volumineux une fois assemblé (max ${(config.maxFileBytes * 3) / 1048576} Mo) : réduisez la résolution des photos.`);
  const dest = path.join(dir, `${crypto.randomUUID()}.pdf`);
  fs.writeFileSync(dest, buf);
  for (const p of PAIEMENTS) { fs.rm(files[p.champ][0].path, { force: true }, () => {}); delete files[p.champ]; }
  if (unique) fs.rm(unique.path, { force: true }, () => {});
  files.quitus = [{ fieldname: 'quitus', originalname: 'quitus-et-recus.pdf', mimetype: 'application/pdf', path: dest, size: buf.length }];
}

/** Middleware : parse multipart, controle le contenu reel, assemble le PDF quitus + recus, nettoie en cas d'erreur. */
function receivePieces(req, res, next) {
  pieceFields(req, res, (err) => {
    if (err) {
      cleanup(req.files);
      if (err.code === 'LIMIT_FILE_SIZE') return next(bad(`Fichier trop volumineux (max ${config.maxFileBytes / 1048576} Mo).`));
      if (err.code === 'LIMIT_UNEXPECTED_FILE') return next(bad('Champ de fichier inattendu : un seul fichier par pièce.'));
      if (err.code === 'LIMIT_FILE_COUNT') return next(bad('Trop de fichiers.'));
      return next(err);
    }
    for (const f of Object.values(req.files || {}).flat()) {
      if (!magicOk(f)) { cleanup(req.files); return next(bad(`Le contenu de « ${f.originalname} » ne correspond pas à son format.`)); }
    }
    assemblerQuitus(req).then(() => next(), (e) => { cleanup(req.files); next(e); });
  });
}
module.exports = { receivePieces, cleanup, PAIEMENTS };
