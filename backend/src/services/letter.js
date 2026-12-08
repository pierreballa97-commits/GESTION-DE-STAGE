const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb, BlendMode } = require('pdf-lib');
const QRCode = require('qrcode');
const config = require('../config');
const { sha256Hex } = require('../utils/crypto');

const BLUE = rgb(0.118, 0.373, 0.608);
const GREY = rgb(0.35, 0.35, 0.35);

const frDate = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const enDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Decoupe un texte en lignes selon la largeur disponible
function wrap(text, font, size, maxW) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > maxW && line) { lines.push(line); line = word; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}
// pdf-lib (polices standard) = WinAnsi : on retire ce qui n'y est pas
const safe = (s) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[  ]/g, ' ').replace(/[^\x09\x0a\x0d\x20-\x7e¡-ÿ€–—…“”]/g, '?');

const { textesLettre, dateFr, dateEn } = require('../utils/lettre-texte');

const NAVY = rgb(0.1, 0.2, 0.45);
const BLACK = rgb(0, 0, 0);
const PW = 595.28, PH = 841.89, MG = 40, CW = PW - 2 * MG;
// Zone reservee au visuel de signature (signature personnelle + cachet) et boite de signature electronique
const SIGN_LABEL_Y = 206, SIGN_ZONE = { x: PW - MG - 230, y: 112, w: 230, h: 88 }, ESIGN_TOP = 108;

const readAsset = (name) => { try { return fs.readFileSync(path.join(config.root, 'assets', name)); } catch { return null; } };

// Decoupe un paragraphe (premiere ligne plus etroite = retrait)
function wrapPara(text, font, size, width, indent) {
  const lines = []; let line = ''; let max = width - indent;
  for (const word of String(text).split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) > max && line) { lines.push(line); line = word; max = width; } else line = test;
  }
  lines.push(line);
  return lines;
}
function layoutColumn(paras, font, size, width, indent) {
  return paras.map((p) => wrapPara(safe(p), font, size, width, indent));
}
const columnHeight = (cols, lead, gap) => cols.reduce((h, ls) => h + ls.length * lead + gap, 0);

function drawColumn(page, cols, font, size, x, yTop, width, indent, lead, gap) {
  let y = yTop;
  for (const lines of cols) {
    lines.forEach((l, i) => {
      const ind = i === 0 ? indent : 0;
      const last = i === lines.length - 1;
      const words = l.split(' ');
      const avail = width - ind;
      const natural = font.widthOfTextAtSize(l, size);
      if (!last && words.length > 1 && natural < avail) { // justification : l'espace restant est reparti entre les mots
        const extra = (avail - font.widthOfTextAtSize(words.join(''), size)) / (words.length - 1);
        let cx = x + ind;
        for (const w of words) { page.drawText(w, { x: cx, y, size, font, color: BLACK }); cx += font.widthOfTextAtSize(w, size) + extra; }
      } else page.drawText(l, { x: x + ind, y, size, font, color: BLACK });
      y -= lead;
    });
    y -= gap;
  }
  return y;
}

/** Genere le PDF NON signe de la lettre de recommandation, selon le modele officiel de l'ENSPD (A4, bilingue FR/EN). */
async function generateLetterPdf({ reference, referenceLettre, etu, entreprise, destinataire, adresse, debut, fin, dateEmission }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Lettre de recommandation ${reference}`);
  pdf.setAuthor('ENSPD - Université de Douala');
  pdf.setCreationDate(new Date(dateEmission));
  pdf.setModificationDate(new Date(dateEmission));
  const page = pdf.addPage([PW, PH]);
  const H = await pdf.embedFont(StandardFonts.Helvetica);
  const HB = await pdf.embedFont(StandardFonts.HelveticaBold);
  const HI = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const T = await pdf.embedFont(StandardFonts.TimesRoman);
  const TB = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const TI = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const text = (t, x, y, size, font, color = BLACK) => page.drawText(safe(t), { x, y, size, font, color });
  const centered = (t, cx, y, size, font, color = BLACK) => text(t, cx - font.widthOfTextAtSize(safe(t), size) / 2, y, size, font, color);
  const tx = textesLettre({ destinataire, debut, fin });

  // ---- En-tete : logo Universite | texte FR / EN | logo ENSPD
  const top = PH - 30, logoH = 70;
  for (const [file, kind, right] of [['logo-udo.jpg', 'jpg', false], ['logo-enspd.png', 'png', true]]) {
    const bytes = readAsset(file);
    if (!bytes) continue;
    try {
      const img = kind === 'jpg' ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
      const w = (img.width / img.height) * logoH;
      page.drawImage(img, { x: right ? PW - MG - w : MG, y: top - logoH, width: w, height: logoH });
    } catch { /* logo illisible : l'en-tete reste valide */ }
  }
  const colFr = [['REPUBLIQUE DU CAMEROUN', HB], ['Paix – Travail – Patrie', HI], ['-------------', H], ['UNIVERSITE DE DOUALA', HB], ['-----------', H],
    ['ECOLE NATIONALE SUPERIEURE', HB], ['POLYTECHNIQUE DE DOUALA', HB], ['-----------', H], ['B.P. 2701 Douala', HB], ['Tél. (237) 697 542 240', HB], ['Site web : www.enspd-udo.cm', HB]];
  const colEn = [['REPUBLIC OF CAMEROON', HB], ['Peace – Work – Fatherland', HI], ['-------------', H], ['THE UNIVERSITY OF DOUALA', HB], ['-----------', H],
    ['NATIONAL HIGHER POLYTECHNIC', HB], ['SCHOOL OF DOUALA', HB], ['-----------', H], ['P.O.Box:2701 Douala', HB], ['Phone :(237) 697 542 240', HB], ['Email: contact@enspd-udo.cm', HB]];
  const cxFr = PW / 2 - 100, cxEn = PW / 2 + 100;
  colFr.forEach(([t, f], i) => centered(t, cxFr, top - 8 - i * 7.2, 6.3, f, NAVY));
  colEn.forEach(([t, f], i) => centered(t, cxEn, top - 8 - i * 7.2, 6.3, f, NAVY));

  // ---- Reference et date
  let y = top - 96;
  text('N/Réf.: ', MG, y, 10, TB);
  text(`${referenceLettre}`, MG + TB.widthOfTextAtSize('N/Réf.: ', 10), y, 10, TB);
  const dateTxt = `Douala, le ${dateFr(dateEmission)} / the ${dateEn(dateEmission)}`;
  text(dateTxt, PW - MG - TB.widthOfTextAtSize(safe(dateTxt), 10), y, 10, TB);

  // ---- Bloc expediteur / destinataire (centre dans la moitie droite)
  y -= 24;
  const bx = PW - MG - 125, bw = 250;
  centered('Le Directeur / The Director', bx, y, 10.5, TB); y -= 12.5;
  centered('À / To', bx, y, 10.5, TB); y -= 12.5;
  centered(tx.destinataireFr, bx, y, 10.5, TB); y -= 12.5;
  centered(tx.destinataireEn, bx, y, 10.5, TI); y -= 14;
  for (const l of wrapPara(safe(String(entreprise).toUpperCase()), TB, 10.5, bw, 0)) { centered(l, bx, y, 10.5, TB); y -= 12.5; }
  if (adresse) for (const l of wrapPara(safe(adresse), T, 9, bw, 0)) { centered(l, bx, y, 9, T); y -= 11; }

  // ---- Objet, etudiant
  y -= 8;
  text('Objet : ', MG, y, 10.5, TB); text('Recommandation pour un stage académique', MG + TB.widthOfTextAtSize('Objet : ', 10.5), y, 10.5, TB); y -= 12.5;
  text('Subject: Recommendation for an academic internship', MG, y, 10, TI); y -= 17;
  const nomEtu = `${etu.nom} ${etu.prenom}`.toUpperCase();
  text('Nom de l’étudiant(e) / ', MG, y, 10.5, TB);
  text('Name of the student: ', MG + TB.widthOfTextAtSize(safe('Nom de l’étudiant(e) / '), 10.5), y, 10.5, TI);
  text(nomEtu, MG + TB.widthOfTextAtSize(safe('Nom de l’étudiant(e) / '), 10.5) + TI.widthOfTextAtSize('Name of the student: ', 10.5) + 4, y, 10.5, TB); y -= 15;
  const niv = `Niveau / Level : ${etu.niveau}`;
  text(niv, MG, y, 10.5, TB);
  const fil = `Filière / Branch : ${String(etu.filiere).toUpperCase()}`;
  text(fil, MG + TB.widthOfTextAtSize(safe(niv), 10.5) + 18, y, 10.5, TB);
  y -= 22;

  // ---- Corps de la lettre : deux colonnes FR | EN, taille ajustee pour laisser la place a la signature
  const gutter = 22, cw = (CW - gutter) / 2, indent = 18;
  let size = 10.5, colsFr, colsEn, lead, gap;
  for (; size >= 8.25; size -= 0.25) {
    lead = size * 1.22; gap = size * 0.45;
    colsFr = layoutColumn(tx.fr, T, size, cw, indent);
    colsEn = layoutColumn(tx.en, T, size, cw, indent);
    if (y - Math.max(columnHeight(colsFr, lead, gap), columnHeight(colsEn, lead, gap)) >= SIGN_LABEL_Y + 18) break;
  }
  const yTop = y;
  const e1 = drawColumn(page, colsFr, T, size, MG, yTop, cw, indent, lead, gap);
  const e2 = drawColumn(page, colsEn, T, size, MG + cw + gutter, yTop, cw, indent, lead, gap);
  page.drawLine({ start: { x: MG + cw + gutter / 2, y: yTop + size }, end: { x: MG + cw + gutter / 2, y: Math.min(e1, e2) + lead }, thickness: 0.7, color: BLACK });

  // ---- Emplacement du visuel de signature (le Directeur appose sa signature et son cachet a la signature)
  centered('Le Directeur / The Director', SIGN_ZONE.x + SIGN_ZONE.w / 2, SIGN_LABEL_Y, 10, TB);

  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

// Place une image dans un cadre en conservant ses proportions
function fit(img, maxW, maxH) { const k = Math.min(maxW / img.width, maxH / img.height); return { w: img.width * k, h: img.height * k }; }
async function embedAny(pdf, buf) {
  if (!buf) return null;
  try { return buf[0] === 0x89 ? await pdf.embedPng(buf) : await pdf.embedJpg(buf); } catch { return null; }
}

/** Appose le visuel (signature personnelle + cachet) et le bloc de signature electronique (visible) + QR sur le PDF a signer. */
async function stampSignedPdf({ unsignedBytes, signataire, fonction, dateSignature, certificat, digestHex, signatureB64, codeVerification, reference, referenceLettre, signatureImage, cachetImage }) {
  const pdf = await PDFDocument.load(unsignedBytes);
  const page = pdf.getPage(0);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = MG, W = PW - 2 * MG;
  const url = `${config.publicVerifyUrl.replace(/\/$/, '')}/${reference}`;

  // Visuel : cachet puis signature personnelle, par-dessus (fusion "multiplier" : un fond blanc reste transparent)
  const cachet = await embedAny(pdf, cachetImage);
  const sig = await embedAny(pdf, signatureImage);
  if (cachet) { const { w, h } = fit(cachet, 92, 88); page.drawImage(cachet, { x: SIGN_ZONE.x + 12, y: SIGN_ZONE.y + (SIGN_ZONE.h - h) / 2, width: w, height: h, blendMode: BlendMode.Multiply }); }
  if (sig) { const { w, h } = fit(sig, 150, 70); page.drawImage(sig, { x: SIGN_ZONE.x + 70, y: SIGN_ZONE.y + 8 + (70 - h) / 2, width: w, height: h, blendMode: BlendMode.Multiply }); }

  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 220 }));
  const top = ESIGN_TOP, bh = 84;
  page.drawRectangle({ x: M, y: top - bh, width: W, height: bh, borderColor: BLUE, borderWidth: 1, color: rgb(0.95, 0.97, 1) });
  page.drawImage(qr, { x: M + W - 78, y: top - 76, width: 70, height: 70 });
  const L = (t, y, o = {}) => page.drawText(safe(t), { x: M + 8, y, size: o.size ?? 7.5, font: o.bold ? bold : font, color: o.color ?? rgb(0.1, 0.1, 0.1) });
  L('SIGNÉ NUMÉRIQUEMENT', top - 13, { bold: true, size: 9, color: BLUE });
  L(`Signataire : ${/directeur/i.test(signataire) ? '' : `${signataire} - `}${fonction}`, top - 25);
  L(`Date de signature : ${new Date(dateSignature).toISOString().replace('T', ' ').slice(0, 19)} UTC`, top - 35);
  L(`Certificat : ${certificat.serie} (${certificat.autorite})`, top - 45);
  L(`Validité : ${certificat.valide_du.slice(0, 10)} -> ${certificat.valide_au.slice(0, 10)}`, top - 55);
  L(`Empreinte SHA-256 du document signé : ${digestHex.slice(0, 32)}...`, top - 65, { size: 6.5 });
  L(`Code de vérification : ${codeVerification}   |   Référence : ${reference}`, top - 74, { bold: true });
  L(`Vérifier : ${url}`, top - 82, { size: 6.5, color: GREY });

  // Signature detachee embarquee dans les metadonnees du PDF (relue par le controle d'integrite)
  pdf.setKeywords([`ref:${referenceLettre}`, `sig:${signatureB64.slice(0, 60)}`, `digest:${digestHex}`]);
  pdf.setModificationDate(new Date(dateSignature));
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

function writeFile(dir, name, buf) {
  const full = path.join(config.uploadDir, dir);
  fs.mkdirSync(full, { recursive: true });
  const p = path.join(full, name);
  fs.writeFileSync(p, buf);
  return p;
}
module.exports = { generateLetterPdf, stampSignedPdf, writeFile, sha256Hex };
