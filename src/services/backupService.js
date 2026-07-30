// src/services/backupService.js
// Exporta e importa backups (.zip com dados em JSON + pasta de fotos).

const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const AdmZip = require('adm-zip');
const db = require('../db');
const config = require('../config');
const { badRequest } = require('../utils');

const BACKUP_VERSION = 2;

// ---------- Exportar ----------
// Coleta todos os dados do banco em um objeto JSON.
async function collectData() {
  const users = (await db.query(
    'SELECT id, nome, usuario, senha_hash, papel, criado_em FROM users ORDER BY criado_em')).rows;
  const vehicles = (await db.query('SELECT * FROM vehicles ORDER BY criado_em')).rows;
  const entries = (await db.query('SELECT * FROM entries ORDER BY criado_em')).rows;
  const entryItems = (await db.query('SELECT * FROM entry_items ORDER BY entry_id, ordem')).rows;
  const photos = (await db.query('SELECT * FROM photos ORDER BY criado_em')).rows;
  const inspections = (await db.query('SELECT * FROM inspections ORDER BY criado_em')).rows;
  const inspectionPhotos = (await db.query('SELECT * FROM inspection_photos ORDER BY criado_em')).rows;
  return {
    version: BACKUP_VERSION,
    exportadoEm: new Date().toISOString(),
    users, vehicles, entries, entryItems, photos, inspections, inspectionPhotos,
  };
}

// Escreve o zip diretamente no stream de resposta (res).
async function exportToStream(res) {
  const data = await collectData();

  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (err) => { throw err; });
  archive.pipe(res);

  // dados.json
  archive.append(JSON.stringify(data, null, 2), { name: 'dados.json' });

  // fotos referenciadas que existem no disco
  for (const p of data.photos) {
    const fp = path.join(config.paths.uploads, p.arquivo);
    if (fs.existsSync(fp)) {
      archive.file(fp, { name: 'uploads/' + p.arquivo });
    }
  }

  await archive.finalize();
}

// ---------- Importar ----------
// modo: 'substituir' (apaga tudo e restaura) ou 'mesclar' (adiciona ao existente)
async function importFromBuffer(buffer, modo, currentUserId) {
  if (modo !== 'substituir' && modo !== 'mesclar') {
    throw badRequest('Modo de importacao invalido.');
  }

  let zip;
  try { zip = new AdmZip(buffer); }
  catch (e) { throw badRequest('Arquivo de backup invalido (nao e um zip).'); }

  const dadosEntry = zip.getEntry('dados.json');
  if (!dadosEntry) throw badRequest('Backup invalido: dados.json nao encontrado.');

  let data;
  try { data = JSON.parse(zip.readAsText(dadosEntry)); }
  catch (e) { throw badRequest('Backup invalido: dados.json corrompido.'); }

  if (!data.users || !data.vehicles || !data.entries || !data.photos) {
    throw badRequest('Backup invalido: estrutura de dados incompleta.');
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    if (modo === 'substituir') {
      // Apaga tudo (cascata cuida de entries/photos/sessions).
      // Mantem o usuario atual logado para nao derrubar a sessao,
      // mas ele sera sobrescrito se estiver no backup.
      await client.query('DELETE FROM vehicles');
      await client.query('DELETE FROM users');
    }

    // Usuarios
    for (const u of data.users) {
      if (modo === 'mesclar') {
        // pula se ja existe usuario com mesmo login
        const ex = await client.query('SELECT id FROM users WHERE LOWER(usuario) = LOWER($1)', [u.usuario]);
        if (ex.rows.length > 0) continue;
      }
      await client.query(
        `INSERT INTO users (id, nome, usuario, senha_hash, papel, criado_em)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.nome, u.usuario, u.senha_hash, u.papel || 'normal', u.criado_em]
      );
    }

    // Veiculos
    for (const v of data.vehicles) {
      await client.query(
        `INSERT INTO vehicles (id, placa, cidade, apelido, criado_em)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [v.id, v.placa, v.cidade, v.apelido, v.criado_em]
      );
    }

    // Lancamentos
    for (const e of data.entries) {
      await client.query(
        `INSERT INTO entries (id, vehicle_id, data, servico, itens, valor, hodometro, criado_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [e.id, e.vehicle_id, e.data, e.servico, e.itens, e.valor,
         (e.hodometro === undefined ? null : e.hodometro), e.criado_em]
      );
    }

    // Itens dos lancamentos (backups novos). Backups antigos nao tem esse campo.
    if (Array.isArray(data.entryItems)) {
      for (const it of data.entryItems) {
        await client.query(
          `INSERT INTO entry_items (id, entry_id, nome, valor, ordem)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
          [it.id, it.entry_id, it.nome, it.valor, it.ordem || 0]
        );
      }
    }

    // Fotos (registro no banco)
    for (const p of data.photos) {
      await client.query(
        `INSERT INTO photos (id, entry_id, arquivo, criado_em)
         VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING`,
        [p.id, p.entry_id, p.arquivo, p.criado_em]
      );
    }

    // Vistorias (backups novos; antigos nao tem esses campos)
    if (Array.isArray(data.inspections)) {
      for (const insp of data.inspections) {
        await client.query(
          `INSERT INTO inspections (id, vehicle_id, data, observacoes, criado_por, criado_em)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
          [insp.id, insp.vehicle_id, insp.data, insp.observacoes, insp.criado_por, insp.criado_em]
        );
      }
    }
    if (Array.isArray(data.inspectionPhotos)) {
      for (const ip of data.inspectionPhotos) {
        await client.query(
          `INSERT INTO inspection_photos (id, inspection_id, posicao, arquivo, criado_em)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
          [ip.id, ip.inspection_id, ip.posicao, ip.arquivo, ip.criado_em]
        );
      }
    }

    // Garante que o usuario que fez a importacao continua existindo e super
    // (para nao ficar trancado para fora apos um 'substituir').
    const meAfter = await client.query('SELECT id FROM users WHERE id = $1', [currentUserId]);
    if (meAfter.rows.length === 0) {
      await client.query('ROLLBACK');
      throw badRequest('O backup nao contem o seu usuario. Para substituir, use um backup que inclua uma conta super, ou escolha mesclar.');
    }

    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (e) {}
    if (err.status) throw err;
    throw badRequest('Falha ao importar: ' + err.message);
  } finally {
    client.release();
  }

  // Extrai as fotos do zip para a pasta de uploads (fora da transacao).
  const entries = zip.getEntries();
  for (const ze of entries) {
    if (ze.entryName.indexOf('uploads/') === 0 && !ze.isDirectory) {
      const nome = path.basename(ze.entryName);
      const destino = path.join(config.paths.uploads, nome);
      try { fs.writeFileSync(destino, ze.getData()); } catch (e) {}
    }
  }

  return { ok: true };
}

module.exports = { exportToStream, importFromBuffer, BACKUP_VERSION };
