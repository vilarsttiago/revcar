// src/db/init.js
// Cria as tabelas no PostgreSQL. Rode uma vez com: npm run init-db

const db = require('./index');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  nome       TEXT NOT NULL,
  usuario    TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  papel      TEXT NOT NULL DEFAULT 'normal',
  notif_last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token     TEXT PRIMARY KEY,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id        TEXT PRIMARY KEY,
  placa     TEXT NOT NULL,
  cidade    TEXT NOT NULL,
  apelido   TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  data       DATE NOT NULL,
  servico    TEXT NOT NULL,
  itens      TEXT,
  valor      NUMERIC(12,2) NOT NULL DEFAULT 0,
  hodometro  INTEGER,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS photos (
  id        TEXT PRIMARY KEY,
  entry_id  TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  arquivo   TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS entry_items (
  id        TEXT PRIMARY KEY,
  entry_id  TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  nome      TEXT NOT NULL,
  valor     NUMERIC(12,2) NOT NULL DEFAULT 0,
  ordem     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notifications (
  id        TEXT PRIMARY KEY,
  tipo      TEXT NOT NULL,
  mensagem  TEXT NOT NULL,
  ator_id   TEXT,
  ator_nome TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspections (
  id         TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  data       DATE NOT NULL,
  observacoes TEXT,
  criado_por TEXT,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inspection_photos (
  id            TEXT PRIMARY KEY,
  inspection_id TEXT NOT NULL REFERENCES inspections(id) ON DELETE CASCADE,
  posicao       TEXT NOT NULL,
  arquivo       TEXT NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_entries_vehicle ON entries(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_photos_entry ON photos(entry_id);
CREATE INDEX IF NOT EXISTS idx_entry_items_entry ON entry_items(entry_id);
CREATE INDEX IF NOT EXISTS idx_notifications_criado ON notifications(criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_vehicle ON inspections(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_inspection_photos_insp ON inspection_photos(inspection_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_users_usuario ON users(LOWER(usuario));
`;

async function main() {
  try {
    await db.query(SCHEMA);
    console.log('Banco de dados inicializado com sucesso.');
    console.log('Tabelas: users, sessions, vehicles, entries, photos');
  } catch (e) {
    console.error('Erro ao inicializar o banco:', e.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

main();
