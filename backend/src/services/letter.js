const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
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

/** Genere le PDF NON signe de la lettre de recommandation (A4, bilingue FR/EN comme l'apercu du frontend). */
async function generateLetterPdf({ reference, referenceLettre, etu, entreprise, destinataire, adresse, mission, duree, debut, fin, dateEmission }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Lettre de recommandation ${reference}`);
  pdf.setAuthor('ENSPD - Université de Douala');
  pdf.setCreationDate(new Date(dateEmission));
  pdf.setModificationDate(new Date(dateEmission));
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 50, W = 595.28 - 2 * M;
  let y = 790;
  const T = (t, o = {}) => page.drawText(safe(t), { x: o.x ?? M, y: o.y ?? y, size: o.size ?? 10, font: o.bold ? bold : font, color: o.color ?? rgb(0, 0, 0) });
  const paragraph = (text, x, width, size = 9.5, lead = 13) => {
    for (const l of wrap(safe(text), font, size, width)) { T(l, { x, size }); y -= lead; }
  };

  // --- En-tete : institution (FR) | logo | institution (EN)
  const colW = 190;
  const head = (lines, x, align) => {
    let yy = y;
    for (const [txt, b, sz] of lines) {
      for (const l of wrap(safe(txt), b ? bold : font, sz, colW)) {
        const w = (b ? bold : font).widthOfTextAtSize(l, sz);
        page.drawText(l, { x: align === 'right' ? x + colW - w : x, y: yy, size: sz, font: b ? bold : font, color: rgb(0.1, 0.1, 0.1) });
        yy -= sz + 3;
      }
    }
  };
  head([['Université de Douala', true, 9.5], ['École Nationale Supérieure Polytechnique de Douala', false, 8.5]], M, 'left');
  head([['The University of Douala', true, 9.5], ['National Advanced School of Engineering of Douala', false, 8.5]], M + W - colW, 'right');
  try {
    const logo = await pdf.embedPng(fs.readFileSync(path.join(config.root, 'assets', 'logo.png')));
    const h = 54, w = (logo.width / logo.height) * h;
    page.drawImage(logo, { x: M + W / 2 - w / 2, y: y - 44, width: w, height: h });
  } catch { /* logo absent : l'en-tete reste valide */ }
  y -= 66;
  page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 1, color: BLUE });
  y -= 26;

  T(`N° ${referenceLettre}`, { bold: true, size: 10 });
  const place = `Douala, le ${frDate(dateEmission)}`;
  T(place, { x: M + W - font.widthOfTextAtSize(safe(place), 10), size: 10 }); y -= 28;

  T(`À ${destinataire || 'Monsieur/Madame le Responsable des Ressources Humaines'}`, { bold: true }); y -= 14;
  T(entreprise); y -= 14;
  if (adresse) { T(adresse); y -= 14; }
  y -= 12;
  T('Objet : lettre de recommandation de stage', { bold: true, size: 11.5, color: BLUE }); y -= 24;
  T(`Nom : ${etu.prenom} ${etu.nom}  ·  Niveau : ${etu.niveau}  ·  Filière : ${etu.filiere}`, { size: 9.5 }); y -= 22;

  const sem = Math.max(1, Math.round((new Date(fin) - new Date(debut)) / 86400000 / 7));
  const nomComplet = `${etu.prenom} ${etu.nom}`;
  const fr = [
    `Monsieur, j'ai l'honneur de recommander à votre bienveillante attention l'étudiant(e) ${nomComplet}, inscrit(e) en niveau ${etu.niveau}, filière ${etu.filiere}, matricule ${etu.matricule}.`,
    `Il/elle sollicite un stage au sein de ${entreprise} du ${frDate(debut)} au ${frDate(fin)}, soit ${sem} semaines${mission ? `, sur le thème : ${mission}` : ''}. Nous vous remercions de l'accueil que vous voudrez bien lui réserver.`,
  ];
  const en = [
    `Dear Sir, I have the honour to recommend to your kind attention the student ${nomComplet}, enrolled in level ${etu.niveau}, ${etu.filiere}, registration number ${etu.matricule}.`,
    `He/she is applying for an internship at ${entreprise} from ${enDate(debut)} to ${enDate(fin)}, i.e. ${sem} weeks${mission ? `, on the topic: ${mission}` : ''}. We thank you in advance for your kind reception.`,
  ];
  const cw = (W - 24) / 2;
  const top = y;
  T('Français', { bold: true, size: 9.5, color: BLUE }); y -= 15;
  for (const p of fr) { paragraph(p, M, cw); y -= 5; }
  const yFr = y;
  y = top;
  T('English', { bold: true, size: 9.5, color: BLUE, x: M + cw + 24 }); y -= 15;
  for (const p of en) { paragraph(p, M + cw + 24, cw); y -= 5; }
  y = Math.min(y, yFr) - 18;

  T('Le Directeur de l\'ENSPD', { bold: true, x: M + W - 150 }); y -= 13;
  T('(signature électronique ci-dessous)', { size: 8, color: GREY, x: M + W - 150 });

  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

/** Appose le bloc de signature electronique (visible) + QR sur le PDF a signer. */
async function stampSignedPdf({ unsignedBytes, signataire, fonction, dateSignature, certificat, digestHex, signatureB64, codeVerification, reference, referenceLettre }) {
  const pdf = await PDFDocument.load(unsignedBytes);
  const page = pdf.getPage(0);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 60, W = 595.28 - 2 * M;
  const url = `${config.publicVerifyUrl.replace(/\/$/, '')}/${reference}`;
  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 220 }));
  const top = 215;
  page.drawRectangle({ x: M, y: top - 120, width: W, height: 120, borderColor: BLUE, borderWidth: 1, color: rgb(0.95, 0.97, 1) });
  page.drawImage(qr, { x: M + W - 104, y: top - 112, width: 96, height: 96 });
  const L = (t, y, o = {}) => page.drawText(safe(t), { x: M + 10, y, size: o.size ?? 8.5, font: o.bold ? bold : font, color: o.color ?? rgb(0.1, 0.1, 0.1) });
  L('SIGNÉ NUMÉRIQUEMENT', top - 16, { bold: true, size: 10, color: BLUE });
  L(`Signataire : ${/directeur/i.test(signataire) ? '' : `${signataire} - `}${fonction}`, top - 31);
  L(`Date de signature : ${new Date(dateSignature).toISOString().replace('T', ' ').slice(0, 19)} UTC`, top - 44);
  L(`Certificat : ${certificat.serie} (${certificat.autorite})`, top - 57);
  L(`Validité : ${certificat.valide_du.slice(0, 10)} -> ${certificat.valide_au.slice(0, 10)}`, top - 70);
  L(`Empreinte SHA-256 du document signé : ${digestHex.slice(0, 32)}...`, top - 83, { size: 7.5 });
  L(`Code de vérification : ${codeVerification}   |   Référence : ${reference}`, top - 96, { bold: true });
  L(`Vérifier : ${url}`, top - 109, { size: 7.5, color: GREY });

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
