// src/services/userService.js
// Regras de negocio de usuarios, papeis e sessoes. Sem detalhes de HTTP aqui.

const bcrypt = require('bcryptjs');
const db = require('../db');
const config = require('../config');
const { uid, sessionToken, badRequest, forbidden, notFound } = require('../utils');

function publicUser(u) {
  return { id: u.id, nome: u.nome, usuario: u.usuario, papel: u.papel || 'normal' };
}

async function countUsers() {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM users');
  return rows[0].n;
}

async function countSupers() {
  const { rows } = await db.query("SELECT COUNT(*)::int AS n FROM users WHERE papel = 'super'");
  return rows[0].n;
}

async function findByUsuario(usuario) {
  const { rows } = await db.query('SELECT * FROM users WHERE LOWER(usuario) = LOWER($1)', [usuario]);
  return rows[0] || null;
}

async function findById(id) {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] || null;
}

async function createSession(userId) {
  const token = sessionToken();
  await db.query('INSERT INTO sessions (token, user_id) VALUES ($1, $2)', [token, userId]);
  return token;
}

async function deleteSession(token) {
  if (token) await db.query('DELETE FROM sessions WHERE token = $1', [token]);
}

// Primeiro cadastro: cria o super inicial. So funciona se nao houver usuarios.
async function setup({ nome, usuario, senha }) {
  if (!nome || !usuario || !senha) throw badRequest('Preencha todos os campos.');
  if (senha.length < 4) throw badRequest('A senha precisa ter ao menos 4 caracteres.');
  if ((await countUsers()) > 0) throw badRequest('Sistema ja configurado.');
  const id = uid();
  const hash = bcrypt.hashSync(senha, config.security.bcryptRounds);
  await db.query(
    'INSERT INTO users (id, nome, usuario, senha_hash, papel) VALUES ($1,$2,$3,$4,$5)',
    [id, nome.trim(), usuario.trim(), hash, 'super']
  );
  const token = await createSession(id);
  return { token, user: publicUser({ id, nome, usuario, papel: 'super' }) };
}

async function login({ usuario, senha }) {
  if (!usuario || !senha) throw badRequest('Preencha usuario e senha.');
  const u = await findByUsuario(usuario);
  if (!u || !bcrypt.compareSync(senha, u.senha_hash)) {
    throw badRequest('Usuario ou senha incorretos.');
  }
  const token = await createSession(u.id);
  return { token, user: publicUser(u) };
}

async function listUsers() {
  const { rows } = await db.query('SELECT id, nome, usuario, papel FROM users ORDER BY criado_em');
  return rows;
}

// Cria usuario. Papel super so e concedido se quem cria for super.
async function createUser({ nome, usuario, senha, papel }, criadoPor) {
  if (!nome || !usuario || !senha) throw badRequest('Preencha todos os campos.');
  if (senha.length < 4) throw badRequest('A senha precisa ter ao menos 4 caracteres.');
  if (await findByUsuario(usuario)) throw badRequest('Ja existe um usuario com esse login.');
  let papelFinal = 'normal';
  if (papel === 'super' && criadoPor && criadoPor.papel === 'super') papelFinal = 'super';
  const id = uid();
  const hash = bcrypt.hashSync(senha, config.security.bcryptRounds);
  await db.query(
    'INSERT INTO users (id, nome, usuario, senha_hash, papel) VALUES ($1,$2,$3,$4,$5)',
    [id, nome.trim(), usuario.trim(), hash, papelFinal]
  );
  return { id, nome: nome.trim(), usuario: usuario.trim(), papel: papelFinal };
}

async function changeOwnPassword(userId, { atual, nova }) {
  if (!atual || !nova) throw badRequest('Preencha os campos.');
  if (nova.length < 4) throw badRequest('A nova senha precisa ter ao menos 4 caracteres.');
  const u = await findById(userId);
  if (!bcrypt.compareSync(atual, u.senha_hash)) throw badRequest('Senha atual incorreta.');
  await db.query('UPDATE users SET senha_hash = $1 WHERE id = $2',
    [bcrypt.hashSync(nova, config.security.bcryptRounds), userId]);
}

async function resetPassword(userId, { nova }) {
  if (!nova || nova.length < 4) throw badRequest('A nova senha precisa ter ao menos 4 caracteres.');
  const u = await findById(userId);
  if (!u) throw notFound('Usuario nao encontrado.');
  await db.query('UPDATE users SET senha_hash = $1 WHERE id = $2',
    [bcrypt.hashSync(nova, config.security.bcryptRounds), userId]);
}

async function changeRole(userId, papel) {
  if (papel !== 'super' && papel !== 'normal') throw badRequest('Papel invalido.');
  const alvo = await findById(userId);
  if (!alvo) throw notFound('Usuario nao encontrado.');
  if (alvo.papel === 'super' && papel === 'normal' && (await countSupers()) <= 1) {
    throw badRequest('E preciso manter ao menos um usuario super.');
  }
  await db.query('UPDATE users SET papel = $1 WHERE id = $2', [papel, userId]);
}

async function removeUser(userId) {
  if ((await countUsers()) <= 1) throw badRequest('E preciso manter ao menos um usuario.');
  const alvo = await findById(userId);
  if (!alvo) throw notFound('Usuario nao encontrado.');
  if (alvo.papel === 'super' && (await countSupers()) <= 1) {
    throw badRequest('E preciso manter ao menos um usuario super.');
  }
  await db.query('DELETE FROM users WHERE id = $1', [userId]);
}

module.exports = {
  publicUser, countUsers, setup, login, deleteSession,
  listUsers, createUser, changeOwnPassword, resetPassword, changeRole, removeUser,
};
