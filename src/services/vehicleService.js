// src/services/vehicleService.js
// Regras de veiculos, incluindo a frase de seguranca para exclusao.

const db = require('../db');
const config = require('../config');
const photoService = require('./photoService');
const { uid, badRequest, notFound } = require('../utils');

async function totalGasto(vehicleId) {
  const { rows } = await db.query(
    'SELECT COALESCE(SUM(valor),0)::float AS t FROM entries WHERE vehicle_id = $1', [vehicleId]
  );
  return rows[0].t;
}

// Ultima quilometragem registrada do veiculo (a maior km ja lancada), ou null.
async function ultimoHodometro(vehicleId) {
  const { rows } = await db.query(
    'SELECT MAX(hodometro) AS km FROM entries WHERE vehicle_id = $1 AND hodometro IS NOT NULL',
    [vehicleId]
  );
  return (rows[0] && rows[0].km !== null && rows[0].km !== undefined) ? Number(rows[0].km) : null;
}

async function list() {
  const { rows } = await db.query('SELECT * FROM vehicles ORDER BY criado_em');
  const out = [];
  for (const v of rows) {
    out.push({
      id: v.id, placa: v.placa, cidade: v.cidade, apelido: v.apelido || '',
      total: await totalGasto(v.id),
      hodometro: await ultimoHodometro(v.id),
    });
  }
  return out;
}

async function create({ placa, cidade, apelido }) {
  if (!placa || !cidade) throw badRequest('Placa e cidade sao obrigatorias.');
  const id = uid();
  await db.query(
    'INSERT INTO vehicles (id, placa, cidade, apelido) VALUES ($1,$2,$3,$4)',
    [id, placa.trim().toUpperCase(), cidade.trim(), (apelido || '').trim()]
  );
  return { id };
}

async function update(id, { placa, cidade, apelido }) {
  if (!placa || !cidade) throw badRequest('Placa e cidade sao obrigatorias.');
  const { rows } = await db.query('SELECT id FROM vehicles WHERE id = $1', [id]);
  if (rows.length === 0) throw notFound('Veiculo nao encontrado.');
  await db.query(
    'UPDATE vehicles SET placa = $1, cidade = $2, apelido = $3 WHERE id = $4',
    [placa.trim().toUpperCase(), cidade.trim(), (apelido || '').trim(), id]
  );
}

// Exclusao exige a frase de seguranca (config.security.deleteVehiclePhrase)
async function remove(id, confirmacao) {
  const frase = config.security.deleteVehiclePhrase;
  if ((confirmacao || '').trim().toUpperCase() !== frase) {
    throw badRequest('Digite a palavra ' + frase + ' para confirmar a exclusao do veiculo.');
  }
  await photoService.removeAllForVehicle(id); // apaga arquivos do disco
  await db.query('DELETE FROM vehicles WHERE id = $1', [id]); // cascata remove entries e photos
}

async function placaOf(id) {
  const { rows } = await db.query('SELECT placa FROM vehicles WHERE id = $1', [id]);
  return rows[0] ? rows[0].placa : '';
}

module.exports = { totalGasto, list, create, update, remove, placaOf };
