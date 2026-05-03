const { Router } = require('express');
const config = require('../config');
const store = require('../storage/jsonStore');
const admsHandler = require('./admsHandler');
const commandQueue = require('./commandQueue');
const logger = require('../utils/logger').child('ADMS_ROUTE');

const router = Router();

/**
 * In-memory registry of connected devices.
 * Tracks last heartbeat time and device info.
 */
const connectedDevices = new Map();

/** Expose the connected-devices map for API layer */
router.getConnectedDevices = () => connectedDevices;

/**
 * In-memory raw data log for the UI "Live Feed" panel.
 * Keeps the last N raw requests for debugging.
 */
const rawDataLog = [];
const MAX_RAW_LOG = 200;

router.getRawDataLog = () => rawDataLog;

function logRawData(direction, sn, method, url, body) {
  const entry = {
    timestamp: new Date().toISOString(),
    direction,
    deviceSN: sn || 'unknown',
    method,
    url,
    body: typeof body === 'string' ? body.substring(0, 2000) : '',
  };
  rawDataLog.unshift(entry);
  if (rawDataLog.length > MAX_RAW_LOG) rawDataLog.pop();
}

// ──────────────────────── GET /iclock/cdata — Handshake ────────────────────────

router.get('/iclock/cdata', (req, res) => {
  const sn = req.query.SN || req.query.sn || '';
  const options = req.query.options || '';

  logRawData('IN', sn, 'GET', req.originalUrl, '');
  logger.info(`Device handshake: SN=${sn}, options=${options}`);

  if (!sn) {
    logger.warn('Handshake without serial number');
    return res.status(400).send('ERROR: No SN');
  }

  // Register / update device
  connectedDevices.set(sn, {
    serialNumber: sn,
    lastSeen: new Date().toISOString(),
    ip: req.ip || req.connection?.remoteAddress || 'unknown',
    userAgent: req.headers['user-agent'] || '',
    connected: true,
  });

  // Persist device to storage
  const existing = store.findById('devices', sn);
  if (!existing) {
    store.create('devices', {
      id: sn,
      serialNumber: sn,
      ip: req.ip || 'unknown',
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      userAgent: req.headers['user-agent'] || '',
    });
    logger.info(`New device registered: ${sn}`);
  } else {
    store.update('devices', sn, {
      lastSeen: new Date().toISOString(),
      ip: req.ip || 'unknown',
    });
  }

  // Build and send handshake response
  const response = admsHandler.buildHandshakeResponse(sn, {
    pollInterval: config.devicePollInterval,
    errorDelay: config.deviceErrorDelay,
    realtime: config.realtimeEnabled,
  });

  logRawData('OUT', sn, 'RESPONSE', '/iclock/cdata', response);
  res.set('Content-Type', 'text/plain');
  res.send(response);
});

// ──────────────────────── POST /iclock/cdata — Data Push ────────────────────────

router.post('/iclock/cdata', (req, res) => {
  const sn = req.query.SN || req.query.sn || '';
  const table = req.query.table || '';
  const stamp = req.query.Stamp || '';
  const body = typeof req.body === 'string' ? req.body : '';

  logRawData('IN', sn, 'POST', req.originalUrl, body);
  logger.info(`Data push from ${sn}: table=${table}, stamp=${stamp}, bodyLen=${body.length}`);

  if (!sn) {
    return res.status(400).send('ERROR: No SN');
  }

  // Update device last-seen
  if (connectedDevices.has(sn)) {
    connectedDevices.get(sn).lastSeen = new Date().toISOString();
  }

  try {
    switch (table.toUpperCase()) {
      case 'ATTLOG': {
        const records = admsHandler.parseAttendanceLogs(body, sn);
        if (records.length > 0) {
          store.createMany('attendance', records);
          logger.info(`Stored ${records.length} attendance record(s) from ${sn}`);
        }
        break;
      }
      case 'OPERLOG': {
        const logs = admsHandler.parseOperationLogs(body, sn);
        if (logs.length > 0) {
          store.createMany('operation_logs', logs);
        }
        break;
      }
      case 'USERINFO': {
        const users = admsHandler.parseUserInfo(body, sn);
        for (const user of users) {
          const existing = store.findById('users', user.id);
          if (existing) {
            store.update('users', user.id, user);
          } else {
            store.create('users', user);
          }
        }
        break;
      }
      default: {
        // Store any unknown table data as raw for debugging
        logger.info(`Unknown table '${table}' from ${sn} — storing raw data`);
        store.create('raw_data', {
          id: require('uuid').v4(),
          table,
          deviceSN: sn,
          stamp,
          body,
        });
      }
    }
  } catch (err) {
    logger.error(`Error processing ${table} data from ${sn}:`, err.message);
  }

  res.set('Content-Type', 'text/plain');
  res.send('OK');
});

// ──────────────────────── GET /iclock/getrequest — Command Poll ────────────────────────

router.get('/iclock/getrequest', (req, res) => {
  const sn = req.query.SN || req.query.sn || '';

  logRawData('IN', sn, 'GET', req.originalUrl, '');

  if (!sn) {
    return res.status(400).send('ERROR: No SN');
  }

  // Update device last-seen
  if (connectedDevices.has(sn)) {
    connectedDevices.get(sn).lastSeen = new Date().toISOString();
  }

  // Check for pending commands
  const cmd = commandQueue.dequeue(sn);

  if (!cmd) {
    res.set('Content-Type', 'text/plain');
    return res.send('OK');
  }

  // Format the command based on type
  let commandStr = '';
  switch (cmd.type) {
    case 'addUser':
    case 'updateUser':
      commandStr = admsHandler.formatUserCommand(cmd.commandId, cmd.payload);
      break;
    case 'deleteUser':
      commandStr = admsHandler.formatDeleteUserCommand(cmd.commandId, cmd.payload.pin);
      break;
    case 'reboot':
      commandStr = admsHandler.formatRebootCommand(cmd.commandId);
      break;
    case 'clearLog':
      commandStr = admsHandler.formatClearLogCommand(cmd.commandId);
      break;
    case 'syncTime':
      commandStr = admsHandler.formatSyncTimeCommand(cmd.commandId);
      break;
    case 'info':
      commandStr = admsHandler.formatInfoCommand(cmd.commandId);
      break;
    default:
      logger.warn(`Unknown command type: ${cmd.type}`);
      commandStr = 'OK';
  }

  logRawData('OUT', sn, 'COMMAND', '/iclock/getrequest', commandStr);
  logger.info(`Sent command to ${sn}: ${commandStr}`);

  res.set('Content-Type', 'text/plain');
  res.send(commandStr);
});

// ──────────────────────── POST /iclock/devicecmd — Command Result ────────────────────────

router.post('/iclock/devicecmd', (req, res) => {
  const sn = req.query.SN || req.query.sn || '';
  const body = typeof req.body === 'string' ? req.body : '';

  logRawData('IN', sn, 'POST', req.originalUrl, body);
  logger.info(`Command result from ${sn}: ${body}`);

  // Parse result: ID=1&Return=0&CMD=DATA
  const params = new URLSearchParams(body);
  const cmdId = params.get('ID');
  const returnCode = params.get('Return');

  if (cmdId) {
    commandQueue.acknowledge(cmdId, returnCode);
  }

  res.set('Content-Type', 'text/plain');
  res.send('OK');
});

module.exports = router;
