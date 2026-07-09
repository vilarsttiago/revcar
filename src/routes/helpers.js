// src/routes/helpers.js
// Envolve um handler async para capturar erros e responder com o status certo.

function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      const status = e.status || 500;
      res.status(status).json({ error: e.message || 'Erro interno.' });
    }
  };
}

module.exports = { wrap };
