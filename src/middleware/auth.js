// src/middleware/auth.js
// Guardas de acesso reutilizaveis. As rotas so precisam declarar qual usar.

const db = require('../db');
const config = require('../config');

async function getUserFromReq(req) {
  const token = req.cookies && req.cookies[config.session.cookieName];
  if (!token) return null;
  const { rows } = await db.query(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1`,
    [token]
  );
  return rows[0] || null;
}

// Exige estar logado
async function requireAuth(req, res, next) {
  try {
    const user = await getUserFromReq(req);
    if (!user) return res.status(401).json({ error: 'Nao autenticado.' });
    req.user = user;
    next();
  } catch (e) {
    res.status(500).json({ error: 'Erro ao verificar autenticacao.' });
  }
}

// Exige ser super
async function requireSuper(req, res, next) {
  try {
    const user = await getUserFromReq(req);
    if (!user) return res.status(401).json({ error: 'Nao autenticado.' });
    if (user.papel !== 'super') {
      return res.status(403).json({ error: 'Apenas o usuario super pode fazer isso.' });
    }
    req.user = user;
    next();
  } catch (e) {
    res.status(500).json({ error: 'Erro ao verificar permissao.' });
  }
}

module.exports = { getUserFromReq, requireAuth, requireSuper };
