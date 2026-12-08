process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), `enspd-test-${process.pid}`);
process.env.DEMO_KEY_PATH = require('path').join(process.env.UPLOAD_DIR, 'demo-private.pem');

const test = require('node:test');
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
const keyPem = fs.readFileSync(process.env.DEMO_KEY_PATH);
const sign = (digestHex) => crypto.sign(null, Buffer.from(digestHex, 'hex'), crypto.createPrivateKey(keyPem)).toString('base64');

const S = {}; // etat partage entre les tests (le scenario est sequentiel)
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const dossier = (r, over = {}) => {
  const f = { entreprise: 'Camtel', adresse: 'Bonanjo', ville: 'Douala', destinataire: 'Le DRH', mission: 'Developpement web', duree: '2 mois', debut: '2027-01-10', fin: '2027-03-10', ...over };
  Object.entries(f).forEach(([k, v]) => { r = r.field(k, v); });
  return r;
};
const TYPES5 = ['quitus_pension', 'recu_pension', 'quitus_medical', 'recu_medical', 'certificat_scolarite'];
const withPieces = (r, types = TYPES5) => types.reduce((q, t) => q.attach(t, PDF, { filename: `${t}.pdf`, contentType: 'application/pdf' }), r);

test('matricule : format annee + G + 5 chiffres', async () => {
  const base = { nom: 'Test', prenom: 'Format', email: 'fmt@mail.cm', password: 'Secret123', filiere: 'GIT', niveau: '3' };
  for (const m of ['ENSPD-2026-0318', '23G587', '23X00587', '2023G00587', '23G0058']) {
    const r = await request(app).post('/api/auth/inscription').send({ ...base, matricule: m });
    assert.equal(r.status, 400, `${m} doit etre refuse`);
  }
});

test('inscription -> activation -> connexion etudiant', async () => {
  const body = { matricule: '22G00001', nom: 'Mballa', prenom: 'Aline', email: 'aline@mail.cm', password: 'Secret123', filiere: 'Génie informatique et télécommunications', niveau: '4' };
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
  r = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu)), { soumettre: 'true', entreprise: 'Incomplet SA' }), TYPES5.slice(0, 4));
  assert.equal(r.status, 400, 'soumission avec 4 pieces sur 5');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)))
    .attach('quitus_pension', Buffer.from('MZ-pas-un-pdf'), { filename: 'virus.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 400, 'contenu non PDF deguise');
  r = await dossier(request(app).post('/api/demandes').set(auth(S.etu)))
    .attach('quitus_pension', Buffer.from('x'), { filename: 'a.exe', contentType: 'application/x-msdownload' });
  assert.equal(r.status, 400, 'format refuse');
  r = await request(app).post('/api/demandes').send({});
  assert.equal(r.status, 401);
});

test('depot, soumission, une demande = une entreprise', async () => {
  let r = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu)), { soumettre: 'true' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.match(r.body.id, /^STG-\d{4}-\d{5}$/); assert.equal(r.body.statut, 'soumise'); assert.equal(r.body.pieces.length, 5);
  S.id = r.body.idDemande; S.ref = r.body.id;
  r = await withPieces(dossier(request(app).post('/api/demandes').set(auth(S.etu)), { entreprise: 'CAMTEL' }));
  assert.equal(r.status, 409, 'meme entreprise');
});

test('cloisonnement : un autre etudiant ne voit pas le dossier', async () => {
  await request(app).post('/api/auth/inscription').send({ matricule: '22G00009', nom: 'Foe', prenom: 'Luc', email: 'luc@mail.cm', password: 'Secret123', filiere: 'GEE', niveau: '3' });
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
  r = await request(app).post(`/api/direction/demandes/${S.id}/renvoyer`).set(auth(S.dn)).send({ motif: 'Le quitus est illisible, merci de le rescanner.', docMotif: 'quitus_pension' });
  assert.equal(r.status, 200); assert.equal(r.body.statut, 'a_corriger');
  r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.status, 409, 'transition interdite');
  r = await request(app).get('/api/notifications').set(auth(S.etu));
  assert.ok(r.body.notifications.some((n) => n.type === 'a_corriger' && n.texte.includes('illisible')));
  r = await request(app).put(`/api/demandes/${S.id}`).set(auth(S.etu))
    .field('entreprise', 'Camtel').field('mission', 'Developpement web').field('duree', '2 mois').field('debut', '2027-01-10').field('fin', '2027-03-10').field('soumettre', 'true')
    .attach('quitus_pension', PDF, { filename: 'quitus2.pdf', contentType: 'application/pdf' });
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

test('Direction approuve ; Directeur signe hors serveur ; signature invalide rejetee', async () => {
  let r = await request(app).post(`/api/direction/demandes/${S.id}/controle`).set(auth(S.dn));
  assert.equal(r.body.statut, 'en_controle');
  r = await request(app).post(`/api/direction/demandes/${S.id}/approuver`).set(auth(S.dn));
  assert.equal(r.body.statut, 'approuvee');
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dn));
  assert.equal(r.status, 403, 'la Direction ne signe pas');
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature/preparer`).set(auth(S.dir));
  assert.equal(r.status, 200); assert.match(r.body.digest, /^[0-9a-f]{64}$/); S.digest = r.body.digest;
  // sans signature : refus (mode demo serveur desactive, la cle privee n'est pas sur le serveur)
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({});
  assert.equal(r.status, 400);
  // signature d'un autre message
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({ signature: sign('ab'.repeat(32)) });
  assert.equal(r.status, 400);
  r = await request(app).get(`/api/directeur/demandes/${S.id}/signature/brouillon`).set(auth(S.dir));
  assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'application/pdf');
  // visuel : signature personnelle + cachet (PNG), refus d'un faux fichier
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  r = await request(app).post('/api/directeur/visuel').set(auth(S.dn)).attach('signature', PNG, { filename: 's.png' });
  assert.equal(r.status, 403, 'la Direction ne gere pas le visuel');
  r = await request(app).post('/api/directeur/visuel').set(auth(S.dir)).attach('signature', Buffer.from('pas une image'), { filename: 'x.png' });
  assert.equal(r.status, 400);
  r = await request(app).post('/api/directeur/visuel').set(auth(S.dir)).attach('signature', PNG, { filename: 's.png' }).attach('cachet', PNG, { filename: 'c.png' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await request(app).get('/api/directeur/visuel').set(auth(S.dir));
  assert.deepEqual(r.body, { signature: true, cachet: true });
  r = await request(app).get('/api/directeur/visuel/signature').set(auth(S.dir));
  assert.equal(r.status, 200); assert.match(r.headers['content-type'], /image\/png/);
  r = await request(app).post(`/api/directeur/demandes/${S.id}/signature`).set(auth(S.dir)).send({ signature: sign(S.digest) });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.statut, 'signee');
  // regle 8 : apres signature le Directeur n'a ni telechargement ni publication
  r = await request(app).get(`/api/demandes/${S.id}/lettre`).set(auth(S.dir));
  assert.equal(r.status, 403);
  r = await request(app).post(`/api/direction/demandes/${S.id}/publier`).set(auth(S.dir));
  assert.equal(r.status, 403);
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
  const txt = JSON.stringify(pub.body);
  assert.ok(!/Mballa|Aline|22G00001|Camtel|aline@/i.test(txt), 'aucune donnee personnelle dans la verification publique');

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

test('niveaux 1 a 5 acceptes, ancien format 3A refuse', async () => {
  const base = { nom: 'Niv', prenom: 'Test', password: 'Secret123', filiere: 'GIT' };
  for (const n of ['3A', '0', '6', 'A']) {
    const r = await request(app).post('/api/auth/inscription').send({ ...base, matricule: '23G00700', email: 'niv@mail.cm', niveau: n });
    assert.equal(r.status, 400, `niveau ${n} doit etre refuse`);
  }
  const r = await request(app).post('/api/auth/inscription').send({ ...base, matricule: '23G00701', email: 'niv5@mail.cm', niveau: '5' });
  assert.equal(r.status, 201);
});

test('textes de la lettre : modele officiel', () => {
  const { textesLettre } = require('../src/utils/lettre-texte');
  const t = textesLettre({ destinataire: 'Monsieur le Directeur Général', debut: '2026-07-06', fin: '2026-08-28' });
  assert.equal(t.fr.length, 7); assert.equal(t.en.length, 7);
  assert.match(t.fr.join(' '), /du 06 juillet au 28 août 2026/);
  assert.match(t.en.join(' '), /two \(02\) months/);
});
