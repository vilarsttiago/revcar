// src/routes/backup.js
const express = require('express');
const multer = require('multer');
const config = require('../config');
const backupService = require('../services/backupService');
const exportService = require('../services/exportService');
const { requireSuper } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

// Upload do backup em memoria (o zip e processado direto do buffer)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200 MB (fotos podem somar)
});

// Exportar planilha Excel (.xlsx) com os dados
router.get('/planilha', requireSuper, wrap(async (req, res) => {
  const nome = 'oficina-dados-' + new Date().toISOString().slice(0, 10) + '.xlsx';
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="' + nome + '"');
  await exportService.exportToStream(res);
}));

// Exportar: baixa um .zip com dados + fotos
router.get('/export', requireSuper, wrap(async (req, res) => {
  const nome = 'backup-oficina-' + new Date().toISOString().slice(0, 10) + '.zip';
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="' + nome + '"');
  await backupService.exportToStream(res);
}));

// Importar: recebe o .zip e o modo (substituir | mesclar)
router.post('/import', requireSuper, upload.single('backup'), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Envie o arquivo de backup.' });
  const modo = (req.body && req.body.modo) || '';
  await backupService.importFromBuffer(req.file.buffer, modo, req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
