const fs = require('fs');
const path = require('path');
const config = require('../config');

/**
 * Deux moteurs SQLite interchangeables :
 *  1. better-sqlite3 (binaire precompile) si disponible ;
 *  2. sinon le module integre a Node (node:sqlite, Node >= 22.13), sans aucune compilation.
 * Forcer un moteur : DB_DRIVER=better-sqlite3 | node-sqlite
 */
function loadDriver() {
  const wanted = process.env.DB_DRIVER;
  let erreurBinaire = null;
  if (wanted !== 'node-sqlite') {
    try {
      const Database = require('better-sqlite3');
      // Le binaire n'est charge qu'a la premiere ouverture : on l'essaie tout de suite pour detecter
      // un binaire compile pour une autre version de Node (NODE_MODULE_VERSION different).
      new Database(':memory:').close();
      return { name: 'better-sqlite3', Database };
    } catch (e) {
      if (wanted === 'better-sqlite3') throw e;
      erreurBinaire = e;
    }
  }
  let sqlite;
  try { sqlite = require('node:sqlite'); }
  catch {
    const detail = erreurBinaire && /NODE_MODULE_VERSION/.test(erreurBinaire.message)
      ? `\n  better-sqlite3 a ete installe avec une autre version de Node.js que celle utilisee (${process.version}).`
      : '';
    throw new Error(`Aucun moteur SQLite utilisable avec Node.js ${process.version}.${detail}
  Solution : installez Node.js 24 LTS (ou 22 LTS) depuis https://nodejs.org, fermez et rouvrez le terminal,
  puis relancez « npm run setup ». Les versions impaires (21, 23, 25) ne sont pas prises en charge.`);
  }
  return { name: 'node-sqlite', Database: sqlite.DatabaseSync };
}

// Petit adaptateur pour que node:sqlite ressemble a better-sqlite3 (pragma, transaction)
function wrapNodeSqlite(raw) {
  return {
    prepare: (sql) => raw.prepare(sql),
    exec: (sql) => raw.exec(sql),
    pragma: (p) => raw.exec(`PRAGMA ${p}`),
    transaction: (fn) => (...args) => {
      raw.exec('BEGIN');
      try { const r = fn(...args); raw.exec('COMMIT'); return r; }
      catch (e) { try { raw.exec('ROLLBACK'); } catch { /* deja annule */ } throw e; }
    },
  };
}

/**
 * Migrations douces : ajoute les colonnes introduites apres la premiere version
 * sans perdre les donnees d'une base existante.
 */
const COLONNES = {
  etudiant: { consentement_le: 'TEXT', sexe: 'TEXT', regime: 'TEXT', archive: 'INTEGER NOT NULL DEFAULT 0', date_archivage: 'TEXT' },
  personnel: { doit_changer_mdp: 'INTEGER NOT NULL DEFAULT 0', signature_image: 'TEXT', archive: 'INTEGER NOT NULL DEFAULT 0', date_archivage: 'TEXT' },
  entreprise: { service: 'TEXT' },
  lettre_signee: { prepare_le: 'TEXT', date_document: 'TEXT' },
  demande: { motif_directeur: 'TEXT', dest_civilite: 'TEXT', dest_titre: 'TEXT' },
};
function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS parametre (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL, modifie_le TEXT, modifie_par TEXT)`);
  for (const [table, cols] of Object.entries(COLONNES)) {
    const existantes = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    for (const [col, type] of Object.entries(cols)) {
      if (!existantes.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  }
}

function open(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const { name, Database } = loadDriver();
  const raw = new Database(file);
  const db = name === 'node-sqlite' ? wrapNodeSqlite(raw) : raw;
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  migrate(db);
  return db;
}

module.exports = { db: open(), open };
