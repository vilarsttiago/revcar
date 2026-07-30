// src/services/notificationService.js
// Notificacoes do sistema. Cada usuario tem um "visto ate" (notif_last_seen);
// nao lidas = notificacoes mais novas que isso e que nao foram criadas por ele.

const db = require('../db');
const { uid } = require('../utils');

// Cria uma notificacao. ator = usuario que causou (pode ser null p/ avisos do sistema).
async function criar(tipo, mensagem, ator) {
  await db.query(
    'INSERT INTO notifications (id, tipo, mensagem, ator_id, ator_nome) VALUES ($1,$2,$3,$4,$5)',
    [uid(), tipo, mensagem, ator ? ator.id : null, ator ? ator.nome : null]
  );
}

// Lista as notificacoes recentes para um usuario, marcando quais estao nao lidas.
// Nao mostra as que o proprio usuario causou.
async function listarPara(user, limite) {
  const lim = limite || 30;
  const { rows } = await db.query(
    `SELECT id, tipo, mensagem, ator_id, ator_nome, criado_em,
            (criado_em > $2) AS nao_lida
     FROM notifications
     WHERE (ator_id IS NULL OR ator_id <> $1)
     ORDER BY criado_em DESC
     LIMIT $3`,
    [user.id, user.notif_last_seen, lim]
  );
  return rows.map((r) => ({
    id: r.id,
    tipo: r.tipo,
    mensagem: r.mensagem,
    ator: r.ator_nome || null,
    criadoEm: r.criado_em,
    naoLida: !!r.nao_lida,
  }));
}

// Conta quantas nao lidas o usuario tem.
async function contarNaoLidas(user) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n FROM notifications
     WHERE criado_em > $2 AND (ator_id IS NULL OR ator_id <> $1)`,
    [user.id, user.notif_last_seen]
  );
  return rows[0].n;
}

// Marca todas como lidas para o usuario (atualiza o "visto ate" para agora).
async function marcarLidas(userId) {
  await db.query('UPDATE users SET notif_last_seen = now() WHERE id = $1', [userId]);
}

module.exports = { criar, listarPara, contarNaoLidas, marcarLidas };
