// server.js
// Ponto de entrada. So sobe o servidor. Toda a logica esta em src/.

const fs = require('fs');
const app = require('./src/app');
const config = require('./src/config');
const db = require('./src/db');

// Garante que a pasta de uploads existe
if (!fs.existsSync(config.paths.uploads)) {
  fs.mkdirSync(config.paths.uploads, { recursive: true });
}

const server = app.listen(config.port, () => {
  console.log('Painel da Oficina rodando na porta ' + config.port);
  console.log('Acesse: http://localhost:' + config.port);
});

// Encerramento limpo (fecha conexoes com o banco)
function shutdown() {
  console.log('\nEncerrando...');
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
