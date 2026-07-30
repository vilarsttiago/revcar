// src/routes/inspections.js
const express = require('express');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const inspectionService = require('../services/inspectionService');
const vehicleService = require('../services/vehicleService');
const notificationService = require('../services/notificationService');
const { requireAuth } = require('../middleware/auth');
const { uid } = require('../utils');
const { wrap } = require('./helpers');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.paths.uploads),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safe = config.upload.allowedExtensions.includes(ext) ? ext : '.jpg';
    cb(null, uid() + safe);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: config.upload.maxFileSize },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('Apenas imagens sao permitidas.'));
  },
});

// Posicoes fixas de foto (para o frontend montar os campos)
router.get('/posicoes', requireAuth, wrap(async (req, res) => {
  res.json({ posicoes: config.inspectionPositions });
}));

router.get('/', requireAuth, wrap(async (req, res) => {
  const vehicleId = req.query.veiculo || null;
  res.json({ inspections: await inspectionService.list(vehicleId) });
}));

router.get('/:id', requireAuth, wrap(async (req, res) => {
  res.json({ inspection: await inspectionService.getById(req.params.id) });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  const r = await inspectionService.create(req.body || {}, req.user);
  const placa = await vehicleService.placaOf((req.body || {}).vehicleId);
  await notificationService.criar('vistoria', req.user.nome + ' registrou uma vistoria de ' + placa + '.', req.user);
  res.json(r);
}));

router.put('/:id', requireAuth, wrap(async (req, res) => {
  await inspectionService.update(req.params.id, req.body || {}, req.user);
  res.json({ ok: true });
}));

router.delete('/:id', requireAuth, wrap(async (req, res) => {
  await inspectionService.remove(req.params.id);
  await notificationService.criar('vistoria', req.user.nome + ' apagou uma vistoria.', req.user);
  res.json({ ok: true });
}));

// Envia a foto de uma posicao (campo 'foto', posicao no body ou na query)
router.post('/:id/foto', requireAuth, upload.single('foto'), wrap(async (req, res) => {
  const posicao = (req.body && req.body.posicao) || req.query.posicao;
  if (!req.file) return res.status(400).json({ error: 'Envie a imagem.' });
  await inspectionService.addPhoto(req.params.id, posicao, req.file.filename);
  res.json({ ok: true });
}));

// Remove uma foto especifica
router.delete('/foto/:photoId', requireAuth, wrap(async (req, res) => {
  await inspectionService.removePhoto(req.params.photoId);
  res.json({ ok: true });
}));

module.exports = router;
