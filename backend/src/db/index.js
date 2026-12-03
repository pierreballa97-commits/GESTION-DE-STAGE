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
  if (wanted !== 'node-sqlite') {
    try { return { name: 'better-sqlite3', Database: require('better-sqlite3') }; }
    catch (e) { if (wanted === 'better-sqlite3') throw e; }
  }
  let sqlite;
  try { sqlite = require('node:sqlite'); }
  catch {
    throw new Error('Aucun moteur SQLite disponible : installez Node.js 22 LTS ou superieur (module integre node:sqlite), ou installez better-sqlite3.');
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

function open(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const { name, Database } = loadDriver();
  const raw = new Database(file);
  const db = name === 'node-sqlite' ? wrapNodeSqlite(raw) : raw;
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  return db;
}

module.exports = { db: open(), open };
