// src/services/photoService.js
// Regras de fotos: salvar referencia no banco, listar e apagar (banco + disco).

const fs = require('fs');
const path = require('path');
const db = require('../db');
const config = require('../config');
const { uid, notFound } = require('../utils');

function removeFileFromDisk(arquivo) {
  const fp = path.join(config.paths.uploads, arquivo);
  if (fs.existsSync(fp)) {
    try { fs.unlinkSync(fp); } catch (e) { /* ignora */ }
  }
}

async function countForEntry(entryId) {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM photos WHERE entry_id = $1', [entryId]);
  return rows[0].n;
}

async function listForEntry(entryId) {
  const { rows } = await db.query(
    'SELECT id, arquivo FROM photos WHERE entry_id = $1 ORDER BY criado_em', [entryId]
  );
  return rows.map((r) => ({ id: r.id, url: '/uploads/' + r.arquivo }));
}

async function addToEntry(entryId, files) {
  const { rows } = await db.query('SELECT id FROM entries WHERE id = $1', [entryId]);
  if (rows.length === 0) throw notFound('Lancamento nao encontrado.');
  for (const f of files) {
    await db.query('INSERT INTO photos (id, entry_id, arquivo) VALUES ($1,$2,$3)',
      [uid(), entryId, f.filename]);
  }
  return files.length;
}

async function removePhoto(photoId) {
  const { rows } = await db.query('SELECT arquivo FROM photos WHERE id = $1', [photoId]);
  if (rows[0]) {
    removeFileFromDisk(rows[0].arquivo);
    await db.query('DELETE FROM photos WHERE id = $1', [photoId]);
  }
}

async function removeAllForEntry(entryId) {
  const { rows } = await db.query('SELECT arquivo FROM photos WHERE entry_id = $1', [entryId]);
  for (const r of rows) removeFileFromDisk(r.arquivo);
  // As linhas em photos somem por cascata quando o entry e apagado.
}

async function removeAllForVehicle(vehicleId) {
  const { rows } = await db.query(
    `SELECT p.arquivo FROM photos p JOIN entries e ON e.id = p.entry_id WHERE e.vehicle_id = $1`,
    [vehicleId]
  );
  for (const r of rows) removeFileFromDisk(r.arquivo);
}

module.exports = {
  countForEntry, listForEntry, addToEntry, removePhoto, removeAllForEntry, removeAllForVehicle,
};
