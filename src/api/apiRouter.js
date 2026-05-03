const { Router } = require('express');
const usersController = require('./usersController');
const attendanceController = require('./attendanceController');
const devicesController = require('./devicesController');

const router = Router();

// ──────────────────────── Users ────────────────────────
router.get('/users', usersController.listUsers);
router.get('/users/:id', usersController.getUser);
router.post('/users', usersController.createUser);
router.put('/users/:id', usersController.updateUser);
router.delete('/users/:id', usersController.deleteUser);

// ──────────────────────── Attendance ────────────────────────
router.get('/attendance', attendanceController.listAttendance);
router.get('/attendance/today', attendanceController.todayAttendance);
router.get('/attendance/stats', attendanceController.attendanceStats);
router.get('/attendance/export', attendanceController.exportAttendance);

// ──────────────────────── Devices ────────────────────────
router.get('/devices', devicesController.listDevices);
router.get('/devices/raw-log', devicesController.getRawLog);
router.get('/devices/:sn/status', devicesController.getDeviceStatus);
router.post('/devices/:sn/reboot', devicesController.rebootDevice);
router.post('/devices/:sn/sync-time', devicesController.syncTime);
router.post('/devices/:sn/clear-log', devicesController.clearLog);
router.post('/devices/:sn/info', devicesController.requestInfo);

// ──────────────────────── Commands ────────────────────────
router.get('/commands', devicesController.listCommands);

// ──────────────────────── Health ────────────────────────
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    version: require('../../package.json').version,
  });
});

module.exports = router;
