// src/db/index.js
// Camada de acesso ao banco. Um unico lugar que fala com o PostgreSQL.
// O resto do sistema usa db.query(...) e nao precisa saber os detalhes.

const { Pool } = require('pg');
const config = require('../config');

const pool = new Pool({ connectionString: config.databaseUrl });

pool.on('error', (err) => {
  console.error('Erro inesperado no pool do PostgreSQL:', err.message);
});

module.exports = {
  // Executa uma query e retorna o resultado
  query: (text, params) => pool.query(text, params),

  // Pega um cliente para transacoes (varias operacoes que devem funcionar juntas)
  getClient: () => pool.connect(),

  // Fecha o pool (usado ao desligar o servidor)
  close: () => pool.end(),

  pool,
};
