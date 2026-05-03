require('dotenv').config();

const config = {
  /** Server port — use 8020 (1020 requires root on Linux). Update device ADMS port to match. */
  port: parseInt(process.env.PORT, 10) || 8020,

  /** Directory for JSON data files */
  dataDir: process.env.DATA_DIR || './data',

  /** Logging level: error, warn, info, debug */
  logLevel: process.env.LOG_LEVEL || 'info',

  /** How often the device polls for commands (seconds) — sent during handshake */
  devicePollInterval: parseInt(process.env.DEVICE_POLL_INTERVAL, 10) || 10,

  /** Delay before device retries after an error (seconds) */
  deviceErrorDelay: parseInt(process.env.DEVICE_ERROR_DELAY, 10) || 30,

  /** Enable real-time event push from device */
  realtimeEnabled: process.env.REALTIME_ENABLED !== 'false',
};

module.exports = config;
