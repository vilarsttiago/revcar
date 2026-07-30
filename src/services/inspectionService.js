// src/services/inspectionService.js
// Regras de vistorias de veiculo: dados, fotos por posicao fixa.

const fs = require('fs');
const path = require('path');
const db = require('../db');
const config = require('../config');
const { uid, badRequest, notFound } = require('../utils');

function posicaoValida(chave) {
  return config.inspectionPositions.some((p) => p.chave === chave);
}

function labelPosicao(chave) {
  const p = config.inspectionPositions.find((x) => x.chave === chave);
  return p ? p.label : chave;
}

function formatDate(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

async function fotosDe(inspectionId) {
  const { rows } = await db.query(
    'SELECT id, posicao, arquivo FROM inspection_photos WHERE inspection_id = $1 ORDER BY criado_em',
    [inspectionId]
  );
  return rows.map((r) => ({
    id: r.id, posicao: r.posicao, label: labelPosicao(r.posicao), url: '/uploads/' + r.arquivo,
  }));
}

async function withMeta(insp) {
  return {
    id: insp.id,
    vehicleId: insp.vehicle_id,
    data: formatDate(insp.data),
    observacoes: insp.observacoes || '',
    criadoPor: insp.criado_por || '',
    fotos: await fotosDe(insp.id),
  };
}

// Lista vistorias (opcionalmente de um veiculo)
async function list(vehicleId) {
  let sql = 'SELECT * FROM inspections';
  const params = [];
  if (vehicleId) { sql += ' WHERE vehicle_id = $1'; params.push(vehicleId); }
  sql += ' ORDER BY data DESC, criado_em DESC';
  const { rows } = await db.query(sql, params);
  const out = [];
  for (const r of rows) out.push(await withMeta(r));
  return out;
}

async function getById(id) {
  const { rows } = await db.query('SELECT * FROM inspections WHERE id = $1', [id]);
  if (rows.length === 0) throw notFound('Vistoria nao encontrada.');
  return withMeta(rows[0]);
}

function hojeISO() {
  // Data de hoje no fuso do Brasil (America/Sao_Paulo = UTC-3, sem horario de verao),
  // robusto mesmo que o servidor esteja configurado em UTC.
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch (e) {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
}

async function create({ vehicleId, data, observacoes }, user) {
  if (!vehicleId) throw badRequest('Selecione o veiculo.');
  const { rows } = await db.query('SELECT id FROM vehicles WHERE id = $1', [vehicleId]);
  if (rows.length === 0) throw badRequest('Veiculo invalido.');
  // A data pega o dia de hoje. So o super pode registrar em outra data.
  const ehSuper = user && user.papel === 'super';
  const dataFinal = (ehSuper && data) ? data : hojeISO();
  const id = uid();
  await db.query(
    'INSERT INTO inspections (id, vehicle_id, data, observacoes, criado_por) VALUES ($1,$2,$3,$4,$5)',
    [id, vehicleId, dataFinal, (observacoes || '').trim(), (user && user.nome) || null]
  );
  return { id };
}

async function update(id, { vehicleId, data, observacoes }, user) {
  const { rows } = await db.query('SELECT * FROM inspections WHERE id = $1', [id]);
  if (rows.length === 0) throw notFound('Vistoria nao encontrada.');
  const atual = rows[0];
  // So o super pode alterar a data; o normal mantem a data que ja estava.
  const ehSuper = user && user.papel === 'super';
  const dataFinal = ehSuper ? (data || formatDate(atual.data)) : formatDate(atual.data);
  await db.query(
    'UPDATE inspections SET vehicle_id = $1, data = $2, observacoes = $3 WHERE id = $4',
    [vehicleId, dataFinal, (observacoes || '').trim(), id]
  );
}

// Adiciona (ou substitui) a foto de uma posicao. Uma foto por posicao.
async function addPhoto(inspectionId, posicao, filename) {
  if (!posicaoValida(posicao)) throw badRequest('Posicao de foto invalida.');
  const { rows } = await db.query('SELECT id FROM inspections WHERE id = $1', [inspectionId]);
  if (rows.length === 0) throw notFound('Vistoria nao encontrada.');
  // remove foto anterior daquela posicao (arquivo + registro)
  const antigas = await db.query(
    'SELECT arquivo FROM inspection_photos WHERE inspection_id = $1 AND posicao = $2',
    [inspectionId, posicao]
  );
  for (const a of antigas.rows) removeFile(a.arquivo);
  await db.query('DELETE FROM inspection_photos WHERE inspection_id = $1 AND posicao = $2', [inspectionId, posicao]);
  await db.query(
    'INSERT INTO inspection_photos (id, inspection_id, posicao, arquivo) VALUES ($1,$2,$3,$4)',
    [uid(), inspectionId, posicao, filename]
  );
}

async function removePhoto(photoId) {
  const { rows } = await db.query('SELECT arquivo FROM inspection_photos WHERE id = $1', [photoId]);
  if (rows[0]) {
    removeFile(rows[0].arquivo);
    await db.query('DELETE FROM inspection_photos WHERE id = $1', [photoId]);
  }
}

async function remove(id) {
  // apaga arquivos do disco antes (cascata remove os registros)
  const { rows } = await db.query('SELECT arquivo FROM inspection_photos WHERE inspection_id = $1', [id]);
  for (const r of rows) removeFile(r.arquivo);
  await db.query('DELETE FROM inspections WHERE id = $1', [id]);
}

function removeFile(arquivo) {
  const fp = path.join(config.paths.uploads, arquivo);
  if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) { /* ignora */ } }
}

module.exports = { list, getById, create, update, addPhoto, removePhoto, remove, posicaoValida };
