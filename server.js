// server.js
// Painel da Oficina - servidor Node.js (Express + SQLite)
// Serve o site e a API. Roda com: node server.js  (ou via PM2, veja o GUIA.)

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const Database = require('better-sqlite3');

// ---------- Configuracao ----------
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DB_PATH = path.join(DATA_DIR, 'oficina.db');

for (const dir of [DATA_DIR, UPLOAD_DIR, PUBLIC_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

if (!fs.existsSync(DB_PATH)) {
  console.error('Banco de dados nao encontrado. Rode primeiro: npm run init-db');
  process.exit(1);
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---------- Utilidades ----------
function uid() {
  return crypto.randomBytes(12).toString('hex');
}
function nowISO() {
  return new Date().toISOString();
}

// ---------- App ----------
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Upload de fotos (salvas em disco, com nome aleatorio)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safe = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, uid() + safe);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB por foto
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('Apenas imagens sao permitidas.'));
  }
});

// ---------- Autenticacao ----------
function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, criado_em) VALUES (?,?,?)')
    .run(token, userId, nowISO());
  return token;
}
function getUserFromReq(req) {
  const token = req.cookies && req.cookies.sid;
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?
  `).get(token);
  return row || null;
}
function requireAuth(req, res, next) {
  const user = getUserFromReq(req);
  if (!user) return res.status(401).json({ error: 'Nao autenticado.' });
  req.user = user;
  next();
}
function publicUser(u) {
  return { id: u.id, nome: u.nome, usuario: u.usuario };
}

// ============ ROTAS DE AUTENTICACAO ============

// Status: existe algum usuario? Estou logado?
app.get('/api/status', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const user = getUserFromReq(req);
  res.json({ hasUsers: count > 0, user: user ? publicUser(user) : null });
});

// Primeiro cadastro (so funciona se ainda nao houver usuarios)
app.post('/api/setup', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return res.status(400).json({ error: 'Sistema ja configurado.' });
  const { nome, usuario, senha } = req.body || {};
  if (!nome || !usuario || !senha) return res.status(400).json({ error: 'Preencha todos os campos.' });
  if (senha.length < 4) return res.status(400).json({ error: 'A senha precisa ter ao menos 4 caracteres.' });
  const id = uid();
  const hash = bcrypt.hashSync(senha, 10);
  db.prepare('INSERT INTO users (id, nome, usuario, senha_hash, criado_em) VALUES (?,?,?,?,?)')
    .run(id, nome.trim(), usuario.trim(), hash, nowISO());
  const token = createSession(id);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 30 });
  res.json({ user: publicUser({ id, nome, usuario }) });
});

// Login
app.post('/api/login', (req, res) => {
  const { usuario, senha } = req.body || {};
  if (!usuario || !senha) return res.status(400).json({ error: 'Preencha usuario e senha.' });
  const u = db.prepare('SELECT * FROM users WHERE usuario = ? COLLATE NOCASE').get(usuario.trim());
  if (!u || !bcrypt.compareSync(senha, u.senha_hash)) {
    return res.status(401).json({ error: 'Usuario ou senha incorretos.' });
  }
  const token = createSession(u.id);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 30 });
  res.json({ user: publicUser(u) });
});

// Logout
app.post('/api/logout', (req, res) => {
  const token = req.cookies && req.cookies.sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.clearCookie('sid');
  res.json({ ok: true });
});

// ============ USUARIOS ============

app.get('/api/users', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT id, nome, usuario FROM users ORDER BY criado_em').all();
  res.json({ users: rows });
});

app.post('/api/users', requireAuth, (req, res) => {
  const { nome, usuario, senha } = req.body || {};
  if (!nome || !usuario || !senha) return res.status(400).json({ error: 'Preencha todos os campos.' });
  if (senha.length < 4) return res.status(400).json({ error: 'A senha precisa ter ao menos 4 caracteres.' });
  const exists = db.prepare('SELECT id FROM users WHERE usuario = ? COLLATE NOCASE').get(usuario.trim());
  if (exists) return res.status(400).json({ error: 'Ja existe um usuario com esse login.' });
  const id = uid();
  const hash = bcrypt.hashSync(senha, 10);
  db.prepare('INSERT INTO users (id, nome, usuario, senha_hash, criado_em) VALUES (?,?,?,?,?)')
    .run(id, nome.trim(), usuario.trim(), hash, nowISO());
  res.json({ user: { id, nome: nome.trim(), usuario: usuario.trim() } });
});

// Alterar a propria senha
app.post('/api/users/me/senha', requireAuth, (req, res) => {
  const { atual, nova } = req.body || {};
  if (!atual || !nova) return res.status(400).json({ error: 'Preencha os campos.' });
  if (nova.length < 4) return res.status(400).json({ error: 'A nova senha precisa ter ao menos 4 caracteres.' });
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(atual, u.senha_hash)) return res.status(400).json({ error: 'Senha atual incorreta.' });
  db.prepare('UPDATE users SET senha_hash = ? WHERE id = ?').run(bcrypt.hashSync(nova, 10), u.id);
  res.json({ ok: true });
});

// Redefinir senha de outro usuario (qualquer usuario logado pode)
app.post('/api/users/:id/reset-senha', requireAuth, (req, res) => {
  const { nova } = req.body || {};
  if (!nova || nova.length < 4) return res.status(400).json({ error: 'A nova senha precisa ter ao menos 4 caracteres.' });
  const u = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'Usuario nao encontrado.' });
  db.prepare('UPDATE users SET senha_hash = ? WHERE id = ?').run(bcrypt.hashSync(nova, 10), u.id);
  res.json({ ok: true });
});

// Remover usuario
app.delete('/api/users/:id', requireAuth, (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count <= 1) return res.status(400).json({ error: 'E preciso manter ao menos um usuario.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ============ VEICULOS ============

function vehicleTotal(vehicleId) {
  return db.prepare('SELECT COALESCE(SUM(valor),0) AS t FROM entries WHERE vehicle_id = ?').get(vehicleId).t;
}

app.get('/api/vehicles', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM vehicles ORDER BY criado_em').all();
  const withTotals = rows.map(v => ({
    id: v.id, placa: v.placa, cidade: v.cidade, apelido: v.apelido || '',
    total: vehicleTotal(v.id)
  }));
  res.json({ vehicles: withTotals });
});

app.post('/api/vehicles', requireAuth, (req, res) => {
  const { placa, cidade, apelido } = req.body || {};
  if (!placa || !cidade) return res.status(400).json({ error: 'Placa e cidade sao obrigatorias.' });
  const id = uid();
  db.prepare('INSERT INTO vehicles (id, placa, cidade, apelido, criado_em) VALUES (?,?,?,?,?)')
    .run(id, placa.trim().toUpperCase(), cidade.trim(), (apelido || '').trim(), nowISO());
  res.json({ id });
});

app.put('/api/vehicles/:id', requireAuth, (req, res) => {
  const { placa, cidade, apelido } = req.body || {};
  if (!placa || !cidade) return res.status(400).json({ error: 'Placa e cidade sao obrigatorias.' });
  const v = db.prepare('SELECT id FROM vehicles WHERE id = ?').get(req.params.id);
  if (!v) return res.status(404).json({ error: 'Veiculo nao encontrado.' });
  db.prepare('UPDATE vehicles SET placa = ?, cidade = ?, apelido = ? WHERE id = ?')
    .run(placa.trim().toUpperCase(), cidade.trim(), (apelido || '').trim(), req.params.id);
  res.json({ ok: true });
});

app.delete('/api/vehicles/:id', requireAuth, (req, res) => {
  // Apaga fotos em disco associadas antes de remover do banco
  const photos = db.prepare(`
    SELECT p.arquivo FROM photos p
    JOIN entries e ON e.id = p.entry_id
    WHERE e.vehicle_id = ?
  `).all(req.params.id);
  for (const p of photos) {
    const fp = path.join(UPLOAD_DIR, p.arquivo);
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  }
  db.prepare('DELETE FROM vehicles WHERE id = ?').run(req.params.id); // cascata remove entries e photos
  res.json({ ok: true });
});

// ============ LANCAMENTOS ============

function entryWithMeta(e) {
  const fotoCount = db.prepare('SELECT COUNT(*) AS n FROM photos WHERE entry_id = ?').get(e.id).n;
  return {
    id: e.id, vehicleId: e.vehicle_id, data: e.data, servico: e.servico,
    itens: e.itens || '', valor: e.valor, fotoCount
  };
}

app.get('/api/entries', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM entries ORDER BY data DESC, criado_em DESC').all();
  res.json({ entries: rows.map(entryWithMeta) });
});

app.post('/api/entries', requireAuth, (req, res) => {
  const { vehicleId, data, servico, itens, valor } = req.body || {};
  if (!vehicleId || !data || !servico) return res.status(400).json({ error: 'Preencha veiculo, data e servico.' });
  const v = db.prepare('SELECT id FROM vehicles WHERE id = ?').get(vehicleId);
  if (!v) return res.status(400).json({ error: 'Veiculo invalido.' });
  const id = uid();
  db.prepare('INSERT INTO entries (id, vehicle_id, data, servico, itens, valor, criado_em) VALUES (?,?,?,?,?,?,?)')
    .run(id, vehicleId, data, servico.trim(), (itens || '').trim(), parseFloat(valor) || 0, nowISO());
  res.json({ id });
});

app.put('/api/entries/:id', requireAuth, (req, res) => {
  const { vehicleId, data, servico, itens, valor } = req.body || {};
  const e = db.prepare('SELECT id FROM entries WHERE id = ?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Lancamento nao encontrado.' });
  db.prepare('UPDATE entries SET vehicle_id = ?, data = ?, servico = ?, itens = ?, valor = ? WHERE id = ?')
    .run(vehicleId, data, servico.trim(), (itens || '').trim(), parseFloat(valor) || 0, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/entries/:id', requireAuth, (req, res) => {
  const photos = db.prepare('SELECT arquivo FROM photos WHERE entry_id = ?').all(req.params.id);
  for (const p of photos) {
    const fp = path.join(UPLOAD_DIR, p.arquivo);
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
  }
  db.prepare('DELETE FROM entries WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ============ FOTOS ============

// Lista as fotos de um lancamento (retorna URLs)
app.get('/api/entries/:id/photos', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT id, arquivo FROM photos WHERE entry_id = ? ORDER BY criado_em').all(req.params.id);
  res.json({ photos: rows.map(r => ({ id: r.id, url: '/uploads/' + r.arquivo })) });
});

// Envia uma ou mais fotos para um lancamento
app.post('/api/entries/:id/photos', requireAuth, upload.array('fotos', 10), (req, res) => {
  const e = db.prepare('SELECT id FROM entries WHERE id = ?').get(req.params.id);
  if (!e) return res.status(404).json({ error: 'Lancamento nao encontrado.' });
  const files = req.files || [];
  const insert = db.prepare('INSERT INTO photos (id, entry_id, arquivo, criado_em) VALUES (?,?,?,?)');
  for (const f of files) insert.run(uid(), req.params.id, f.filename, nowISO());
  res.json({ ok: true, count: files.length });
});

// Remove uma foto
app.delete('/api/photos/:id', requireAuth, (req, res) => {
  const p = db.prepare('SELECT arquivo FROM photos WHERE id = ?').get(req.params.id);
  if (p) {
    const fp = path.join(UPLOAD_DIR, p.arquivo);
    if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch (e) {} }
    db.prepare('DELETE FROM photos WHERE id = ?').run(req.params.id);
  }
  res.json({ ok: true });
});

// ============ ARQUIVOS ESTATICOS ============
// Fotos so para usuarios logados
app.use('/uploads', requireAuth, express.static(UPLOAD_DIR));
// Site
app.use('/', express.static(PUBLIC_DIR));

// Fallback para o index (SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, () => {
  console.log('Painel da Oficina rodando na porta ' + PORT);
  console.log('Acesse: http://localhost:' + PORT);
});
