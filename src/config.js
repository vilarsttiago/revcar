// src/config.js
// Ponto unico de configuracao. Todo o resto do sistema le daqui.

const path = require('path');
require('dotenv').config();

const ROOT = path.join(__dirname, '..');

module.exports = {
  port: process.env.PORT || 3000,
  databaseUrl: process.env.DATABASE_URL || 'postgres://oficina_user:senha@localhost:5432/oficina',
  nodeEnv: process.env.NODE_ENV || 'development',
  paths: {
    root: ROOT,
    public: path.join(ROOT, 'public'),
    uploads: path.join(ROOT, 'uploads'),
  },
  upload: {
    maxFileSize: 8 * 1024 * 1024, // 8 MB por foto
    maxFiles: 10,
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
  },
  session: {
    cookieName: 'sid',
    maxAgeMs: 1000 * 60 * 60 * 24 * 30, // 30 dias
  },
  security: {
    bcryptRounds: 10,
    deleteVehiclePhrase: 'CARRO', // frase de confirmacao para apagar veiculo
  },
  // Posicoes fixas de fotos na vistoria. 'chave' e usada no banco; 'label' na tela.
  inspectionPositions: [
    { chave: 'frente', label: 'Frente' },
    { chave: 'traseira', label: 'Traseira' },
    { chave: 'lateral_esquerda', label: 'Lateral esquerda' },
    { chave: 'lateral_direita', label: 'Lateral direita' },
    { chave: 'painel', label: 'Painel / hodômetro' },
    { chave: 'motor', label: 'Motor' },
    { chave: 'pneus', label: 'Pneus' },
    { chave: 'interior', label: 'Interior' },
  ],
};
