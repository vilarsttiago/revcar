// src/routes/notifications.js
const express = require('express');
const notificationService = require('../services/notificationService');
const { requireAuth } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

// Lista as notificacoes + contagem de nao lidas
router.get('/', requireAuth, wrap(async (req, res) => {
  const [lista, naoLidas] = await Promise.all([
    notificationService.listarPara(req.user),
    notificationService.contarNaoLidas(req.user),
  ]);
  res.json({ notifications: lista, naoLidas });
}));

// Marca todas como lidas
router.post('/marcar-lidas', requireAuth, wrap(async (req, res) => {
  await notificationService.marcarLidas(req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
