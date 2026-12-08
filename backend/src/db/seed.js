// Cree le premier compte Directeur + un certificat de DEMO (cle privee ECDSA P-256 ecrite dans demo-keys/, hors du code serveur).
// La cle de demo est au format PKCS#8 : elle peut etre chargee telle quelle dans le navigateur pour signer.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { db } = require('./index');

function seed({ withDemoKey = true } = {}) {
  const email = (process.env.SEED_DIRECTEUR_EMAIL || 'directeur@enspd-udo.cm').toLowerCase();
  const pwd = process.env.SEED_DIRECTEUR_PASSWORD || 'Directeur@2026';
  const nom = process.env.SEED_DIRECTEUR_NOM || 'Directeur ENSPD';
  const prenom = process.env.SEED_DIRECTEUR_PRENOM || '';
  let d = db.prepare('SELECT * FROM personnel WHERE email=?').get(email);
  if (!d) {
    // doit_changer_mdp=1 : le mot de passe initial (connu car publie dans la documentation) doit etre remplace
    db.prepare(`INSERT INTO personnel (nom, prenom, email, mot_de_passe, fonction, statut, doit_changer_mdp) VALUES (?,?,?,?,'Directeur','actif',?)`)
      .run(nom, prenom, email, bcrypt.hashSync(pwd, config.bcryptRounds), config.env === 'test' ? 0 : 1);
    d = db.prepare('SELECT * FROM personnel WHERE email=?').get(email);
    console.log(`Directeur créé : ${email} / ${pwd}  (changement de mot de passe exigé à la première connexion)`);
  } else console.log('Directeur déjà présent.');

  if (withDemoKey && !config.isProd && !db.prepare('SELECT 1 FROM certificat WHERE id_personnel=? AND actif=1').get(d.id_personnel)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    fs.mkdirSync(path.dirname(config.demoKeyPath), { recursive: true });
    fs.writeFileSync(config.demoKeyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    const now = new Date(); const fin = new Date(now); fin.setFullYear(fin.getFullYear() + 1);
    const serie = `ENSPD-DEMO-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${crypto.randomInt(1000, 9999)}`;
    db.prepare('INSERT INTO certificat (id_personnel, serie, autorite, valide_du, valide_au, cle_publique) VALUES (?,?,?,?,?,?)')
      .run(d.id_personnel, serie, 'Autorité interne ENSPD (démonstration)', new Date(now.getTime() - 86400000).toISOString(), fin.toISOString(),
        publicKey.export({ type: 'spki', format: 'pem' }));
    console.log(`Certificat de DÉMO enregistré (${serie}). Clé privée à charger pour signer : ${config.demoKeyPath}`);
  }
}
module.exports = { seed };
if (require.main === module) seed();
