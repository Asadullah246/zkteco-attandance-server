const store = require('../storage/jsonStore');
const commandQueue = require('../adms/commandQueue');
const logger = require('../utils/logger').child('DEVICES_API');

/** Reference to the ADMS router's connected devices map — set at boot time */
let _getConnectedDevices = () => new Map();
let _getRawDataLog = () => [];

function setAdmsRouter(admsRouter) {
  _getConnectedDevices = admsRouter.getConnectedDevices;
  _getRawDataLog = admsRouter.getRawDataLog;
}

/**
 * GET /api/devices — List all known devices
 */
function listDevices(req, res) {
  try {
    const stored = store.findAll('devices');
    const live = _getConnectedDevices();

    // Enrich stored records with live connection status
    const devices = stored.map((d) => {
      const liveInfo = live.get(d.serialNumber);
      return {
        ...d,
        online: !!liveInfo,
        lastSeen: liveInfo?.lastSeen || d.lastSeen,
        pendingCommands: commandQueue.pendingCount(d.serialNumber),
      };
    });

    res.json({ success: true, count: devices.length, data: devices });
  } catch (err) {
    logger.error('Failed to list devices:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/devices/:sn/status — Get single device status
 */
function getDeviceStatus(req, res) {
  try {
    const sn = req.params.sn;
    const stored = store.findById('devices', sn);
    const live = _getConnectedDevices();
    const liveInfo = live.get(sn);

    if (!stored && !liveInfo) {
      return res.status(404).json({ success: false, error: 'Device not found' });
    }

    res.json({
      success: true,
      data: {
        ...(stored || {}),
        online: !!liveInfo,
        lastSeen: liveInfo?.lastSeen || stored?.lastSeen,
        pendingCommands: commandQueue.pendingCount(sn),
        commands: commandQueue.getAll({ deviceSN: sn }),
      },
    });
  } catch (err) {
    logger.error('Failed to get device status:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/devices/:sn/reboot — Queue reboot command
 */
function rebootDevice(req, res) {
  try {
    const sn = req.params.sn;
    const cmd = commandQueue.enqueue(sn, 'reboot');
    logger.info(`Reboot command queued for device ${sn}`);
    res.json({ success: true, data: cmd, message: 'Reboot command queued.' });
  } catch (err) {
    logger.error('Failed to queue reboot:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/devices/:sn/sync-time — Queue time sync command
 */
function syncTime(req, res) {
  try {
    const sn = req.params.sn;
    const cmd = commandQueue.enqueue(sn, 'syncTime');
    res.json({ success: true, data: cmd, message: 'Time sync command queued.' });
  } catch (err) {
    logger.error('Failed to queue time sync:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/devices/:sn/clear-log — Queue clear attendance log command
 */
function clearLog(req, res) {
  try {
    const sn = req.params.sn;
    const cmd = commandQueue.enqueue(sn, 'clearLog');
    res.json({ success: true, data: cmd, message: 'Clear log command queued.' });
  } catch (err) {
    logger.error('Failed to queue clear log:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/devices/:sn/info — Queue info request command
 */
function requestInfo(req, res) {
  try {
    const sn = req.params.sn;
    const cmd = commandQueue.enqueue(sn, 'info');
    res.json({ success: true, data: cmd, message: 'Info request command queued.' });
  } catch (err) {
    logger.error('Failed to queue info request:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/devices/raw-log — Get raw ADMS data log for debugging
 */
function getRawLog(req, res) {
  try {
    const log = _getRawDataLog();
    const limit = parseInt(req.query.limit, 10) || 50;
    res.json({ success: true, count: log.length, data: log.slice(0, limit) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/commands — Get command queue
 */
function listCommands(req, res) {
  try {
    const status = req.query.status;
    const deviceSN = req.query.deviceSN;
    const commands = commandQueue.getAll({ status, deviceSN });
    // Sort by createdAt descending
    commands.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    res.json({ success: true, count: commands.length, data: commands });
  } catch (err) {
    logger.error('Failed to list commands:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = {
  setAdmsRouter,
  listDevices,
  getDeviceStatus,
  rebootDevice,
  syncTime,
  clearLog,
  requestInfo,
  getRawLog,
  listCommands,
};
