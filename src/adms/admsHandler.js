const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger').child('ADMS');

/**
 * ADMS Protocol Handler
 *
 * Parses incoming data from ZKTeco devices (ADMS push protocol)
 * and formats outgoing configuration / command responses.
 *
 * Protocol reference:
 *   - Handshake:   GET  /iclock/cdata?SN=xxx&options=all
 *   - Data push:   POST /iclock/cdata?SN=xxx&table=ATTLOG|OPERLOG|...
 *   - Cmd poll:    GET  /iclock/getrequest?SN=xxx
 *   - Cmd result:  POST /iclock/devicecmd?SN=xxx
 */

// ──────────────────────── Verify type mapping ────────────────────────

const VERIFY_TYPES = {
  0: 'Password',
  1: 'Fingerprint',
  2: 'Card',
  3: 'Password+Fingerprint',
  4: 'Password+Card',
  5: 'Fingerprint+Card',
  6: 'All',
  7: 'Face',
  9: 'Face',
};

const STATUS_TYPES = {
  0: 'Check-In',
  1: 'Check-Out',
  2: 'Break-Out',
  3: 'Break-In',
  4: 'OT-In',
  5: 'OT-Out',
};

// ──────────────────────── Handshake ────────────────────────

/**
 * Generate the ADMS handshake response sent when a device first connects.
 * The device sends GET /iclock/cdata?SN=xxx&options=all
 *
 * @param {string} serialNumber — device serial
 * @param {Object} opts — { pollInterval, errorDelay, realtime }
 * @returns {string} configuration text
 */
function buildHandshakeResponse(serialNumber, opts = {}) {
  const {
    pollInterval = 10,
    errorDelay = 30,
    realtime = true,
  } = opts;

  // The response tells the device how to behave
  return [
    `GET OPTION FROM: ${serialNumber}`,
    `ATTLOGStamp=None`,
    `OPERLOGStamp=None`,
    `ATTPHOTOStamp=None`,
    `ErrorDelay=${errorDelay}`,
    `Delay=${pollInterval}`,
    `TransTimes=00:00;14:05`,
    `TransInterval=1`,
    `TransFlag=TransData AttLog OpLog AttPhoto EnrollUser EnrollFP UserPic`,
    `Realtime=${realtime ? 1 : 0}`,
    `Encrypt=0`,
    `ServerVer=2.4.1`,
    `PushProtVer=2.4.1`,
  ].join('\n');
}

// ──────────────────────── Attendance log parsing ────────────────────────

/**
 * Parse the body of a POST to /iclock/cdata?table=ATTLOG
 *
 * Body format (tab-separated, one record per line):
 *   PIN\tDateTime\tStatus\tVerify\tWorkCode\tReserved1\tReserved2
 *
 * Example:
 *   1\t2026-05-03 08:00:00\t0\t1\t\t0\t0
 *
 * @param {string} body — raw request body
 * @param {string} serialNumber — device serial
 * @returns {Array<Object>} parsed attendance records
 */
function parseAttendanceLogs(body, serialNumber) {
  if (!body || !body.trim()) return [];

  const records = [];
  const lines = body.trim().split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parts = trimmed.split('\t');
    if (parts.length < 2) {
      logger.warn(`Skipping malformed ATTLOG line: ${trimmed}`);
      continue;
    }

    const [pin, datetime, status, verify, workCode, reserved1, reserved2] = parts;

    records.push({
      id: uuidv4(),
      pin: pin?.trim() || '',
      datetime: datetime?.trim() || '',
      status: parseInt(status, 10) || 0,
      statusLabel: STATUS_TYPES[parseInt(status, 10)] || `Unknown(${status})`,
      verify: parseInt(verify, 10) || 0,
      verifyLabel: VERIFY_TYPES[parseInt(verify, 10)] || `Unknown(${verify})`,
      workCode: workCode?.trim() || '',
      reserved1: reserved1?.trim() || '',
      reserved2: reserved2?.trim() || '',
      deviceSN: serialNumber,
      receivedAt: new Date().toISOString(),
    });
  }

  logger.info(`Parsed ${records.length} attendance record(s) from device ${serialNumber}`);
  return records;
}

// ──────────────────────── Operation log parsing ────────────────────────

/**
 * Parse operation log data from the device.
 * Operation logs track admin actions on the device (add user, delete user, etc.)
 *
 * @param {string} body — raw body
 * @param {string} serialNumber — device serial
 * @returns {Array<Object>}
 */
function parseOperationLogs(body, serialNumber) {
  if (!body || !body.trim()) return [];

  const records = [];
  const lines = body.trim().split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    records.push({
      id: uuidv4(),
      raw: trimmed,
      deviceSN: serialNumber,
      receivedAt: new Date().toISOString(),
    });
  }

  logger.info(`Parsed ${records.length} operation log(s) from device ${serialNumber}`);
  return records;
}

// ──────────────────────── User info parsing ────────────────────────

/**
 * Parse user info pushed from device (if the device syncs user data).
 *
 * Format: PIN=X\tName=Y\tPri=Z\tPasswd=W\tCard=C\tGrp=G\tTZ=T
 *
 * @param {string} body
 * @param {string} serialNumber
 * @returns {Array<Object>}
 */
function parseUserInfo(body, serialNumber) {
  if (!body || !body.trim()) return [];

  const users = [];
  const lines = body.trim().split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const fields = {};
    const parts = trimmed.split('\t');
    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx > 0) {
        const key = part.substring(0, eqIdx).trim();
        const value = part.substring(eqIdx + 1).trim();
        fields[key] = value;
      }
    }

    if (fields.PIN) {
      users.push({
        id: fields.PIN,
        pin: fields.PIN,
        name: fields.Name || '',
        privilege: parseInt(fields.Pri, 10) || 0,
        password: fields.Passwd || '',
        cardNumber: fields.Card || '',
        group: fields.Grp || '1',
        timezone: fields.TZ || '',
        deviceSN: serialNumber,
        syncedAt: new Date().toISOString(),
      });
    }
  }

  logger.info(`Parsed ${users.length} user record(s) from device ${serialNumber}`);
  return users;
}

// ──────────────────────── Command formatting ────────────────────────

/**
 * Format an "add/update user" command for the device.
 *
 * @param {number} commandId — unique command ID
 * @param {Object} user — { pin, name, privilege, password, cardNumber, group }
 * @returns {string} formatted ADMS command
 */
function formatUserCommand(commandId, user) {
  const parts = [
    `PIN=${user.pin}`,
    `Name=${user.name || ''}`,
    `Pri=${user.privilege || 0}`,
    `Passwd=${user.password || ''}`,
    `Card=${user.cardNumber || ''}`,
    `Grp=${user.group || 1}`,
    `TZ=0000000000000000`,
  ];
  return `C:${commandId}:DATA UPDATE USERINFO ${parts.join('\t')}`;
}

/**
 * Format a "delete user" command for the device.
 */
function formatDeleteUserCommand(commandId, pin) {
  return `C:${commandId}:DATA DELETE USERINFO PIN=${pin}`;
}

/**
 * Format a "reboot" command for the device.
 */
function formatRebootCommand(commandId) {
  return `C:${commandId}:REBOOT`;
}

/**
 * Format a "clear log" command.
 */
function formatClearLogCommand(commandId) {
  return `C:${commandId}:CLEAR LOG`;
}

/**
 * Format a "sync time" command.
 */
function formatSyncTimeCommand(commandId) {
  return `C:${commandId}:CHECK`;
}

/**
 * Format a "get device info" command.
 */
function formatInfoCommand(commandId) {
  return `C:${commandId}:INFO`;
}

module.exports = {
  VERIFY_TYPES,
  STATUS_TYPES,
  buildHandshakeResponse,
  parseAttendanceLogs,
  parseOperationLogs,
  parseUserInfo,
  formatUserCommand,
  formatDeleteUserCommand,
  formatRebootCommand,
  formatClearLogCommand,
  formatSyncTimeCommand,
  formatInfoCommand,
};
