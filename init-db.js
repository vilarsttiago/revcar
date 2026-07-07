// init-db.js
// Cria o banco de dados SQLite e as tabelas necessarias.
// Rode uma unica vez com: npm run init-db

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'oficina.db');
const db = new Database(dbPath);

db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  nome       TEXT NOT NULL,
  usuario    TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash TEXT NOT NULL,
  criado_em  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  criado_em  TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vehicles (
  id        TEXT PRIMARY KEY,
  placa     TEXT NOT NULL,
  cidade    TEXT NOT NULL,
  apelido   TEXT,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL,
  data       TEXT NOT NULL,
  servico    TEXT NOT NULL,
  itens      TEXT,
  valor      REAL NOT NULL DEFAULT 0,
  criado_em  TEXT NOT NULL,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS photos (
  id         TEXT PRIMARY KEY,
  entry_id   TEXT NOT NULL,
  arquivo    TEXT NOT NULL,
  criado_em  TEXT NOT NULL,
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_entries_vehicle ON entries(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_photos_entry ON photos(entry_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`);

console.log('Banco de dados criado com sucesso em: ' + dbPath);
console.log('Tabelas: users, sessions, vehicles, entries, photos');
db.close();
