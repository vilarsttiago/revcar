// src/utils.js
// Funcoes pequenas e reutilizaveis usadas em varios lugares.

const crypto = require('crypto');

function uid() {
  return crypto.randomBytes(12).toString('hex');
}

function sessionToken() {
  return crypto.randomBytes(24).toString('hex');
}

// Cria um erro com codigo HTTP embutido, para as rotas responderem certo
function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const badRequest = (msg) => httpError(400, msg);
const unauthorized = (msg) => httpError(401, msg);
const forbidden = (msg) => httpError(403, msg);
const notFound = (msg) => httpError(404, msg);

module.exports = { uid, sessionToken, httpError, badRequest, unauthorized, forbidden, notFound };
