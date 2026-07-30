// src/services/entryService.js
// Regras de lancamentos (manutencoes). Cada lancamento tem uma lista de itens
// (nome + valor), e o valor total e a soma desses itens (calculado no servidor).

const db = require('../db');
const photoService = require('./photoService');
const { uid, badRequest, notFound } = require('../utils');

function formatDate(d) {
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
}

// Normaliza a lista de itens vinda do cliente. Aceita tambem o formato antigo
// (itens como texto + valor unico) para nao quebrar dados existentes.
function normalizeItens(body) {
  let itens = [];
  if (Array.isArray(body.itens)) {
    itens = body.itens
      .map((it) => ({ nome: (it.nome || '').toString().trim(), valor: parseFloat(it.valor) || 0 }))
      .filter((it) => it.nome !== '' || it.valor > 0);
  } else {
    // formato antigo: itens como texto (pode ser vazio) + valor unico.
    const texto = (typeof body.itens === 'string' ? body.itens.trim() : '');
    const valor = parseFloat(body.valor) || 0;
    if (texto !== '' || valor > 0) {
      itens = [{ nome: texto || 'Serviço', valor }];
    }
  }
  return itens;
}

async function getItens(entryId) {
  const { rows } = await db.query(
    'SELECT id, nome, valor FROM entry_items WHERE entry_id = $1 ORDER BY ordem, id', [entryId]
  );
  return rows.map((r) => ({ id: r.id, nome: r.nome, valor: Number(r.valor) }));
}

async function withMeta(e) {
  const itens = await getItens(e.id);
  return {
    id: e.id,
    vehicleId: e.vehicle_id,
    data: formatDate(e.data),
    servico: e.servico,
    itens,                              // lista [{nome, valor}]
    itensTexto: itens.map((i) => i.nome).join(', '), // resumo textual
    valor: Number(e.valor),            // total (soma dos itens)
    hodometro: (e.hodometro === null || e.hodometro === undefined) ? null : Number(e.hodometro),
    fotoCount: await photoService.countForEntry(e.id),
  };
}

// Retorna a ultima quilometragem registrada de um veiculo (a maior km ja lancada),
// ou null se nunca houve. Usado para a notificacao de "manter ou alterar".
async function lastHodometro(vehicleId, excludeEntryId) {
  let sql = 'SELECT MAX(hodometro) AS km FROM entries WHERE vehicle_id = $1 AND hodometro IS NOT NULL';
  const params = [vehicleId];
  if (excludeEntryId) {
    sql += ' AND id <> $2';
    params.push(excludeEntryId);
  }
  const { rows } = await db.query(sql, params);
  return (rows[0] && rows[0].km !== null && rows[0].km !== undefined) ? Number(rows[0].km) : null;
}

function parseHodometro(body) {
  if (body.hodometro === '' || body.hodometro === null || body.hodometro === undefined) return null;
  const n = parseInt(body.hodometro, 10);
  return isNaN(n) ? null : n;
}

async function list() {
  const { rows } = await db.query('SELECT * FROM entries ORDER BY data DESC, criado_em DESC');
  const out = [];
  for (const e of rows) out.push(await withMeta(e));
  return out;
}

async function replaceItens(client, entryId, itens) {
  await client.query('DELETE FROM entry_items WHERE entry_id = $1', [entryId]);
  let ordem = 0;
  for (const it of itens) {
    await client.query(
      'INSERT INTO entry_items (id, entry_id, nome, valor, ordem) VALUES ($1,$2,$3,$4,$5)',
      [uid(), entryId, it.nome, it.valor, ordem++]
    );
  }
  return itens.reduce((s, it) => s + (Number(it.valor) || 0), 0);
}

async function create(body) {
  if (!body.vehicleId || !body.data || !body.servico) {
    throw badRequest('Preencha veiculo, data e servico.');
  }
  const { rows } = await db.query('SELECT id FROM vehicles WHERE id = $1', [body.vehicleId]);
  if (rows.length === 0) throw badRequest('Veiculo invalido.');
  const itens = normalizeItens(body);
  const hodometro = parseHodometro(body);
  const id = uid();

  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO entries (id, vehicle_id, data, servico, itens, valor, hodometro) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, body.vehicleId, body.data, body.servico.trim(), null, 0, hodometro]
    );
    const total = await replaceItens(client, id, itens);
    await client.query('UPDATE entries SET valor = $1 WHERE id = $2', [total, id]);
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (e) {}
    throw badRequest('Falha ao salvar: ' + err.message);
  } finally {
    client.release();
  }
  return { id };
}

async function update(id, body) {
  const { rows } = await db.query('SELECT id FROM entries WHERE id = $1', [id]);
  if (rows.length === 0) throw notFound('Lancamento nao encontrado.');
  const itens = normalizeItens(body);
  const hodometro = parseHodometro(body);

  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const total = await replaceItens(client, id, itens);
    await client.query(
      'UPDATE entries SET vehicle_id = $1, data = $2, servico = $3, itens = $4, valor = $5, hodometro = $6 WHERE id = $7',
      [body.vehicleId, body.data, body.servico.trim(), null, total, hodometro, id]
    );
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (e) {}
    throw badRequest('Falha ao salvar: ' + err.message);
  } finally {
    client.release();
  }
}

async function remove(id) {
  await photoService.removeAllForEntry(id); // apaga arquivos do disco
  await db.query('DELETE FROM entries WHERE id = $1', [id]); // cascata remove photos e itens
}

module.exports = { list, create, update, remove, getItens, lastHodometro };
