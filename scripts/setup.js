#!/usr/bin/env node
// Installation en une commande : dependances, fichier .env (avec secret JWT aleatoire), compte Directeur + certificat de demo.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const run = (cmd, cwd = root) => { console.log(`\n> ${cmd}`); execSync(cmd, { cwd, stdio: 'inherit', shell: true }); };

run('npm install');
run('npm install', path.join(root, 'backend'));
run('npm install', path.join(root, 'frontend'));

const env = path.join(root, 'backend', '.env');
if (!fs.existsSync(env)) {
  const example = fs.readFileSync(path.join(root, 'backend', '.env.example'), 'utf8');
  fs.writeFileSync(env, example.replace('JWT_SECRET=change-me-in-production', `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`));
  console.log('\nbackend/.env cree (secret JWT genere).');
}
run('npm run seed', path.join(root, 'backend'));

console.log(`
Installation terminee.

  npm run dev     -> API http://localhost:4000 + interface http://localhost:5173 (developpement)
  npm run build && npm start   -> tout sur http://localhost:4000 (mode "production")
  npm test        -> tests d'integration du backend

Compte Directeur : directeur@enspd-udo.cm / Directeur@2026   (a changer)
`);
