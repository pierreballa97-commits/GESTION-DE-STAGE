// Visuel de signature du Directeur : image de sa signature personnelle et image de son cachet.
// Fichiers PRIVES (jamais servis publiquement), stockes hors du code : uploads/visuels/directeur-<id>/.
const fs = require('fs');
const path = require('path');
const config = require('../config');

const TYPES = ['signature', 'cachet'];
const dirOf = (userId) => path.join(config.uploadDir, 'visuels', `directeur-${Number(userId)}`);

/** Reconnait PNG ou JPEG par le contenu reel (pas par le type MIME declare). */
function kindOf(buf) {
  if (buf.length > 8 && buf.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  return null;
}
function find(userId, type) {
  for (const ext of ['png', 'jpg']) {
    const p = path.join(dirOf(userId), `${type}.${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function get(userId, type) {
  const p = TYPES.includes(type) ? find(userId, type) : null;
  return p ? fs.readFileSync(p) : null;
}
function has(userId) { return { signature: !!find(userId, 'signature'), cachet: !!find(userId, 'cachet') }; }
function remove(userId, type) { for (const ext of ['png', 'jpg']) fs.rmSync(path.join(dirOf(userId), `${type}.${ext}`), { force: true }); }
function save(userId, type, buf) {
  const kind = kindOf(buf);
  if (!kind) return false;
  fs.mkdirSync(dirOf(userId), { recursive: true });
  remove(userId, type);
  fs.writeFileSync(path.join(dirOf(userId), `${type}.${kind}`), buf);
  return true;
}
module.exports = { TYPES, get, has, save, remove, kindOf };
