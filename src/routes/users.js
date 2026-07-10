// src/routes/users.js
const express = require('express');
const userService = require('../services/userService');
const { requireAuth, requireSuper } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

router.get('/', requireAuth, wrap(async (req, res) => {
  res.json({ users: await userService.listUsers() });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  const user = await userService.createUser(req.body || {}, req.user);
  res.json({ user });
}));

router.post('/me/senha', requireAuth, wrap(async (req, res) => {
  await userService.changeOwnPassword(req.user.id, req.body || {});
  res.json({ ok: true });
}));

router.post('/:id/reset-senha', requireSuper, wrap(async (req, res) => {
  await userService.resetPassword(req.params.id, req.body || {});
  res.json({ ok: true });
}));

router.post('/:id/papel', requireSuper, wrap(async (req, res) => {
  await userService.changeRole(req.params.id, (req.body || {}).papel);
  res.json({ ok: true });
}));

router.delete('/:id', requireSuper, wrap(async (req, res) => {
  await userService.removeUser(req.params.id);
  res.json({ ok: true });
}));

module.exports = router;
