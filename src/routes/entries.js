// src/routes/entries.js
const express = require('express');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const entryService = require('../services/entryService');
const photoService = require('../services/photoService');
const { requireAuth } = require('../middleware/auth');
const { uid } = require('../utils');
const { wrap } = require('./helpers');

const router = express.Router();

// Configuracao do upload de fotos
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

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ entries: await entryService.list() });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  res.json(await entryService.create(req.body || {}));
}));

router.put('/:id', requireAuth, wrap(async (req, res) => {
  await entryService.update(req.params.id, req.body || {});
  res.json({ ok: true });
}));

router.delete('/:id', requireAuth, wrap(async (req, res) => {
  await entryService.remove(req.params.id);
  res.json({ ok: true });
}));

// Fotos de um lancamento
router.get('/:id/photos', requireAuth, wrap(async (req, res) => {
  res.json({ photos: await photoService.listForEntry(req.params.id) });
}));

router.post('/:id/photos', requireAuth, upload.array('fotos', config.upload.maxFiles),
  wrap(async (req, res) => {
    const count = await photoService.addToEntry(req.params.id, req.files || []);
    res.json({ ok: true, count });
  })
);

module.exports = router;
