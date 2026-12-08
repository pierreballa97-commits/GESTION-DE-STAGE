// Textes de la lettre de recommandation (modele officiel ENSPD, bilingue FR/EN).
// ATTENTION : frontend/src/lettre.js contient la meme logique pour l'apercu : garder les deux synchronises.

const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const N_FR = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];
const N_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

const p2 = (n) => String(n).padStart(2, '0');
const parts = (iso) => { const d = new Date(iso); return { j: d.getUTCDate(), m: d.getUTCMonth(), a: d.getUTCFullYear() }; };
const ordinal = (n) => `${p2(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}`;

/** "06 juillet 2026" */
const dateFr = (iso) => { const d = parts(iso); return `${p2(d.j)} ${MOIS_FR[d.m]} ${d.a}`; };
/** "06th July 2026" */
const dateEn = (iso) => { const d = parts(iso); return `${ordinal(d.j)} ${MOIS_EN[d.m]} ${d.a}`; };

/** "du 06 juillet au 28 août 2026" (l'annee n'est repetee que si elle change) */
function periodeFr(debut, fin) {
  const a = parts(debut), b = parts(fin);
  return `du ${p2(a.j)} ${MOIS_FR[a.m]}${a.a !== b.a ? ` ${a.a}` : ''} au ${p2(b.j)} ${MOIS_FR[b.m]} ${b.a}`;
}
function periodeEn(debut, fin) {
  const a = parts(debut), b = parts(fin);
  return `from ${ordinal(a.j)} ${MOIS_EN[a.m]}${a.a !== b.a ? ` ${a.a}` : ''} to ${ordinal(b.j)} ${MOIS_EN[b.m]} ${b.a}`;
}

/** Duree : mois si >= 45 jours, sinon semaines. Ex. { n: 2, unite: 'mois' } */
function dureeStage(debut, fin) {
  const jours = Math.max(1, Math.round((new Date(fin) - new Date(debut)) / 86400000) + 1);
  if (jours >= 45) return { n: Math.max(1, Math.round(jours / 30.44)), unite: 'mois' };
  return { n: Math.max(1, Math.round(jours / 7)), unite: 'semaines' };
}
const nombre = (n, mots) => (n <= 12 ? `${mots[n]} (${p2(n)})` : String(n));
function dureeFr({ n, unite }) { return `${nombre(n, N_FR)} ${unite === 'mois' ? 'mois' : n > 1 ? 'semaines' : 'semaine'}`; }
function dureeEn({ n, unite }) { return `${nombre(n, N_EN)} ${unite === 'mois' ? 'month' : 'week'}${n > 1 ? 's' : ''}`; }

/** Traduction du destinataire : { titre: "The General Manager", vocatif: "Dear General Manager" } */
function destinataireEn(dest = '') {
  if (/g[ée]n[ée]ra/i.test(dest)) return { titre: 'The General Manager', vocatif: 'Dear General Manager', role: 'General Manager' };
  if (/ressources humaines|\bdrh\b/i.test(dest)) return { titre: 'The Human Resources Manager', vocatif: 'Dear Sir/Madam', role: 'Sir/Madam' };
  if (/directeur|directrice/i.test(dest)) return { titre: 'The Director', vocatif: 'Dear Director', role: 'Director' };
  return { titre: 'The Manager', vocatif: 'Dear Sir/Madam', role: 'Sir/Madam' };
}

/** Tous les textes de la lettre. */
function textesLettre({ destinataire, debut, fin }) {
  const dest = (destinataire || 'Monsieur le Directeur Général').trim();
  const en = destinataireEn(dest);
  const d = dureeStage(debut, fin);
  const fr = [
    `${dest},`,
    'J’ai l’honneur de vous transmettre avec avis favorable, la demande de stage académique de l’étudiant(e) ci-dessus nommé(e), régulièrement inscrit(e) à l’Ecole Nationale Supérieure Polytechnique de Douala (ENSPD) de l’Université de Douala.',
    `En effet, le stage académique sollicité par cet(te) étudiant(e) a une durée de ${dureeFr(d)}, dans la période allant ${periodeFr(debut, fin)}, selon le calendrier académique de l’ENSPD. Ce séjour en milieu industriel lui permettra non seulement de répondre à une de vos préoccupations, mais aussi de compléter la solide formation qu’il/elle a reçue dans les différents enseignements de sa filière.`,
    'Ce faisant, votre entreprise renforcera davantage l’excellente collaboration avec l’ENSPD construite au fil des années et participera à l’imprégnation de nos étudiants dans les milieux professionnels.',
    'Compte tenu de ce qui précède et des performances de l’étudiant(e) au cours de son cursus, je recommande sans réserve que sa demande de stage soit agréée.',
    'Nous restons à votre entière disposition pour de plus amples renseignements que vous jugerez utiles.',
    `Je vous prie d’agréer, ${dest}, l’expression de ma parfaite considération.`,
  ];
  const eng = [
    `${en.vocatif},`,
    'I have the honour to forward to you with a favourable opinion, the request for academic internship of the above-named student, regularly registered at the National Higher Polytechnic School of Douala (NHPSD) of the University of Douala.',
    `Indeed, the academic internship requested by this student has a duration of ${dureeEn(d)}, covering the period ${periodeEn(debut, fin)}, according to the academic calendar of the NHPSD. This passage in an industrial environment will not only allow him/her to respond to one of your problems, but also to complete the solid training he/she has received in the various courses of his/her branch.`,
    'By doing so, your company will further strengthen the excellent collaboration built with the NHPSD over the years and will participate in the impregnation of our students in the professional environment.',
    'Mindful of what has been said above coupled with the student\'s performance during his/her scholarly curriculum, I strongly recommend that his/her application for the internship be approved.',
    'We remain at your disposal for any further information that you may require.',
    `Please accept, ${en.vocatif}, the expression of my highest consideration.`,
  ];
  return { fr, en: eng, destinataireFr: dest, destinataireEn: en.titre };
}

module.exports = { textesLettre, dateFr, dateEn, periodeFr, periodeEn, dureeStage, dureeFr, dureeEn, destinataireEn };
