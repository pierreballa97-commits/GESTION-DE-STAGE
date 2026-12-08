const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const QRCode = require('qrcode');
const config = require('../config');
const { sha256Hex } = require('../utils/crypto');

const TZ = 'Africa/Douala';
const frDateHeure = (iso) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ });

// pdf-lib (polices standard) = WinAnsi : on remplace ce qui n'y est pas
const safe = (s) => String(s ?? '').replace(/[  ]/g, ' ').replace(/[^\x09\x0a\x0d\x20-\x7e¡-ÿ€–—…“”‘’•]/g, '?');

/** Empreinte lisible d'une cle publique (SHA-256 de la cle SPKI DER), 4 groupes de 8 caracteres. */
function certFingerprint(publicPem) {
  const der = crypto.createPublicKey(publicPem).export({ type: 'spki', format: 'der' });
  return sha256Hex(der).toUpperCase().match(/.{8}/g).slice(0, 4).join(' ');
}

const readIfExists = (p) => { try { return p && fs.existsSync(p) ? fs.readFileSync(p) : null; } catch { return null; } };

// Couleur de l'en-tete des modeles officiels (#002C57)
const HEAD = rgb(0, 0.173, 0.341);
const BLACK = rgb(0, 0, 0);
const BANNER = rgb(0.851, 0.851, 0.851);

/**
 * Mise en page d'un paragraphe compose de segments ({t, b, i, sup}) : retour a la ligne, justification,
 * retrait de premiere ligne. Renvoie la liste des lignes, chaque ligne etant une liste de mots
 * (un mot = suite de fragments de styles differents).
 */
function layoutParagraph(segs, fonts, size, width, indent) {
  const words = [];
  let cur = null;
  for (const s of segs) {
    const font = s.b && s.i ? fonts.bi : s.b ? fonts.b : s.i ? fonts.i : fonts.r;
    const fsize = s.sup ? size * 0.62 : size;
    for (const piece of safe(s.t).split(/( +)/)) {
      if (!piece) continue;
      if (/^ +$/.test(piece)) { cur = null; continue; }
      if (!cur) { cur = { frags: [], w: 0 }; words.push(cur); }
      const w = font.widthOfTextAtSize(piece, fsize);
      cur.frags.push({ t: piece, font, size: fsize, rise: s.sup ? size * 0.34 : 0, w });
      cur.w += w;
    }
  }
  const space = fonts.r.widthOfTextAtSize(' ', size);
  const lines = [];
  let line = [], lw = 0, avail = width - indent;
  for (const w of words) {
    const add = line.length ? space + w.w : w.w;
    if (line.length && lw + add > avail) { lines.push({ words: line, w: lw, avail }); line = [w]; lw = w.w; avail = width; }
    else { line.push(w); lw += add; }
  }
  if (line.length) lines.push({ words: line, w: lw, avail, last: true });
  return { lines, space };
}

function drawParagraph(page, para, x, y, lead, indent, justify = true) {
  const { lines, space } = para;
  lines.forEach((ln, i) => {
    const x0 = x + (i === 0 ? indent : 0);
    const gaps = ln.words.length - 1;
    const extra = justify && !ln.last && gaps > 0 ? (ln.avail - ln.w) / gaps : 0;
    let cx = x0;
    for (const w of ln.words) {
      for (const f of w.frags) { page.drawText(f.t, { x: cx, y: y - i * lead + f.rise, size: f.size, font: f.font, color: BLACK }); cx += f.w; }
      cx += space + extra;
    }
  });
  return lines.length;
}

/**
 * Genere la lettre de recommandation COMPLETE et definitive (A4, une page), conforme aux modeles
 * officiels de l'ENSPD (services/modeles.js). Le bloc de signature (signature manuscrite, cachet,
 * certificat, code, QR) est integre AVANT le calcul de l'empreinte : le Directeur signe donc
 * exactement le fichier qui sera publie, octet pour octet.
 */
async function generateLetterPdf(d) {
  const { reference, contenu: c, dateDocument, signataire, certificat, codeVerification, signatureImage, cachetImage, specimen } = d;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Recommandation pour un stage académique – ${c.nomEtudiant}`);
  pdf.setAuthor('ENSPD - Université de Douala');
  pdf.setSubject('Recommandation pour un stage académique');
  pdf.setKeywords([`ref:${reference}`, `n:${c.reference}`, `code:${codeVerification}`, `modele:${c.modele}`]);
  pdf.setProducer('ENSPD Gestion de stage');
  pdf.setCreator('ENSPD Gestion de stage');
  pdf.setCreationDate(new Date(dateDocument));
  pdf.setModificationDate(new Date(dateDocument));

  const W = 595.28, H = 841.89;
  const page = pdf.addPage([W, H]);
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const helvB = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fonts = {
    r: await pdf.embedFont(StandardFonts.TimesRoman),
    b: await pdf.embedFont(StandardFonts.TimesRomanBold),
    i: await pdf.embedFont(StandardFonts.TimesRomanItalic),
    bi: await pdf.embedFont(StandardFonts.TimesRomanBoldItalic),
  };
  const top = (yFromTop) => H - yFromTop;
  const T = (t, x, y, font, size, color = BLACK) => page.drawText(safe(t), { x, y, size, font, color });
  const wOf = (t, font, size) => font.widthOfTextAtSize(safe(t), size);
  /** Ligne composee de segments [texte, police], centree sur cx. */
  const runsCentered = (runs, cx, y, size, color = BLACK) => {
    const total = runs.reduce((s, [t, f]) => s + wOf(t, f, size), 0);
    let x = cx - total / 2;
    for (const [t, f] of runs) { T(t, x, y, f, size, color); x += wOf(t, f, size); }
  };
  const runsAt = (runs, x, y, size, color = BLACK) => { for (const [t, f, s] of runs) { T(t, x, y, f, s || size, color); x += wOf(t, f, s || size); } return x; };

  if (specimen) {
    page.drawText('SPECIMEN – DEMONSTRATION', { x: 92, y: 250, size: 44, font: helvB, color: rgb(0.8, 0.1, 0.1), opacity: 0.07, rotate: degrees(38) });
  }

  // ---------- En-tete institutionnel (identique aux modeles) ----------
  const udo = readIfExists(path.join(config.root, 'assets', 'logo-udo.jpg'));
  const enspd = readIfExists(path.join(config.root, 'assets', 'logo-enspd.png'));
  if (udo) { const im = await pdf.embedJpg(udo); page.drawImage(im, { x: 52, y: top(14 + 75), width: 62, height: 75 }); }
  if (enspd) { const im = await pdf.embedPng(enspd); page.drawImage(im, { x: 469.5, y: top(18 + 77.4), width: 63.6, height: 77.4 }); }
  const HS = 6.6, HL = 7.95;
  const gauche = [['REPUBLIQUE DU CAMEROUN'], ['Paix – Travail – Patrie', 1], ['-------------'], ['UNIVERSITE DE DOUALA'], ['----------'],
    ['ECOLE NATIONALE SUPERIEURE'], ['POLYTECHNIQUE DE DOUALA'], ['----------'], ['B.P. 2701 Douala'], ['Tél. (237) 697 542 240'], ['Site web : www.enspd-udo.cm']];
  const droite = [['REPUBLIC OF CAMEROON'], ['Peace – Work – Fatherland', 1], ['-------------'], ['THE UNIVERSITY OF DOUALA'], ['----------'],
    ['NATIONAL HIGHER POLYTECHNIC'], ['SCHOOL OF DOUALA'], ['----------'], ['P.O.Box:2701 Douala'], ['Phone :(237) 697 542 240'], ['Email: contact@enspd-udo.cm']];
  gauche.forEach(([t, it], i) => runsCentered([[t, it ? fonts.bi : fonts.b]], 199.5, top(20 + i * HL), HS, HEAD));
  droite.forEach(([t, it], i) => runsCentered([[t, it ? fonts.bi : fonts.b]], 376, top(20 + i * HL), HS, HEAD));

  // ---------- Bandeau du cursus (niveau 5) ----------
  let y0 = 122;                                        // ordonnee (depuis le haut) de la ligne N/Ref.
  if (c.bandeau) {
    page.drawRectangle({ x: 45.5, y: top(129.5), width: 504, height: 19.5, color: BANNER, borderColor: rgb(0.78, 0.78, 0.78), borderWidth: 0.4 });
    T(c.bandeau, 112.5, top(123.5), fonts.b, 9);
    y0 = 140;
  }

  // ---------- Reference et date ----------
  runsAt([['N/Réf.:  ', fonts.b], [c.reference ? `${c.reference.replace(/\/UDo.*$/, '')} ` : '_________ ', fonts.b], ['/UDo/ENSPD/DSE/SFAIP', fonts.b]], 42.5, top(y0), 11.5);
  runsAt([['Douala, le / ', fonts.b], ['the', fonts.i], ['  ', fonts.b], [c.date || '______________', fonts.b]], 385, top(y0), 11.5);

  // ---------- Expediteur / destinataire (cadre a droite) ----------
  const AX = 448, AS = 12, AL = 14.2;
  let ay = y0 + (c.bandeau ? 34.5 : 30);
  runsCentered([['Le Directeur', fonts.b], [' / ', fonts.b], ['The Director', fonts.i]], AX, top(ay), AS); ay += AL;
  runsCentered([['À', fonts.b], [' / ', fonts.b], ['To', fonts.i]], AX, top(ay), AS); ay += AL;
  runsCentered([[c.destinataire.fr, fonts.b]], AX, top(ay), AS); ay += AL;
  runsCentered([[c.destinataire.en, fonts.i]], AX, top(ay), AS); ay += AL;
  if (c.destinataire.entreprise) {
    ay += 6;
    const ent = layoutParagraph([{ t: c.destinataire.entreprise, b: true }], fonts, AS, 236, 0);
    for (const ln of ent.lines) {
      const txt = ln.words.map((w) => w.frags.map((f) => f.t).join('')).join(' ');
      runsCentered([[txt, fonts.b]], AX, top(ay), AS); ay += AL;
    }
  }

  // ---------- Objet, nom, niveau, filiere ----------
  let oy = Math.max(y0 + (c.bandeau ? 137 : 118), ay + 14);
  let x = runsAt([['O', fonts.b, 14], ['bjet', fonts.b]], 42.5, top(oy), 12);
  page.drawLine({ start: { x: 42.5, y: top(oy) - 1.6 }, end: { x, y: top(oy) - 1.6 }, thickness: 0.7, color: BLACK });
  runsAt([[' : ', fonts.b], [c.objet.fr, fonts.b]], x, top(oy), 12); oy += 14.2;
  runsAt([[`Subject: ${c.objet.en}`, fonts.i]], 42.5, top(oy), 12); oy += 19.5;
  const lib = `Nom de ${c.libelleEtudiant}`.replace(/^Nom de l’é/, 'Nom de l’é');
  x = runsAt([[`${lib} / `, fonts.b], ['Name of the student', fonts.i], [' :  ', fonts.b]], 42.5, top(oy), 12);
  runsAt([[c.nomEtudiant, fonts.b]], x, top(oy), 12); oy += 21;
  x = runsAt([['Niveau / ', fonts.b], ['Level', fonts.i], [` : ${c.niveau}      `, fonts.b], ['Filière / ', fonts.b], ['Branch', fonts.i], [' : ', fonts.b]], 42.5, top(oy), 12);
  // Filiere longue : retour a la ligne aligne sous le debut de la valeur
  const fil = layoutParagraph([{ t: c.filiere, b: true }], fonts, 12, W - 42.5 - x, 0);
  fil.lines.forEach((ln, i) => { T(ln.words.map((w) => w.frags.map((f) => f.t).join('')).join(' '), x, top(oy + i * 14), fonts.b, 12); });
  oy += (fil.lines.length - 1) * 14;

  // ---------- Corps bilingue sur deux colonnes ----------
  const bodyTop = oy + 30;               // filet vertical
  const SIG = 92;                        // hauteur reservee a la signature et au bloc electronique
  const limit = H - 26 - SIG;            // le corps doit se terminer au-dessus de cette ordonnee (depuis le haut)
  const FX = 47.7, EX = 302.8, CWID = 244, IND = 23;
  let size = 11, lead = 13.5, mise;
  for (;;) {
    const lay = (paras) => paras.map((p) => layoutParagraph(p, fonts, size, CWID, IND));
    const fr = lay(c.fr), en = lay(c.en);
    const h = (ps) => ps.reduce((s, p) => s + p.lines.length * lead, 0);
    const hauteur = Math.max(h(fr), h(en));
    mise = { fr, en, hauteur };
    if (bodyTop + 19 + hauteur <= limit || lead <= 12.4) break;
    lead -= 0.2;
    if (lead < 12.9 && size > 10.6) size = 10.6;
  }
  const firstY = bodyTop + 19;
  const colonne = (paras, cx) => {
    let yy = firstY;
    paras.forEach((p) => { const n = drawParagraph(page, p, cx, top(yy), lead, IND); yy += n * lead; });
    return yy;
  };
  // La formule d'appel ("Monsieur le Directeur General,") est en retrait comme dans le modele
  const endFr = colonne(mise.fr, FX);
  const endEn = colonne(mise.en, EX);
  const bodyEnd = Math.max(endFr, endEn) - lead + 6;
  page.drawLine({ start: { x: 297.6, y: top(bodyTop) }, end: { x: 297.6, y: top(bodyEnd) }, thickness: 0.75, color: BLACK });

  // ---------- Signature manuscrite + cachet (sous la colonne anglaise) ----------
  const brut = (config.directeur.nom || signataire || '').trim();
  const nomSignataire = /directeur/i.test(brut) ? '' : brut;
  const sigTop = bodyEnd + 6;
  const scx = 448;
  if (cachetImage) {
    const st = await pdf.embedPng(cachetImage);
    page.drawImage(st, { x: scx - 58, y: top(sigTop + 80), width: 78, height: 78, opacity: 0.92 });
  }
  if (signatureImage) {
    const sg = await pdf.embedPng(signatureImage);
    const sw = 128, sh = Math.min(44, (sg.height / sg.width) * sw);
    page.drawImage(sg, { x: scx - 22, y: top(sigTop + 16 + sh), width: sw, height: sh });
  }
  if (nomSignataire) runsCentered([[nomSignataire, fonts.b]], scx + 40, top(sigTop + 74), 11);

  // ---------- Bloc de signature electronique (sous la colonne francaise) ----------
  const url = `${config.publicVerifyUrl.replace(/\/$/, '')}/${reference}`;
  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 240, color: { dark: '#002c57', light: '#ffffff' } }));
  const qy = sigTop + 8, qs = 62;
  page.drawImage(qr, { x: FX, y: top(qy + qs), width: qs, height: qs });
  const tx = FX + qs + 8;
  let ly = qy + 8;
  const L = (runs, s = 6.9, col = HEAD) => { runsAt(runs.map(([t, f]) => [t, f]), tx, top(ly), s, col); ly += s + 2.6; };
  L([['Document signé électroniquement', helvB]], 7.4);
  L([['Signataire : ', helvB], [`Le Directeur de l’ENSPD${nomSignataire ? ` – ${nomSignataire}` : ''}`, helv]]);
  L([['Date : ', helvB], [`${frDateHeure(dateDocument)} (heure de Douala)`, helv]]);
  L([['Code de vérification : ', helvB], [codeVerification, helvB]]);
  L([['Certificat : ', helvB], [`${certificat.serie} · ${certFingerprint(certificat.cle_publique).split(' ').slice(0, 2).join(' ')}`, helv]]);
  L([['Vérifier : ', helvB], [url.replace(/^https?:\/\//, ''), helv]]);
  T('Toute modification de ce fichier invalide sa signature électronique.', FX, top(H - 16), helv, 6.2, rgb(0.35, 0.37, 0.4));
  T(`Dossier ${reference}`, W - 42.5 - wOf(`Dossier ${reference}`, helv, 6.2), top(H - 16), helv, 6.2, rgb(0.35, 0.37, 0.4));

  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

function writeFile(dir, name, buf) {
  const full = path.join(config.uploadDir, dir);
  fs.mkdirSync(full, { recursive: true });
  const p = path.join(full, name);
  fs.writeFileSync(p, buf);
  return p;
}
module.exports = { generateLetterPdf, writeFile, certFingerprint, sha256Hex };
