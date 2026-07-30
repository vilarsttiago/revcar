// src/routes/entries.js
const express = require('express');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const entryService = require('../services/entryService');
const photoService = require('../services/photoService');
const vehicleService = require('../services/vehicleService');
const notificationService = require('../services/notificationService');
const { requireAuth } = require('../middleware/auth');
const { uid, forbidden } = require('../utils');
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

// Ultima quilometragem registrada de um veiculo (para notificacao manter/alterar)
router.get('/ultimo-hodometro/:vehicleId', requireAuth, wrap(async (req, res) => {
  const km = await entryService.lastHodometro(req.params.vehicleId);
  res.json({ hodometro: km });
}));

router.post('/', requireAuth, wrap(async (req, res) => {
  const body = req.body || {};
  // valida hodometro menor que o anterior (so super pode; gera alerta)
  await checarHodometroMenor(body, req.user);
  const r = await entryService.create(body);
  const placa = await vehicleService.placaOf(body.vehicleId);
  await notificationService.criar('lancamento', req.user.nome + ' registrou uma manutenção em ' + placa + '.', req.user);
  res.json(r);
}));

router.put('/:id', requireAuth, wrap(async (req, res) => {
  const body = req.body || {};
  await checarHodometroMenor(body, req.user, req.params.id);
  await entryService.update(req.params.id, body);
  const placa = await vehicleService.placaOf(body.vehicleId);
  await notificationService.criar('lancamento', req.user.nome + ' editou uma manutenção de ' + placa + '.', req.user);
  res.json({ ok: true });
}));

router.delete('/:id', requireAuth, wrap(async (req, res) => {
  await entryService.remove(req.params.id);
  await notificationService.criar('lancamento', req.user.nome + ' apagou uma manutenção.', req.user);
  res.json({ ok: true });
}));

// Se a km informada for menor que a ultima registrada:
//  - usuario NORMAL: bloqueia (erro 403), pois costuma ser erro de digitacao;
//  - usuario SUPER: permite, mas cria um alerta no sino para todos verem.
async function checarHodometroMenor(body, user, excludeEntryId) {
  if (!body.vehicleId) return;
  const nova = parseInt(body.hodometro, 10);
  if (isNaN(nova)) return;
  const ultima = await entryService.lastHodometro(body.vehicleId, excludeEntryId);
  if (ultima != null && nova < ultima) {
    const placa = await vehicleService.placaOf(body.vehicleId);
    if (user.papel !== 'super') {
      throw forbidden(
        'O hodômetro informado (' + nova.toLocaleString('pt-BR') + ' km) é menor que o último ' +
        'registrado (' + ultima.toLocaleString('pt-BR') + ' km) para ' + placa + '. ' +
        'Apenas um usuário super pode registrar uma quilometragem menor. ' +
        'Verifique o valor ou peça a um super.'
      );
    }
    // super: permite e avisa
    await notificationService.criar(
      'alerta',
      'Atenção: ' + user.nome + ' registrou o hodômetro de ' + placa + ' como ' + nova.toLocaleString('pt-BR') +
      ' km, menor que o último (' + ultima.toLocaleString('pt-BR') + ' km). Verifique se está correto.',
      null // aviso do sistema: aparece para todos, inclusive quem registrou
    );
  }
}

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
