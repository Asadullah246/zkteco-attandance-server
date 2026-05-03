const store = require('../storage/jsonStore');
const logger = require('../utils/logger').child('ATTENDANCE_API');

/**
 * Attendance Controller
 *
 * Provides read-only access to attendance logs pushed by the device.
 */

/**
 * GET /api/attendance — List attendance records with filters
 * Query params: from, to, pin, limit, offset
 */
function listAttendance(req, res) {
  try {
    let records = store.findAll('attendance');

    // Filter by date range
    const from = req.query.from;
    const to = req.query.to;
    if (from) {
      records = records.filter((r) => r.datetime >= from);
    }
    if (to) {
      // Include the full day
      const toEnd = to.length === 10 ? `${to} 23:59:59` : to;
      records = records.filter((r) => r.datetime <= toEnd);
    }

    // Filter by PIN
    const pin = req.query.pin;
    if (pin) {
      records = records.filter((r) => r.pin === pin.toString());
    }

    // Filter by device
    const deviceSN = req.query.deviceSN;
    if (deviceSN) {
      records = records.filter((r) => r.deviceSN === deviceSN);
    }

    // Sort by datetime descending (most recent first)
    records.sort((a, b) => (b.datetime || '').localeCompare(a.datetime || ''));

    // Pagination
    const total = records.length;
    const limit = parseInt(req.query.limit, 10) || 100;
    const offset = parseInt(req.query.offset, 10) || 0;
    const paged = records.slice(offset, offset + limit);

    res.json({
      success: true,
      total,
      limit,
      offset,
      count: paged.length,
      data: paged,
    });
  } catch (err) {
    logger.error('Failed to list attendance:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/attendance/today — Get today's attendance
 */
function todayAttendance(req, res) {
  try {
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    let records = store.findAll('attendance');
    records = records.filter((r) => r.datetime && r.datetime.startsWith(today));

    // Sort by datetime ascending
    records.sort((a, b) => (a.datetime || '').localeCompare(b.datetime || ''));

    res.json({
      success: true,
      date: today,
      count: records.length,
      data: records,
    });
  } catch (err) {
    logger.error('Failed to get today attendance:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/attendance/stats — Summary statistics
 */
function attendanceStats(req, res) {
  try {
    const all = store.findAll('attendance');
    const today = new Date().toISOString().split('T')[0];
    const todayRecords = all.filter((r) => r.datetime && r.datetime.startsWith(today));

    // Unique PINs today
    const uniquePins = new Set(todayRecords.map((r) => r.pin));

    // Last 7 days summary
    const last7 = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayRecords = all.filter((r) => r.datetime && r.datetime.startsWith(dateStr));
      last7.push({
        date: dateStr,
        total: dayRecords.length,
        uniqueUsers: new Set(dayRecords.map((r) => r.pin)).size,
      });
    }

    res.json({
      success: true,
      data: {
        totalRecords: all.length,
        todayRecords: todayRecords.length,
        todayUniqueUsers: uniquePins.size,
        last7Days: last7,
      },
    });
  } catch (err) {
    logger.error('Failed to get attendance stats:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/attendance/export — Export as CSV
 */
function exportAttendance(req, res) {
  try {
    let records = store.findAll('attendance');

    // Apply same filters as list
    const from = req.query.from;
    const to = req.query.to;
    const pin = req.query.pin;
    if (from) records = records.filter((r) => r.datetime >= from);
    if (to) records = records.filter((r) => r.datetime <= (to.length === 10 ? `${to} 23:59:59` : to));
    if (pin) records = records.filter((r) => r.pin === pin.toString());

    records.sort((a, b) => (a.datetime || '').localeCompare(b.datetime || ''));

    // Build CSV
    const header = 'PIN,DateTime,Status,Verify,DeviceSN,ReceivedAt';
    const rows = records.map(
      (r) => `${r.pin},"${r.datetime}",${r.statusLabel},${r.verifyLabel},${r.deviceSN},"${r.receivedAt}"`
    );

    const csv = [header, ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="attendance_export_${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csv);
  } catch (err) {
    logger.error('Failed to export attendance:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listAttendance, todayAttendance, attendanceStats, exportAttendance };
