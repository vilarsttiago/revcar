// src/routes/vehicles.js
const express = require('express');
const vehicleService = require('../services/vehicleService');
const { requireAuth, requireSuper } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ vehicles: await vehicleService.list() });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  res.json(await vehicleService.create(req.body || {}));
}));

router.put('/:id', requireAuth, wrap(async (req, res) => {
  await vehicleService.update(req.params.id, req.body || {});
  res.json({ ok: true });
}));

// Apagar veiculo: apenas super, e exige a frase de seguranca
router.delete('/:id', requireSuper, wrap(async (req, res) => {
  await vehicleService.remove(req.params.id, (req.body || {}).confirmacao);
  res.json({ ok: true });
}));

module.exports = router;
