// src/routes/photos.js
const express = require('express');
const photoService = require('../services/photoService');
const { requireAuth } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

router.delete('/:id', requireAuth, wrap(async (req, res) => {
  await photoService.removePhoto(req.params.id);
  res.json({ ok: true });
}));

module.exports = router;
