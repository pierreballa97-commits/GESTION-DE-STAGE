const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { bad } = require('../utils/errors');
const { TYPES } = require('../utils/pieces');

const dir = path.join(config.uploadDir, 'pieces');
fs.mkdirSync(dir, { recursive: true });

const ALLOWED = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };

const storage = multer.diskStorage({
  destination: dir,
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${ALLOWED[file.mimetype] || '.bin'}`), // jamais le nom d'origine
});

const uploader = multer({
  storage,
  limits: { fileSize: config.maxFileBytes, files: TYPES.length },
  fileFilter: (_req, file, cb) =>
    ALLOWED[file.mimetype] ? cb(null, true) : cb(bad('Format refusé : PDF, JPG ou PNG uniquement.')),
});

const pieceFields = uploader.fields(TYPES.map((name) => ({ name, maxCount: 1 })));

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

/** Middleware : parse multipart, controle le contenu reel, nettoie en cas d'erreur. */
function receivePieces(req, res, next) {
  pieceFields(req, res, (err) => {
    if (err) {
      cleanup(req.files);
      if (err.code === 'LIMIT_FILE_SIZE') return next(bad(`Fichier trop volumineux (max ${config.maxFileBytes / 1048576} Mo).`));
      if (err.code === 'LIMIT_UNEXPECTED_FILE') return next(bad('Champ de fichier inattendu.'));
      return next(err);
    }
    for (const f of Object.values(req.files || {}).flat()) {
      if (!magicOk(f)) { cleanup(req.files); return next(bad(`Le contenu de « ${f.originalname} » ne correspond pas à son format.`)); }
    }
    next();
  });
}
module.exports = { receivePieces, cleanup };
