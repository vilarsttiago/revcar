// src/routes/auth.js
const express = require('express');
const config = require('../config');
const userService = require('../services/userService');
const { getUserFromReq } = require('../middleware/auth');
const { wrap } = require('./helpers');

const router = express.Router();

function setSessionCookie(res, token) {
  res.cookie(config.session.cookieName, token, {
    httpOnly: true, sameSite: 'lax', maxAge: config.session.maxAgeMs,
  });
}

router.get('/status', wrap(async (req, res) => {
  const hasUsers = (await userService.countUsers()) > 0;
  const user = await getUserFromReq(req);
  res.json({ hasUsers, user: user ? userService.publicUser(user) : null });
}));

router.post('/setup', wrap(async (req, res) => {
  const { token, user } = await userService.setup(req.body || {});
  setSessionCookie(res, token);
  res.json({ user });
}));

router.post('/login', wrap(async (req, res) => {
  const { token, user } = await userService.login(req.body || {});
  setSessionCookie(res, token);
  res.json({ user });
}));

router.post('/logout', wrap(async (req, res) => {
  const token = req.cookies && req.cookies[config.session.cookieName];
  await userService.deleteSession(token);
  res.clearCookie(config.session.cookieName);
  res.json({ ok: true });
}));

module.exports = router;
