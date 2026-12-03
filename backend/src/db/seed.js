// Cree le premier compte Directeur + une cle de DEMO (cle privee ecrite dans demo-keys/, hors du code serveur)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { db } = require('./index');

function seed({ withDemoKey = true } = {}) {
  const email = (process.env.SEED_DIRECTEUR_EMAIL || 'directeur@enspd-udo.cm').toLowerCase();
  const pwd = process.env.SEED_DIRECTEUR_PASSWORD || 'Directeur@2026';
  let d = db.prepare('SELECT * FROM personnel WHERE email=?').get(email);
  if (!d) {
    db.prepare(`INSERT INTO personnel (nom, prenom, email, mot_de_passe, fonction, statut) VALUES ('Directeur ENSPD','',?,?,'Directeur','actif')`)
      .run(email, bcrypt.hashSync(pwd, config.bcryptRounds));
    d = db.prepare('SELECT * FROM personnel WHERE email=?').get(email);
    console.log(`Directeur créé : ${email} / ${pwd}  (CHANGEZ CE MOT DE PASSE)`);
  } else console.log('Directeur déjà present.');

  if (withDemoKey && !config.isProd && !db.prepare('SELECT 1 FROM certificat WHERE id_personnel=?').get(d.id_personnel)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.mkdirSync(path.dirname(config.demoKeyPath), { recursive: true });
    fs.writeFileSync(config.demoKeyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    db.prepare('INSERT INTO certificat (id_personnel, serie, autorite, valide_du, valide_au, cle_publique) VALUES (?,?,?,?,?,?)')
      .run(d.id_personnel, 'AC-2026-ENSPD-00931', 'AC de confiance (DEMO - a confirmer)', '2026-10-01T00:00:00.000Z', '2027-09-30T23:59:59.000Z',
        publicKey.export({ type: 'spki', format: 'pem' }));
    console.log(`Certificat de DEMO enregistré. Clé privée de demo : ${config.demoKeyPath}`);
  }
}
module.exports = { seed };
if (require.main === module) seed();
