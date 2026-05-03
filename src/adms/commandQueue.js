const { v4: uuidv4 } = require('uuid');
const store = require('../storage/jsonStore');
const logger = require('../utils/logger').child('CMD_QUEUE');

const COLLECTION = 'command_queue';

/**
 * Command Queue
 *
 * Manages pending commands to be sent to ZKTeco devices.
 * When the device polls GET /iclock/getrequest, we dequeue
 * the next pending command and return it.
 *
 * Command lifecycle: pending → sent → acknowledged / failed
 */

let commandCounter = 1;

/**
 * Initialize the counter from existing queue data.
 */
function init() {
  const all = store.findAll(COLLECTION);
  if (all.length > 0) {
    const maxId = Math.max(...all.map((c) => c.commandId || 0));
    commandCounter = maxId + 1;
  }
  logger.info(`Command queue initialized. Next command ID: ${commandCounter}, pending: ${all.length}`);
}

/**
 * Add a command to the queue for a specific device.
 *
 * @param {string} deviceSN — target device serial number (use '*' for all devices)
 * @param {string} type — command type: 'addUser', 'deleteUser', 'reboot', 'clearLog', 'syncTime', 'info'
 * @param {Object} payload — command-specific data
 * @returns {Object} the queued command record
 */
function enqueue(deviceSN, type, payload = {}) {
  const command = {
    id: uuidv4(),
    commandId: commandCounter++,
    deviceSN,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    sentAt: null,
    acknowledgedAt: null,
    result: null,
  };

  store.create(COLLECTION, command);
  logger.info(`Queued command ${command.commandId} (${type}) for device ${deviceSN}`);
  return command;
}

/**
 * Get the next pending command for a specific device.
 * Marks it as 'sent' so it won't be returned again.
 *
 * @param {string} deviceSN — the requesting device's serial number
 * @returns {Object|null} the command record, or null if queue is empty
 */
function dequeue(deviceSN) {
  const all = store.findAll(COLLECTION);

  // Find the first pending command for this device (or wildcard '*')
  const pending = all.find(
    (cmd) => cmd.status === 'pending' && (cmd.deviceSN === deviceSN || cmd.deviceSN === '*')
  );

  if (!pending) return null;

  // Mark as sent
  store.update(COLLECTION, pending.id, {
    status: 'sent',
    sentAt: new Date().toISOString(),
  });

  logger.info(`Dequeued command ${pending.commandId} (${pending.type}) for device ${deviceSN}`);
  return pending;
}

/**
 * Acknowledge a command result from the device.
 *
 * @param {number} commandId — the numeric command ID
 * @param {string} result — '0' = success, other = error
 */
function acknowledge(commandId, result) {
  const all = store.findAll(COLLECTION);
  const cmd = all.find((c) => c.commandId === parseInt(commandId, 10));

  if (!cmd) {
    logger.warn(`Acknowledge for unknown command ID: ${commandId}`);
    return null;
  }

  const updated = store.update(COLLECTION, cmd.id, {
    status: result === '0' || result === 0 ? 'acknowledged' : 'failed',
    acknowledgedAt: new Date().toISOString(),
    result: String(result),
  });

  logger.info(`Command ${commandId} acknowledged with result: ${result}`);
  return updated;
}

/**
 * Get all commands (optionally filtered by status or device).
 */
function getAll(filter = {}) {
  let all = store.findAll(COLLECTION);

  if (filter.status) {
    all = all.filter((c) => c.status === filter.status);
  }
  if (filter.deviceSN) {
    all = all.filter((c) => c.deviceSN === filter.deviceSN || c.deviceSN === '*');
  }

  return all;
}

/**
 * Get count of pending commands for a device.
 */
function pendingCount(deviceSN) {
  const all = store.findAll(COLLECTION);
  return all.filter(
    (c) => c.status === 'pending' && (c.deviceSN === deviceSN || c.deviceSN === '*')
  ).length;
}

/**
 * Remove completed/acknowledged commands older than a given age (cleanup).
 * @param {number} maxAgeMs — max age in milliseconds (default 24h)
 */
function cleanup(maxAgeMs = 24 * 60 * 60 * 1000) {
  const all = store.findAll(COLLECTION);
  const cutoff = Date.now() - maxAgeMs;
  const kept = all.filter((c) => {
    if (c.status === 'pending' || c.status === 'sent') return true;
    const ts = new Date(c.acknowledgedAt || c.createdAt).getTime();
    return ts > cutoff;
  });

  if (kept.length < all.length) {
    store.replaceAll(COLLECTION, kept);
    logger.info(`Cleaned up ${all.length - kept.length} old commands`);
  }
}

module.exports = {
  init,
  enqueue,
  dequeue,
  acknowledge,
  getAll,
  pendingCount,
  cleanup,
};
