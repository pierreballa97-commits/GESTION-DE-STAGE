/**
 * Modeles officiels des lettres de recommandation de l'ENSPD (DSE / SFAIP).
 *
 * Reproduction fidele des quatre modeles Word fournis par l'ecole :
 *  - RECOMMANDATION_NIV_3_&_4      -> niveaux 3 et 4 (et troncs communs 1 et 2, meme modele)
 *  - Recommandation_N5_FI_ING      -> niveau 5, Cursus Ingenieur Formation Initiale
 *  - Recommandation_ALT            -> niveau 5, Cursus Ingenieur Alternance
 *  - Recommandation_MP             -> niveau 5, Cursus Master Professionnel
 *
 * Les parties en rouge des modeles (accords "(e)", "(te)", "(elle)", "(her)", titre du destinataire,
 * nom de l'entreprise, nom et filiere de l'etudiant) sont remplacees par les donnees du dossier.
 * Le reste du texte est repris mot pour mot.
 *
 * Ce module ne produit que du CONTENU structure (paragraphes = suites de segments) : il est utilise
 * a l'identique par le generateur PDF (services/letter.js) et par l'apercu de l'interface (API).
 */
const config = require('../config');

const REGIMES = {
  FI: { code: 'FI', libelle: 'Formation initiale (Cursus Ingénieur)', bandeau: 'CURSUS INGENIEUR FORMATION INITIALE' },
  ALT: { code: 'ALT', libelle: 'Alternance (Cursus Ingénieur)', bandeau: 'CURSUS INGENIEUR ALTERNANCE' },
  MP: { code: 'MP', libelle: 'Master professionnel', bandeau: 'CURSUS MASTER PROFESSIONNEL' },
};

const TITRES = {
  DG: { M: 'Monsieur le Directeur Général', F: 'Madame la Directrice Générale', en: 'The General Manager', dear: 'Dear General Manager' },
  D: { M: 'Monsieur le Directeur', F: 'Madame la Directrice', en: 'The Manager', dear: 'Dear Manager' },
};

const NOMBRES_FR = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];
const NOMBRES_EN = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad2 = (n) => String(n).padStart(2, '0');
const parts = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return { y, m, d }; };
const suffixe = (d) => (d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th');

/** "08 février au 02 juillet 2027" (annee commune) ou "15 décembre 2026 au 15 février 2027". */
function periodeFr(debut, fin) {
  const a = parts(debut), b = parts(fin);
  const g = `${pad2(a.d)} ${MOIS_FR[a.m - 1]}${a.y !== b.y ? ` ${a.y}` : ''}`;
  return `${g} au ${pad2(b.d)} ${MOIS_FR[b.m - 1]} ${b.y}`;
}
/** Segments anglais avec ordinal en exposant : 8th February to 2nd July 2027. */
function periodeEn(debut, fin) {
  const a = parts(debut), b = parts(fin);
  return [
    { t: String(a.d), b: true }, { t: suffixe(a.d), b: true, sup: true },
    { t: ` ${MOIS_EN[a.m - 1]}${a.y !== b.y ? ` ${a.y}` : ''} to `, b: true },
    { t: String(b.d), b: true }, { t: suffixe(b.d), b: true, sup: true },
    { t: ` ${MOIS_EN[b.m - 1]} ${b.y}`, b: true },
  ];
}
const dureeFr = (n) => `${NOMBRES_FR[n] || n} (${pad2(n)}) mois`;
const dureeEn = (n) => `${NOMBRES_EN[n] || n} (${pad2(n)}) month${n > 1 ? 's' : ''}`;

/** Sans accents et en capitales, comme la ligne "Filière / Branch" des modeles. */
const capitales = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toUpperCase();

const niveauChiffre = (n) => ({ TC1: '1', TC2: '2', '3A': '3', '4A': '4', '5A': '5' }[n] || String(n || ''));

/** Regime retenu pour un etudiant de niveau 5 (valeur saisie, sinon deduite de la filiere). */
function regimePour(etu) {
  if (etu.regime && REGIMES[etu.regime]) return etu.regime;
  const si = (config.cursus['Cursus Sciences de l’Ingénieur'] || []).includes(etu.filiere);
  return si ? 'MP' : 'FI';
}

/** Modele applicable : 'N34' (niveaux 1 a 4) ou 'N5' + bandeau de cursus. */
function modelePour(etu) {
  if (etu.niveau === '5A') { const r = regimePour(etu); return { code: `N5_${r}`, n5: true, regime: r, bandeau: REGIMES[r].bandeau }; }
  return { code: 'N34', n5: false, regime: null, bandeau: null };
}

/** Accords : F, M, ou null (forme inclusive du modele de niveau 5, masculin du modele 3-4). */
function accords(sexe, n5) {
  if (sexe === 'F') return { e: 'e', te: 'te', il: 'elle', him: 'her', he: 'she', his: 'her' };
  if (sexe === 'M' || !n5) return { e: '', te: '', il: 'il', him: 'him', he: 'he', his: 'his' };
  return { e: '(e)', te: '(te)', il: 'il(elle)', him: 'him(her)', he: 'he(she)', his: 'his(her)' };
}

/**
 * Contenu complet de la lettre.
 * @param {object} p { etu:{nom,prenom,niveau,filiere,sexe,regime}, entreprise, destCivilite:'M'|'F', destTitre:'DG'|'D',
 *                     periode:{debut,fin,mois}, referenceLettre, dateDocument }
 */
function contenuLettre(p) {
  const { etu, periode } = p;
  const modele = modelePour(etu);
  const n5 = modele.n5;
  const titre = TITRES[p.destTitre] || TITRES[n5 ? 'DG' : 'D'];
  const civ = p.destCivilite === 'F' ? 'F' : 'M';
  const destFr = titre[civ];
  const a = accords(etu.sexe, n5);
  // Le modele de niveau 5 ecrit "l'etudiant(e)" dans les libelles ; celui des niveaux 3-4 "l'etudiant".
  const libEtu = n5 ? (etu.sexe === 'F' ? 'l’étudiante' : etu.sexe === 'M' ? 'l’étudiant' : 'l’étudiant(e)') : (etu.sexe === 'F' ? 'l’étudiante' : 'l’étudiant');
  const mois = Number(periode.mois) || 1;

  const fr = [
    [{ t: `${destFr},` }],
    [{ t: `J’ai l’honneur de vous transmettre avec avis favorable, la demande de stage académique de l’étudiant${a.e} ci-dessus nommé${a.e}, régulièrement inscrit${a.e} à l’Ecole Nationale Supérieure Polytechnique de Douala (ENSPD) de l’Université de Douala.` }],
    [
      { t: `En effet, le stage académique sollicité par cet${a.te} étudiant${a.e} a une durée de ` }, { t: `${dureeFr(mois)},`, b: true },
      { t: ' dans la période allant du ' }, { t: periodeFr(periode.debut, periode.fin), b: true },
      { t: `, selon le calendrier académique de l’ENSPD. Ce séjour en milieu industriel lui permettra non seulement de répondre à une de vos préoccupations, mais aussi de compléter la solide formation qu’${a.il} a reçue dans les différents enseignements de sa filière.` },
    ],
    [{ t: 'Ce faisant, votre entreprise renforcera davantage l’excellente collaboration avec l’ENSPD construite au fil des années et participera à l’imprégnation de nos étudiants dans les milieux professionnels.' }],
    [{ t: `Compte tenu de ce qui précède et des performances de l’étudiant${a.e} au cours de son cursus, je recommande sans réserve que sa demande de stage soit agréée.` }],
    [{ t: 'Nous restons à votre entière disposition pour de plus amples renseignements que vous jugerez utiles.' }],
    [{ t: `Je vous prie d’agréer, ${destFr}, l’expression de ma parfaite considération.` }],
  ];
  const en = [
    [{ t: `${titre.dear},` }],
    [{ t: 'I have the honour to forward to you with a favourable opinion, the request for academic internship of the above-named student, regularly registered at the National Higher Polytechnic School of Douala (NHPSD) of the University of Douala.' }],
    [
      { t: 'Indeed, the academic internship requested by this student has a duration of ' }, { t: dureeEn(mois), b: true },
      { t: ', covering the period from ' }, ...periodeEn(periode.debut, periode.fin),
      { t: `, according to the academic calendar of the NHPSD. This passage in an industrial environment will not only allow ${a.him} to respond to one of your problems, but also to complete the solid training ${a.he} has received in the various courses of ${a.his} branch.` },
    ],
    [{ t: 'By doing so, your company will further strengthen the excellent collaboration built with the NHPSD over the years and will participate in the impregnation of our students in the professional environment.' }],
    [{ t: `Mindful of what has been said above coupled with the student's performance during ${a.his} scholarly curriculum, I strongly recommend that ${a.his} application for the internship be approved.` }],
    [{ t: 'We remain at your disposal for any further information that you may require.' }],
    [{ t: 'Please accept, Dear Manager, the expression of my highest consideration.' }],
  ];

  const filiere = capitales(etu.filiere);
  return {
    modele: modele.code,
    bandeau: modele.bandeau,
    regime: modele.regime,
    reference: p.referenceLettre || '',
    date: p.dateDocument ? new Date(p.dateDocument).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Douala' }) : '',
    expediteur: { fr: 'Le Directeur', en: 'The Director' },
    destinataire: { fr: destFr, en: titre.en, entreprise: p.entreprise || '' },
    objet: { fr: 'Recommandation pour un stage académique', en: 'Recommendation for an academic internship' },
    libelleEtudiant: libEtu,
    nomEtudiant: `${String(etu.nom || '').toUpperCase()} ${etu.prenom || ''}`.trim(),
    niveau: niveauChiffre(etu.niveau),
    filiere,
    fr,
    en,
  };
}

module.exports = { REGIMES, TITRES, contenuLettre, modelePour, regimePour, niveauChiffre, periodeFr, dureeFr };
