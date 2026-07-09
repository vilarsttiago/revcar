// src/services/entryService.js
// Regras de lancamentos (manutencoes).

const db = require('../db');
const photoService = require('./photoService');
const { uid, badRequest, notFound } = require('../utils');

function formatDate(d) {
  // Postgres DATE volta como objeto Date; devolvemos YYYY-MM-DD
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

async function withMeta(e) {
  return {
    id: e.id,
    vehicleId: e.vehicle_id,
    data: formatDate(e.data),
    servico: e.servico,
    itens: e.itens || '',
    valor: Number(e.valor),
    fotoCount: await photoService.countForEntry(e.id),
  };
}

async function list() {
  const { rows } = await db.query('SELECT * FROM entries ORDER BY data DESC, criado_em DESC');
  const out = [];
  for (const e of rows) out.push(await withMeta(e));
  return out;
}

async function create({ vehicleId, data, servico, itens, valor }) {
  if (!vehicleId || !data || !servico) throw badRequest('Preencha veiculo, data e servico.');
  const { rows } = await db.query('SELECT id FROM vehicles WHERE id = $1', [vehicleId]);
  if (rows.length === 0) throw badRequest('Veiculo invalido.');
  const id = uid();
  await db.query(
    'INSERT INTO entries (id, vehicle_id, data, servico, itens, valor) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, vehicleId, data, servico.trim(), (itens || '').trim(), parseFloat(valor) || 0]
  );
  return { id };
}

async function update(id, { vehicleId, data, servico, itens, valor }) {
  const { rows } = await db.query('SELECT id FROM entries WHERE id = $1', [id]);
  if (rows.length === 0) throw notFound('Lancamento nao encontrado.');
  await db.query(
    'UPDATE entries SET vehicle_id = $1, data = $2, servico = $3, itens = $4, valor = $5 WHERE id = $6',
    [vehicleId, data, servico.trim(), (itens || '').trim(), parseFloat(valor) || 0, id]
  );
}

async function remove(id) {
  await photoService.removeAllForEntry(id); // apaga arquivos do disco
  await db.query('DELETE FROM entries WHERE id = $1', [id]); // cascata remove photos
}

module.exports = { list, create, update, remove };
