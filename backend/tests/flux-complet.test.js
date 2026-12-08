process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), `enspd-test-${process.pid}`);
process.env.DEMO_KEY_PATH = require('path').join(process.env.UPLOAD_DIR, 'demo-private.pem');

const test = require('node:test');
const { before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const request = require('supertest');
const { createApp } = require('../src/app');
const { seed } = require('../src/db/seed');
const { outbox } = require('../src/services/mail');

fs.mkdirSync(process.env.UPLOAD_DIR, { recursive: true });
seed();
const app = createApp();
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
// Quitus + recus : un vrai PDF de 4 pages (2 quitus + 2 recus), et des PDF trop courts (refuses)
let PDF2, PDF1, PDF3, PNG;
before(async () => {
  const { PDFDocument } = require('pdf-lib');
  const mk = async (n) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([595, 842]); return Buffer.from(await d.save()); };
  PDF2 = await mk(4); PDF1 = await mk(1); PDF3 = await mk(3);
  PNG = fs.readFileSync(require('path').join(__dirname, '..', 'assets', 'signature-specimen.png'));
});
const keyPem = fs.readFileSync(process.env.DEMO_KEY_PATH);
const sign = (digestHex) => crypto.sign('sha256', Buffer.from(digestHex, 'hex'), crypto.createPrivateKey(keyPem)).toString('base64');

const S = {}; // etat partage entre les tests (le scenario est sequentiel)
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const dossier = (r, over = {}) => {
  const f = { entreprise: 'Camtel', adresse: 'Bonanjo', ville: 'Douala', destinataire: 'Le DRH', mission: 'Developpement web', duree: '2 mois', debut: '2027-01-10', fin: '2027-03-10', ...over };
  Object.entries(f).forEach(([k, v]) => { r = r.field(k, v); });
  return r;
};
const withPieces = (r) => r.attach('quitus', PDF2, { filename: 'quitus-recus.pdf', contentType: 'application/pdf' })
  .attach('certificat_scolarite', PDF, { filename: 'cert.pdf', contentType: 'application/pdf' });

test('matricule : format annee + G + 5 chiffres', async () => {
  const base = { nom: 'Test', prenom: 'Format', email: 'fmt@mail.cm', password: 'Secret123', filiere: 'GIT', niveau: '3A', consentement: true, sexe: 'M' };
  for (const m of ['ENSPD-2026-0318', '23G587', '23X00587', '2023G00587', '23G0058']) {
    const r = await request(app).post('/api/auth/inscription').send({ ...base, matricule: m });
    assert.equal(r.status, 400, `${m} doit etre refuse`);
  }
});

test('inscription : consentement obligatoire et coherence niveau / filiere', async () => {
  const base = { matricule: '25G00011', nom: 'Ngo', prenom: 'Anne', email: 'anne@mail.cm', password: 'Secret123', consentement: true, sexe: 'M' };
  let r = await request(app).post('/api/auth/inscription').send({ ...base, niveau: 'TC1', filiere: 'Génie Civil', consentement: undefined });
  assert.equal(r.status, 400, 'sans consentement');
  r = await request(app).post('/api/auth/inscription').send({ ...base, niveau: 'TC1', filiere: 'Génie Civil' });
  assert.equal(r.status, 400, 'niveau 1 = tronc commun, pas de specialite');
  r = await request(app).post('/api/auth/inscription').send({ ...base, niveau: '5A', filiere: 'Tronc commun – Cursus Ingénieur' });
  assert.equal(r.status, 400, 'niveau 5 = specialite');
  r = await request(app).post('/api/auth/inscription').send({ ...base, niveau: 'TC1', filiere: 'Tronc commun – Cursus Ingénieur' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await request(app).post('/api/auth/inscription').send({ ...base, matricule: '24G00012', email: 'sd@mail.cm', niveau: '4A', filiere: 'Science des Données et Intelligence Artificielle' });
  assert.equal(r.status, 201, 'filiere du cursus Sciences de l Ingenieur');
  const c = await request(app).get('/api/constantes');
  assert.equal(c.body.niveaux.length, 5); assert.equal(Object.values(c.body.cursus).flat().length, 15);
});

test('inscription -> activation -> connexion etudiant', async () => {
  const body = { matricule: '22G00001', nom: 'Mballa', prenom: 'Aline', email: 'aline@mail.cm', password: 'Secret123', filiere: 'Génie Informatique et Télécommunications', niveau: '4A', consentement: true, sexe: 'F' };
  let r = await request(app).post('/api/auth/inscription').send(body);
  assert.equal(r.status, 201); assert.match(r.body.devCode, /^\d{6}$/);
  // connexion avant activation refusee
  r = await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: '22G00001', password: 'Secret123' });
  assert.equal(r.status, 403);
  // mauvais code
  r = await request(app).post('/api/auth/activation').send({ email: body.email, code: '000000' });
  assert.equal(r.status, 400);
  const code = outbox.at(-1).text.match(/: (\d{6})/)[1];
  r = await request(app).post('/api/auth/activation').send({ email: body.email, code });
  assert.equal(r.status, 200); assert.ok(r.body.token);
  r = await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: 'aline@mail.cm', password: 'Secret123' });
  assert.equal(r.status, 200); S.etu = r.body.token;
  r = await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: '22G00001', password: 'faux' });
  assert.equal(r.status, 401);
  // mot de passe faible
  r = await request(app).post('/api/auth/inscription').send({ ...body, matricule: '22G00002', email: 'x@mail.cm', password: 'abc' });
  assert.equal(r.status, 400);
});

test('connexions cloisonnees : pas de choix de role', async () => {
  let r = await request(app).post('/api/auth/directeur/connexion').send({ email: 'directeur@enspd-udo.cm', password: 'Directeur@2026' });
  assert.equal(r.status, 200); S.dir = r.body.token;
  r = await request(app).post('/api/auth/direction/connexion').send({ email: 'directeur@enspd-udo.cm', password: 'Directeur@2026' });
  assert.equal(r.status, 401, 'le Directeur ne peut pas se connecter par l\'espace Direction');
  r = await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: 'directeur@enspd-udo.cm', password: 'Directeur@2026' });
  assert.equal(r.status, 401);
});

test('Directeur cree un compte Direction -> invitation a usage unique', async () => {
  let r = await request(app).post('/api/directeur/comptes').set(auth(S.etu)).send({ nom: 'Kamga', prenom: 'Paul', email: 'paul@enspd-udo.cm' });
  assert.equal(r.status, 403, 'un etudiant ne cree pas de compte Direction');
  r = await request(app).post('/api/directeur/comptes').set(auth(S.dir)).send({ nom: 'Kamga', prenom: 'Paul', email: 'paul@enspd-udo.cm' });
  assert.equal(r.status, 201); assert.equal(r.body.compte.statut, 'invite');
  const token = r.body.devLienInvitation.split('token=')[1];
  // pas de connexion possible avant activation (aucun mot de passe provisoire)
  r = await request(app).post('/api/auth/direction/connexion').send({ email: 'paul@enspd-udo.cm', password: 'Provisoire1' });
  assert.equal(r.status, 401);
  r = await request(app).get(`/api/auth/invitation/${token}`);
  assert.equal(r.status, 200); assert.equal(r.body.email, 'paul@enspd-udo.cm');
  r = await request(app).post(`/api/auth/invitation/${token}`).send({ password: 'Paul12345' });
  assert.equal(r.status, 200); S.dn = r.body.token;
  r = await request(app).post(`/api/auth/invitation/${token}`).send({ password: 'Autre12345' });
  assert.equal(r.status, 404, 'le lien est a usage unique');
});

test('etudiant : validations du depot', async () => {
  let r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { fin: '2026-12-01' });
  assert.equal(r.status, 400, 'fin avant debut');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { soumettre: 'true' });
  assert.equal(r.status, 400, 'soumission sans pieces');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)))
    .attach('quitus', Buffer.from('MZ-pas-un-pdf'), { filename: 'virus.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 400, 'contenu non PDF deguise');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)))
    .attach('quitus', Buffer.from('x'), { filename: 'a.exe', contentType: 'application/x-msdownload' });
  assert.equal(r.status, 400, 'format refuse');
  r = await request(app).post('/api/demandes').send({});
  assert.equal(r.status, 401);
});

test('quitus et recus : un seul PDF, 2 quitus suivis chacun de son recu', async () => {
  let r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'Quitus1' })
    .attach('quitus', PDF3, { filename: 'incomplet.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 400, 'PDF de 3 pages refuse'); assert.match(r.body.erreur, /visite médicale/);
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'Quitus2' })
    .attach('quitus', PNG, { filename: 'quitus.png', contentType: 'image/png' });
  assert.equal(r.status, 400, 'une image seule n est pas le PDF unique');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'Quitus3' })
    .attach('quitus_medical', PDF1, { filename: 'qm.pdf', contentType: 'application/pdf' })
    .attach('recu_medical', PNG, { filename: 'rm.png', contentType: 'image/png' })
    .attach('quitus_inscription', PDF1, { filename: 'qi.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 400, 'recu d inscription manquant'); assert.match(r.body.erreur, /Reçu de paiement de l’inscription/);
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'Quitus4' })
    .attach('quitus_medical', PDF1, { filename: 'qm.pdf', contentType: 'application/pdf' })
    .attach('recu_medical', PNG, { filename: 'rm.png', contentType: 'image/png' })
    .attach('quitus_inscription', PDF1, { filename: 'qi.pdf', contentType: 'application/pdf' })
    .attach('recu_inscription', PNG, { filename: 'ri.png', contentType: 'image/png' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const p = r.body.pieces.find((x) => x.type === 'quitus');
  assert.equal(p.mime, 'application/pdf'); assert.equal(p.nom, 'quitus-et-recus.pdf'); assert.equal(p.libelle, 'Quitus et reçus de paiement');
  const f = await request(app).get(`/api/demandes/${r.body.idDemande}/pieces/${p.id}`).set(auth(S.etu)).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  const { PDFDocument } = require('pdf-lib');
  assert.equal((await PDFDocument.load(f.body)).getPageCount(), 4, '4 pieces dans le meme PDF');
  assert.equal((await request(app).delete(`/api/demandes/${r.body.idDemande}`).set(auth(S.etu))).status, 204);
});

test('apercu de la lettre : modele officiel, accords et destinataire', async () => {
  const r = await request(app).post('/api/demandes/apercu-lettre').set(auth(S.etu)).send({ entreprise: 'Camtel', destCivilite: 'F', destTitre: 'DG' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const c = r.body.contenu;
  assert.equal(c.modele, 'N34'); assert.equal(c.bandeau, null); assert.equal(c.niveau, '4');
  assert.equal(c.filiere, 'GENIE INFORMATIQUE ET TELECOMMUNICATIONS');
  assert.equal(c.destinataire.fr, 'Madame la Directrice Générale'); assert.equal(c.destinataire.en, 'The General Manager');
  const fr = c.fr.map((p) => p.map((x) => x.t).join('')).join(' ');
  assert.match(fr, /l’étudiante ci-dessus nommée, régulièrement inscrite/); assert.match(fr, /qu’elle a reçue/);
  assert.equal(r.body.periodeOfficielle, false, 'niveau 4 : periode pas encore fixee');
});

test('depot, soumission, une demande = une entreprise', async () => {
  let r = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu)), { soumettre: 'true' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.id, /^STG-\d{4}-\d{5}$/); assert.equal(r.body.statut, 'soumise'); assert.equal(r.body.pieces.length, 2);
  S.id = r.body.idDemande; S.ref = r.body.id;
  r = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'CAMTEL' }));
  assert.equal(r.status, 409, 'meme entreprise');
});

test('cloisonnement : un autre etudiant ne voit pas le dossier', async () => {
  await request(app).post('/api/auth/inscription').send({ matricule: '22G00009', nom: 'Foe', prenom: 'Luc', email: 'luc@mail.cm', password: 'Secret123', filiere: 'Génie Civil', niveau: '3A', consentement: true, sexe: 'M' });
  await request(app).post('/api/auth/activation').send({ email: 'luc@mail.cm', code: outbox.at(-1).text.match(/: (\d{6})/)[1] });
  const r0 = await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: '22G00009', password: 'Secret123' });
  S.etu2 = r0.body.token;
  assert.equal((await request(app).get(`/api/demandes/${S.id}`).set(auth(S.etu2))).status, 404);
  assert.equal((await request(app).get('/api/demandes').set(auth(S.etu2))).body.length, 0);
  const piece = (await request(app).get(`/api/demandes/${S.id}`).set(auth(S.etu))).body.pieces[0];
  assert.equal((await request(app).get(`/api/demandes/${S.id}/pieces/${piece.id}`).set(auth(S.etu2))).status, 404);
  assert.equal((await request(app).get(`/api/demandes/${S.id}/pieces/${piece.id}`).set(auth(S.etu))).status, 200);
  assert.equal((await request(app).get('/api/direction/demandes').set(auth(S.etu))).status, 403);
});

test('Direction : renvoi motive -> correction -> resoumission', async () => {
  let r = await request(app).get('/api/direction/demandes').set(auth(S.dn));
  assert.equal(r.status, 200); assert.equal(r.body.length, 1);
  r = await request(app).post(`/api/direction/demandes/${S.id}/renvoyer`).set(auth(S.dn)).send({ motif: 'x' });
  assert.equal(r.status, 400, 'motif precis obligatoire');
  r = await request(app).post(`/api/direction/demandes/${S.id}/renvoyer`).set(auth(S.dn)).send({ motif: 'Le quitus est illisible, merci de le rescanner.', docMotif: 'quitus' });
  assert.equal(r.status, 200); assert.equal(r.body.statut, 'a_corriger');
  r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.status, 409, 'transition interdite');
  r = await request(app).get('/api/notifications').set(auth(S.etu));
  assert.ok(r.body.notifications.some((n) => n.type === 'a_corriger' && n.texte.includes('illisible')));
  r = await request(app).put(`/api/demandes/${S.id}`).set(auth(S.etu))
    .field('entreprise', 'Camtel').field('mission', 'Developpement web').field('duree', '2 mois').field('debut', '2027-01-10').field('fin', '2027-03-10').field('soumettre', 'true')
    .attach('quitus', PDF2, { filename: 'quitus2.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.statut, 'soumise'); assert.equal(r.body.motif, null);
});

test('Directeur ne voit pas un dossier non approuve ; signature impossible', async () => {
  let r = await request(app).get('/api/directeur/demandes').set(auth(S.dir));
  assert.equal(r.body.length, 0);
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dir));
  assert.equal(r.status, 404);
  r = await request(app).get(`/api/demandes/${S.id}`).set(auth(S.dir));
  assert.equal(r.status, 403);
});

test('calendrier des stages : obligatoire avant approbation, modifiable par la Direction', async () => {
  let r = await request(app).post(`/api/direction/demandes/${S.id}/controle`).set(auth(S.dn));
  assert.equal(r.body.statut, 'en_controle');
  r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.status, 409, 'periode du niveau 4 non fixee'); assert.match(r.body.erreur, /Calendrier des stages/);
  r = await request(app).put('/api/parametres/calendrier').set(auth(S.etu)).send({ periodes: {} });
  assert.equal(r.status, 403, 'un etudiant ne modifie pas le calendrier');
  r = await request(app).put('/api/parametres/calendrier').set(auth(S.dn)).send({ periodes: { '4A': { debut: '2027-08-28', fin: '2027-07-05' } } });
  assert.equal(r.status, 400, 'fin avant debut');
  r = await request(app).put('/api/parametres/calendrier').set(auth(S.dn)).send({ periodes: { '3A': { debut: '2027-07-05', fin: '2027-08-27' }, '4A': { debut: '2027-07-05', fin: '2027-08-27' }, '5A': { debut: '2027-02-08', fin: '2027-07-02', mois: 5 } } });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.periodes['4A'].mois, 2);
  r = await request(app).get('/api/constantes');
  assert.equal(r.body.calendrier.periodes['4A'].debut, '2027-07-05');
});

test('Direction approuve ; le Directeur peut renvoyer le dossier avec motif', async () => {
  let r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.body.statut, 'approuvee');
  assert.equal(r.body.debut, '2027-07-05', 'periode officielle reprise dans le dossier');
  r = await request(app).post(`/api/directeur/demandes/${S.id}/renvoyer`).set(auth(S.dir)).send({ motif: 'court' });
  assert.equal(r.status, 400);
  r = await request(app).post(`/api/directeur/demandes/${S.id}/renvoyer`).set(auth(S.dir)).send({ motif: 'Vérifier la période : le stage chevauche les examens.' });
  assert.equal(r.status, 200); assert.equal(r.body.statut, 'en_controle');
  r = await request(app).get(`/api/direction/demandes/${S.id}`).set(auth(S.dn));
  assert.match(r.body.motifDirecteur, /chevauche/);
  r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.body.statut, 'approuvee'); assert.equal(r.body.motifDirecteur, null);
});

test('signature : le Directeur signe EXACTEMENT le PDF final publie', async () => {
  let r = await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dn));
  assert.equal(r.status, 403, 'la Direction ne signe pas');
  r = await request(app).get(`/api/demandes/${S.id}/apercu-lettre`).set(auth(S.dir));
  assert.equal(r.status, 200); assert.equal(r.body.periodeOfficielle, true);
  assert.match(r.body.contenu.fr[2].map((x) => x.t).join(''), /deux \(02\) mois, dans la période allant du 05 juillet au 27 août 2027/);
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dir));
  assert.equal(r.status, 200); assert.match(r.body.digest, /^[0-9a-f]{64}$/); assert.match(r.body.codeVerification, /^[0-9A-F]{5}-[0-9A-F]{5}$/);
  S.digest = r.body.digest; S.code = r.body.codeVerification;
  // preparation idempotente tant qu'elle n'a pas expire
  assert.equal((await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dir))).body.digest, S.digest);
  // le PDF a signer est bien celui dont l'empreinte est presentee
  r = await request(app).get(`/api/directeur/demandes/${S.id}/signature/brouillon`).set(auth(S.dir)).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(r.status, 200); assert.equal(crypto.createHash('sha256').update(r.body).digest('hex'), S.digest);
  S.aSigner = r.body;
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({});
  assert.equal(r.status, 400, 'sans signature');
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({ signature: sign('ab'.repeat(32)) });
  assert.equal(r.status, 400, 'signature d un autre document');
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({ signature: sign(S.digest) });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.statut, 'signee');
  // regle 8 : apres signature le Directeur n'a ni telechargement ni publication
  assert.equal((await request(app).get(`/api/demandes/${S.id}/lettre`).set(auth(S.dir))).status, 403);
  assert.equal((await request(app).post(`/api/direction/demandes/${S.id}/publier`).set(auth(S.dir))).status, 403);
  // la Direction peut ouvrir le PDF signe et signaler une anomalie
  r = await request(app).get(`/api/direction/demandes/${S.id}/lettre`).set(auth(S.dn));
  assert.equal(r.status, 200);
  r = await request(app).post(`/api/direction/demandes/${S.id}/anomalie`).set(auth(S.dn)).send({ motif: 'Test de signalement d anomalie.' });
  assert.equal(r.status, 200);
});

test('avant publication : etudiant et public n\'ont pas acces a la lettre', async () => {
  let r = await request(app).get(`/api/demandes/${S.id}/lettre`).set(auth(S.etu));
  assert.equal(r.status, 403);
  r = await request(app).get(`/api/verification/${S.ref}`);
  assert.equal(r.status, 404);
});

test('Direction verifie puis publie ; etudiant telecharge ; verification publique anonymisee', async () => {
  let r = await request(app).get(`/api/direction/demandes/${S.id}/verification-signature`).set(auth(S.dn));
  assert.equal(r.status, 200); assert.equal(r.body.ok, true, JSON.stringify(r.body.checks));
  assert.equal(r.body.checks.length, 6);
  r = await request(app).post(`/api/direction/demandes/${S.id}/publier`).set(auth(S.dn));
  assert.equal(r.status, 200); assert.equal(r.body.statut, 'publiee');

  r = await request(app).get('/api/notifications').set(auth(S.etu));
  assert.ok(r.body.notifications.some((n) => n.type === 'publiee'));
  r = await request(app).get(`/api/demandes/${S.id}/lettre`).set(auth(S.etu2));
  assert.equal(r.status, 404, 'autre etudiant');
  r = await request(app).get(`/api/demandes/${S.id}/lettre`).set(auth(S.etu)).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(r.status, 200); assert.equal(r.body.subarray(0, 5).toString(), '%PDF-');
  S.pdf = r.body;

  const pub = await request(app).get(`/api/verification/${S.ref}`);
  assert.equal(pub.status, 200); assert.equal(pub.body.authentique, true);
  assert.equal(pub.body.sha256, crypto.createHash('sha256').update(S.pdf).digest('hex'));
  assert.equal(pub.body.sha256, S.digest, 'le fichier publie est celui qui a ete signe');
  assert.ok(S.pdf.equals(S.aSigner), 'aucune modification apres signature');
  assert.equal(pub.body.signatureValide, true);
  // verification independante avec la preuve publique (cle publique + signature)
  const preuve = (await request(app).get(`/api/verification/${S.ref}/preuve`)).body;
  const key = crypto.createPublicKey(preuve.certificat.clePublique);
  assert.ok(crypto.verify('sha256', Buffer.from(crypto.createHash('sha256').update(S.pdf).digest('hex'), 'hex'), key, Buffer.from(preuve.signature.valeurBase64, 'base64')));
  // recherche par le code imprime sur la lettre
  const parCode = await request(app).get(`/api/verification/${S.code}`);
  assert.equal(parCode.status, 200); assert.equal(parCode.body.reference, S.ref);
  const txt = JSON.stringify(pub.body);
  assert.ok(!/Mballa|Aline|22G00001|Camtel|aline@|Directeur ENSPD/i.test(txt), 'aucune donnee personnelle dans la verification publique');

  // controle d'un document tiers
  const ok = await request(app).post('/api/verification').attach('fichier', S.pdf, 'lettre.pdf');
  assert.equal(ok.body.authentique, true);
  const ko = await request(app).post('/api/verification').attach('fichier', Buffer.concat([S.pdf, Buffer.from(' ')]), 'falsifie.pdf');
  assert.equal(ko.body.authentique, false);
});

test('journal d\'audit et notifications par role', async () => {
  let r = await request(app).get('/api/journal').set(auth(S.dir));
  assert.equal(r.status, 200);
  const actions = r.body.map((x) => x.action);
  for (const a of ['Lettre signée', 'Lettre publiée', 'Dossier approuvé', 'Compte Direction créé']) assert.ok(actions.includes(a), a);
  assert.equal((await request(app).get('/api/journal').set(auth(S.etu))).status, 403);
  r = await request(app).get('/api/notifications').set(auth(S.dn));
  assert.ok(r.body.nonLues > 0);
  await request(app).post('/api/notifications/lues').set(auth(S.dn));
  r = await request(app).get('/api/notifications').set(auth(S.dn));
  assert.equal(r.body.nonLues, 0);
  r = await request(app).get('/api/notifications').set(auth(S.dir)); // lecture individuelle : le Directeur garde les siennes
  assert.ok(r.body.nonLues > 0);
});

test('compte Direction desactive : acces coupe immediatement', async () => {
  const list = await request(app).get('/api/directeur/comptes').set(auth(S.dir));
  const id = list.body[0].id;
  let r = await request(app).patch(`/api/directeur/comptes/${id}/statut`).set(auth(S.dir)).send({ statut: 'desactive' });
  assert.equal(r.body.statut, 'desactive');
  assert.equal((await request(app).get('/api/direction/demandes').set(auth(S.dn))).status, 401);
  r = await request(app).post('/api/auth/direction/connexion').send({ email: 'paul@enspd-udo.cm', password: 'Paul12345' });
  assert.equal(r.status, 403);
});

test('mot de passe oublie : reponse neutre + jeton a usage unique', async () => {
  let r = await request(app).post('/api/auth/mot-de-passe-oublie').send({ email: 'inconnu@mail.cm' });
  assert.equal(r.status, 200); assert.equal(r.body.devToken, undefined);
  r = await request(app).post('/api/auth/mot-de-passe-oublie').send({ email: 'aline@mail.cm' });
  const token = r.body.devToken;
  assert.equal((await request(app).post('/api/auth/reinitialiser').send({ token, password: 'Nouveau123' })).status, 200);
  assert.equal((await request(app).post('/api/auth/reinitialiser').send({ token, password: 'Autre12345' })).status, 400);
  assert.equal((await request(app).post('/api/auth/etudiant/connexion').send({ identifiant: '22G00001', password: 'Nouveau123' })).status, 200);
});

test('jeton falsifie / expire refuse, certificat : cle privee jamais acceptee', async () => {
  assert.equal((await request(app).get('/api/demandes').set({ Authorization: 'Bearer abc.def.ghi' })).status, 401);
  const priv = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  const r = await request(app).post('/api/directeur/certificat').set(auth(S.dir)).send({ serie: 'X-1234', autorite: 'AC', validiteDu: '2026-01-01', validiteAu: '2030-01-01', clePublique: priv });
  assert.equal(r.status, 400);
});

test('un brouillon reste invisible pour la Direction', async () => {
  const r = await dossier(request(app).post('/api/demandes').set(auth(S.etu2)), { entreprise: 'Orange Cameroun' });
  assert.equal(r.status, 201); assert.equal(r.body.statut, 'brouillon');
  assert.equal(r.body.duree, 8, 'duree calculee a partir des dates (semaines)');
  const list = await request(app).post('/api/auth/direction/connexion').send({ email: 'paul@enspd-udo.cm', password: 'Paul12345' });
  assert.equal(list.status, 403); // compte desactive dans un test precedent
  assert.equal((await request(app).get(`/api/demandes/${r.body.idDemande}`).set(auth(S.dir))).status, 404);
});

test('profil : passage en annee superieure avec controle de coherence', async () => {
  let r = await request(app).patch('/api/auth/moi').set(auth(S.etu)).send({ niveau: 'TC2' });
  assert.equal(r.status, 400, 'specialite incompatible avec le niveau 2');
  r = await request(app).patch('/api/auth/moi').set(auth(S.etu)).send({ niveau: '5A' });
  assert.equal(r.status, 200); assert.equal(r.body.user.niveau, '5A'); assert.equal(r.body.user.niveauLibelle, 'Niveau 5');
});

test('images de signature : PNG uniquement', async () => {
  let r = await request(app).get('/api/directeur/images').set(auth(S.dir));
  assert.equal(r.status, 200); assert.equal(r.body.signature.specimen, true);
  r = await request(app).post('/api/directeur/images/signature').set(auth(S.dir)).attach('image', Buffer.from('pas une image'), 'sig.png');
  assert.equal(r.status, 400);
  const png = require('fs').readFileSync(require('path').join(__dirname, '..', 'assets', 'signature-specimen.png'));
  r = await request(app).post('/api/directeur/images/signature').set(auth(S.dir)).attach('image', png, 'sig.png');
  assert.equal(r.status, 201);
  assert.equal((await request(app).get('/api/directeur/images').set(auth(S.dir))).body.signature.personnalisee, true);
});

test('preparations concurrentes de la signature : une seule lettre, meme empreinte', async () => {
  // nouveau dossier approuve pour etu2
  const f = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu2)), { entreprise: 'Alucam', soumettre: 'true' }));
  assert.equal(f.status, 201, JSON.stringify(f.body));
  await request(app).patch(`/api/directeur/comptes/${(await request(app).get('/api/directeur/comptes').set(auth(S.dir))).body[0].id}/statut`).set(auth(S.dir)).send({ statut: 'actif' });
  const dn = (await request(app).post('/api/auth/direction/connexion').send({ email: 'paul@enspd-udo.cm', password: 'Paul12345' })).body.token;
  assert.ok(dn);
  await request(app).post(`/api/direction/demandes/${f.body.idDemande}/approuver`).set(auth(dn));
  const [a, b] = await Promise.all([1, 2].map(() => request(app).post(`/api/directeur/demandes/${f.body.idDemande}/signature/preparer`).set(auth(S.dir))));
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(a.body.digest, b.body.digest);
});
