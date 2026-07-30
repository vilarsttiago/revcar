// src/routes/vehicles.js
const express = require('express');
const vehicleService = require('../services/vehicleService');
const notificationService = require('../services/notificationService');
const { requireAuth, requireSuper } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ vehicles: await vehicleService.list() });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  const r = await vehicleService.create(req.body || {});
  const placa = ((req.body || {}).placa || '').toUpperCase();
  await notificationService.criar('veiculo', req.user.nome + ' adicionou o veículo ' + placa + '.', req.user);
  res.json(r);
}));

router.put('/:id', requireAuth, wrap(async (req, res) => {
  await vehicleService.update(req.params.id, req.body || {});
  const placa = ((req.body || {}).placa || '').toUpperCase();
  await notificationService.criar('veiculo', req.user.nome + ' editou o veículo ' + placa + '.', req.user);
  res.json({ ok: true });
}));

// Apagar veiculo: apenas super, e exige a frase de seguranca
router.delete('/:id', requireSuper, wrap(async (req, res) => {
  await vehicleService.remove(req.params.id, (req.body || {}).confirmacao);
  await notificationService.criar('veiculo', req.user.nome + ' apagou um veículo.', req.user);
  res.json({ ok: true });
}));

module.exports = router;

