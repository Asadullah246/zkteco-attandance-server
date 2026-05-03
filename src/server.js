const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const config = require('./config');
const logger = require('./utils/logger').child('SERVER');
const admsRouter = require('./adms/admsRouter');
const apiRouter = require('./api/apiRouter');
const devicesController = require('./api/devicesController');
const commandQueue = require('./adms/commandQueue');

const app = express();

// ──────────────────────── Middleware ────────────────────────

app.use(cors());
app.use(morgan('short'));

// Parse text bodies (ADMS protocol sends plain text) and JSON (API routes)
// Both are applied globally — Express picks the correct one based on Content-Type
app.use(express.text({ type: 'text/*', limit: '10mb' }));
app.use(express.text({ type: 'application/x-www-form-urlencoded', limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
// Catch-all: if device sends no Content-Type or unknown type, treat as text
app.use(express.text({ type: '*/*', limit: '10mb' }));

// Serve static files (web dashboard)
app.use(express.static(path.join(__dirname, '..', 'public')));

// ──────────────────────── Wire up ADMS and API routes ────────────────────────

// Give the devices controller access to the ADMS router's live state
devicesController.setAdmsRouter(admsRouter);

// ADMS protocol endpoints (device communication)
app.use(admsRouter);

// REST API endpoints (web dashboard)
app.use('/api', apiRouter);

// ──────────────────────── Fallback — serve index.html for SPA-like nav ────────────────────────

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ──────────────────────── Error handler ────────────────────────

app.use((err, req, res, _next) => {
  logger.error('Unhandled error:', err.message);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

const http = require('http');

function start() {
  // Initialize the command queue (load counter from persisted data)
  commandQueue.init();

  // Periodic cleanup of old acknowledged commands (every hour)
  setInterval(() => commandQueue.cleanup(), 60 * 60 * 1000);

  const server = http.createServer(app);

  server.listen(config.port, '0.0.0.0', () => {
    logger.info(`══════════════════════════════════════════════════`);
    logger.info(`  ZKTeco Device Manager — ADMS Server`);
    logger.info(`  Dashboard : http://localhost:${config.port}`);
    logger.info(`  ADMS      : http://0.0.0.0:${config.port}/iclock/cdata`);
    logger.info(`  API       : http://localhost:${config.port}/api`);
    logger.info(`══════════════════════════════════════════════════`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(`Port ${config.port} is already in use! Stop BioTime or change PORT in .env`);
    } else if (err.code === 'EACCES') {
      logger.error(`Permission denied for port ${config.port}. Try a port above 1024 or run with sudo.`);
    } else {
      logger.error(`Server error: ${err.message}`);
    }
    process.exit(1);
  });
}

start();
