// src/app.js
// Monta a aplicacao Express: middlewares, rotas e arquivos estaticos.

const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { requireAuth } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const vehicleRoutes = require('./routes/vehicles');
const entryRoutes = require('./routes/entries');
const photoRoutes = require('./routes/photos');
const backupRoutes = require('./routes/backup');
const notificationRoutes = require('./routes/notifications');
const inspectionRoutes = require('./routes/inspections');

const app = express();

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// API
app.use('/api', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/entries', entryRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/inspections', inspectionRoutes);

// Fotos: apenas para usuarios logados
app.use('/uploads', requireAuth, express.static(config.paths.uploads));

// Frontend
app.use('/', express.static(config.paths.public));
app.get('*', (req, res) => {
  res.sendFile(path.join(config.paths.public, 'index.html'));
});

module.exports = app;
