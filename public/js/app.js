/**
 * ZKTeco Device Manager — Dashboard Frontend
 *
 * Single-page dashboard with sections: Dashboard, Users, Attendance, Devices, Live Feed
 * Communicates with the backend REST API (/api/*).
 */

// ══════════════════════════════════════════════════════════════
// State
// ══════════════════════════════════════════════════════════════

const state = {
  currentPage: 'dashboard',
  users: [],
  attendance: [],
  devices: [],
  stats: null,
  rawLog: [],
  commands: [],
  refreshInterval: null,
};

// ══════════════════════════════════════════════════════════════
// API Client
// ══════════════════════════════════════════════════════════════

const api = {
  async get(url) {
    const res = await fetch(url);
    return res.json();
  },
  async post(url, data) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },
  async put(url, data) {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.json();
  },
  async del(url) {
    const res = await fetch(url, { method: 'DELETE' });
    return res.json();
  },
};

// ══════════════════════════════════════════════════════════════
// Toast Notifications
// ══════════════════════════════════════════════════════════════

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span class="toast-message">${message}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
  `;

  container.appendChild(toast);

  // Auto-remove after 4 seconds
  setTimeout(() => {
    toast.style.animation = 'toastSlideOut 0.3s forwards';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ══════════════════════════════════════════════════════════════
// Navigation
// ══════════════════════════════════════════════════════════════

function navigateTo(page) {
  state.currentPage = page;

  // Update nav items
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.page === page);
  });

  // Show/hide page sections
  document.querySelectorAll('.page-section').forEach((el) => {
    el.classList.toggle('active', el.id === `page-${page}`);
  });

  // Load data for the page
  switch (page) {
    case 'dashboard': loadDashboard(); break;
    case 'users': loadUsers(); break;
    case 'attendance': loadAttendance(); break;
    case 'devices': loadDevices(); break;
    case 'live-feed': loadRawLog(); break;
  }
}

// ══════════════════════════════════════════════════════════════
// Dashboard Page
// ══════════════════════════════════════════════════════════════

async function loadDashboard() {
  try {
    const [statsRes, devicesRes, attendanceRes] = await Promise.all([
      api.get('/api/attendance/stats'),
      api.get('/api/devices'),
      api.get('/api/attendance?limit=10'),
    ]);

    if (statsRes.success) {
      state.stats = statsRes.data;
      renderDashboardStats(statsRes.data);
    }
    if (devicesRes.success) {
      state.devices = devicesRes.data;
      document.getElementById('stat-devices').textContent = devicesRes.data.length;
      document.getElementById('stat-devices-online').textContent =
        devicesRes.data.filter((d) => d.online).length + ' online';
    }
    if (attendanceRes.success) {
      renderRecentAttendance(attendanceRes.data);
    }
  } catch (err) {
    console.error('Dashboard load error:', err);
  }
}

function renderDashboardStats(stats) {
  document.getElementById('stat-total-records').textContent = stats.totalRecords.toLocaleString();
  document.getElementById('stat-today-records').textContent = stats.todayRecords;
  document.getElementById('stat-today-users').textContent = stats.todayUniqueUsers;
}

function renderRecentAttendance(records) {
  const tbody = document.getElementById('recent-attendance-body');
  if (!records.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:32px;">No attendance records yet</td></tr>`;
    return;
  }

  tbody.innerHTML = records.map((r) => `
    <tr>
      <td class="text-mono">${escHtml(r.pin)}</td>
      <td>${escHtml(r.datetime)}</td>
      <td><span class="badge ${r.status === 0 ? 'badge-success' : 'badge-info'}">${escHtml(r.statusLabel)}</span></td>
      <td>${escHtml(r.verifyLabel)}</td>
      <td class="text-mono text-muted">${escHtml(r.deviceSN)}</td>
    </tr>
  `).join('');
}

// ══════════════════════════════════════════════════════════════
// Users Page
// ══════════════════════════════════════════════════════════════

async function loadUsers(search = '') {
  try {
    const url = search ? `/api/users?q=${encodeURIComponent(search)}` : '/api/users';
    const res = await api.get(url);
    if (res.success) {
      state.users = res.data;
      renderUsersTable(res.data);
    }
  } catch (err) {
    console.error('Users load error:', err);
    showToast('Failed to load users', 'error');
  }
}

function renderUsersTable(users) {
  const tbody = document.getElementById('users-table-body');
  if (!users.length) {
    tbody.innerHTML = `
      <tr><td colspan="7">
        <div class="empty-state">
          <div class="empty-state-icon">👤</div>
          <div class="empty-state-text">No users found</div>
          <div class="empty-state-sub">Add a user using the button above</div>
        </div>
      </td></tr>`;
    return;
  }

  const privilegeLabels = { 0: 'User', 14: 'Admin' };

  tbody.innerHTML = users.map((u) => `
    <tr>
      <td class="text-mono" style="font-weight:600;">${escHtml(u.pin)}</td>
      <td style="color:var(--text-primary);font-weight:500;">${escHtml(u.name)}</td>
      <td><span class="badge badge-accent">${privilegeLabels[u.privilege] || 'User'}</span></td>
      <td class="text-mono">${escHtml(u.cardNumber || '—')}</td>
      <td>${escHtml(u.group || '1')}</td>
      <td class="text-muted">${formatDate(u.createdAt)}</td>
      <td>
        <div class="flex gap-2">
          <button class="btn btn-sm btn-secondary btn-icon" onclick="openEditUserModal('${u.id}')" title="Edit">✎</button>
          <button class="btn btn-sm btn-danger btn-icon" onclick="confirmDeleteUser('${u.id}', '${escHtml(u.name)}')" title="Delete">✕</button>
        </div>
      </td>
    </tr>
  `).join('');

  document.getElementById('users-count').textContent = users.length;
}

function openAddUserModal() {
  document.getElementById('user-modal-title').textContent = 'Add New User';
  document.getElementById('user-form').reset();
  document.getElementById('user-form-id').value = '';
  document.getElementById('user-pin').disabled = false;
  openModal('user-modal');
}

function openEditUserModal(id) {
  const user = state.users.find((u) => u.id === id);
  if (!user) return;

  document.getElementById('user-modal-title').textContent = 'Edit User';
  document.getElementById('user-form-id').value = user.id;
  document.getElementById('user-pin').value = user.pin;
  document.getElementById('user-pin').disabled = true;
  document.getElementById('user-name').value = user.name;
  document.getElementById('user-privilege').value = user.privilege || 0;
  document.getElementById('user-password').value = user.password || '';
  document.getElementById('user-card').value = user.cardNumber || '';
  document.getElementById('user-group').value = user.group || '1';

  openModal('user-modal');
}

async function submitUserForm(event) {
  event.preventDefault();

  const id = document.getElementById('user-form-id').value;
  const data = {
    pin: document.getElementById('user-pin').value.trim(),
    name: document.getElementById('user-name').value.trim(),
    privilege: parseInt(document.getElementById('user-privilege').value, 10),
    password: document.getElementById('user-password').value,
    cardNumber: document.getElementById('user-card').value.trim(),
    group: document.getElementById('user-group').value.trim() || '1',
  };

  if (!data.pin || !data.name) {
    showToast('PIN and Name are required', 'warning');
    return;
  }

  try {
    let res;
    if (id) {
      res = await api.put(`/api/users/${id}`, data);
    } else {
      res = await api.post('/api/users', data);
    }

    if (res.success) {
      showToast(res.message || (id ? 'User updated' : 'User created'), 'success');
      closeModal('user-modal');
      loadUsers();
    } else {
      showToast(res.error || 'Operation failed', 'error');
    }
  } catch (err) {
    showToast('Network error', 'error');
  }
}

async function confirmDeleteUser(id, name) {
  if (!confirm(`Delete user "${name}" (PIN: ${id})?\n\nThis will also queue a delete command for the device.`)) return;

  try {
    const res = await api.del(`/api/users/${id}`);
    if (res.success) {
      showToast(res.message || 'User deleted', 'success');
      loadUsers();
    } else {
      showToast(res.error || 'Delete failed', 'error');
    }
  } catch (err) {
    showToast('Network error', 'error');
  }
}

// ══════════════════════════════════════════════════════════════
// Attendance Page
// ══════════════════════════════════════════════════════════════

async function loadAttendance() {
  try {
    const from = document.getElementById('att-from')?.value || '';
    const to = document.getElementById('att-to')?.value || '';
    const pin = document.getElementById('att-pin')?.value || '';

    let url = '/api/attendance?limit=200';
    if (from) url += `&from=${from}`;
    if (to) url += `&to=${to}`;
    if (pin) url += `&pin=${pin}`;

    const res = await api.get(url);
    if (res.success) {
      state.attendance = res.data;
      renderAttendanceTable(res.data, res.total);
    }
  } catch (err) {
    console.error('Attendance load error:', err);
    showToast('Failed to load attendance', 'error');
  }
}

function renderAttendanceTable(records, total) {
  const tbody = document.getElementById('attendance-table-body');
  document.getElementById('attendance-count').textContent = `${records.length} of ${total || records.length}`;

  if (!records.length) {
    tbody.innerHTML = `
      <tr><td colspan="6">
        <div class="empty-state">
          <div class="empty-state-icon">📋</div>
          <div class="empty-state-text">No attendance records</div>
          <div class="empty-state-sub">Records will appear as people punch on the device</div>
        </div>
      </td></tr>`;
    return;
  }

  tbody.innerHTML = records.map((r) => `
    <tr>
      <td class="text-mono" style="font-weight:600;">${escHtml(r.pin)}</td>
      <td>${escHtml(r.datetime)}</td>
      <td><span class="badge ${r.status === 0 ? 'badge-success' : r.status === 1 ? 'badge-info' : 'badge-warning'}">${escHtml(r.statusLabel)}</span></td>
      <td>${escHtml(r.verifyLabel)}</td>
      <td class="text-mono text-muted">${escHtml(r.deviceSN)}</td>
      <td class="text-muted">${formatTime(r.receivedAt)}</td>
    </tr>
  `).join('');
}

function exportAttendance() {
  const from = document.getElementById('att-from')?.value || '';
  const to = document.getElementById('att-to')?.value || '';
  const pin = document.getElementById('att-pin')?.value || '';

  let url = '/api/attendance/export?';
  if (from) url += `from=${from}&`;
  if (to) url += `to=${to}&`;
  if (pin) url += `pin=${pin}&`;

  window.open(url, '_blank');
}

// ══════════════════════════════════════════════════════════════
// Devices Page
// ══════════════════════════════════════════════════════════════

async function loadDevices() {
  try {
    const [devicesRes, commandsRes] = await Promise.all([
      api.get('/api/devices'),
      api.get('/api/commands'),
    ]);

    if (devicesRes.success) {
      state.devices = devicesRes.data;
      renderDeviceCards(devicesRes.data);
    }
    if (commandsRes.success) {
      state.commands = commandsRes.data;
      renderCommandsTable(commandsRes.data);
    }
  } catch (err) {
    console.error('Devices load error:', err);
  }
}

function renderDeviceCards(devices) {
  const grid = document.getElementById('device-grid');

  if (!devices.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <div class="empty-state-icon">📡</div>
        <div class="empty-state-text">No devices connected yet</div>
        <div class="empty-state-sub">Configure your ZKTeco device's ADMS/Cloud Server to point to this server</div>
      </div>`;
    return;
  }

  grid.innerHTML = devices.map((d) => `
    <div class="device-card">
      <div class="device-card-header">
        <div>
          <div class="device-name">
            <span class="status-dot ${d.online ? 'online' : 'offline'}"></span>
            Device ${escHtml(d.serialNumber)}
          </div>
          <div class="device-sn">SN: ${escHtml(d.serialNumber)}</div>
        </div>
        <span class="badge ${d.online ? 'badge-success' : 'badge-danger'}">${d.online ? 'Online' : 'Offline'}</span>
      </div>
      <div class="device-info">
        <div class="device-info-item">
          <span class="label">IP Address</span><br>
          <span class="value text-mono">${escHtml(d.ip || '—')}</span>
        </div>
        <div class="device-info-item">
          <span class="label">Last Seen</span><br>
          <span class="value">${formatTime(d.lastSeen)}</span>
        </div>
        <div class="device-info-item">
          <span class="label">First Seen</span><br>
          <span class="value">${formatTime(d.firstSeen)}</span>
        </div>
        <div class="device-info-item">
          <span class="label">Pending Commands</span><br>
          <span class="value">${d.pendingCommands || 0}</span>
        </div>
      </div>
      <div class="device-actions">
        <button class="btn btn-sm btn-secondary" onclick="deviceAction('${d.serialNumber}', 'sync-time')">🕐 Sync Time</button>
        <button class="btn btn-sm btn-secondary" onclick="deviceAction('${d.serialNumber}', 'info')">ℹ Info</button>
        <button class="btn btn-sm btn-danger" onclick="deviceAction('${d.serialNumber}', 'reboot')">⟳ Reboot</button>
      </div>
    </div>
  `).join('');
}

async function deviceAction(sn, action) {
  if (action === 'reboot' && !confirm(`Reboot device ${sn}?`)) return;

  try {
    const res = await api.post(`/api/devices/${sn}/${action}`);
    if (res.success) {
      showToast(res.message || `Command queued for ${sn}`, 'success');
      loadDevices();
    } else {
      showToast(res.error || 'Command failed', 'error');
    }
  } catch (err) {
    showToast('Network error', 'error');
  }
}

function renderCommandsTable(commands) {
  const tbody = document.getElementById('commands-table-body');
  if (!commands.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:24px;">No commands in queue</td></tr>`;
    return;
  }

  const statusBadge = (s) => {
    const map = { pending: 'badge-warning', sent: 'badge-info', acknowledged: 'badge-success', failed: 'badge-danger' };
    return `<span class="badge ${map[s] || 'badge-info'}">${s}</span>`;
  };

  tbody.innerHTML = commands.slice(0, 50).map((c) => `
    <tr>
      <td class="text-mono">${c.commandId}</td>
      <td class="text-mono text-muted">${escHtml(c.deviceSN)}</td>
      <td>${escHtml(c.type)}</td>
      <td>${statusBadge(c.status)}</td>
      <td class="text-muted">${formatTime(c.createdAt)}</td>
      <td class="text-muted">${c.result !== null ? c.result : '—'}</td>
    </tr>
  `).join('');
}

// ══════════════════════════════════════════════════════════════
// Live Feed Page
// ══════════════════════════════════════════════════════════════

async function loadRawLog() {
  try {
    const res = await api.get('/api/devices/raw-log?limit=100');
    if (res.success) {
      state.rawLog = res.data;
      renderRawLog(res.data);
    }
  } catch (err) {
    console.error('Raw log load error:', err);
  }
}

function renderRawLog(entries) {
  const feed = document.getElementById('live-feed-content');
  if (!entries.length) {
    feed.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📡</div><div class="empty-state-text">No ADMS data yet</div><div class="empty-state-sub">Data will appear when a device connects and sends data</div></div>`;
    return;
  }

  feed.innerHTML = entries.map((e) => `
    <div class="feed-entry">
      <span class="feed-time">${formatTimeShort(e.timestamp)}</span>
      <span class="feed-direction ${e.direction === 'IN' ? 'in' : 'out'}">${e.direction === 'IN' ? '→' : '←'}</span>
      <span class="feed-sn">${escHtml(e.deviceSN)}</span>
      <span class="feed-method">${escHtml(e.method)}</span>
      <span class="feed-body">${escHtml(e.url)}${e.body ? ' | ' + escHtml(e.body.substring(0, 200)) : ''}</span>
    </div>
  `).join('');
}

// ══════════════════════════════════════════════════════════════
// Modal Helpers
// ══════════════════════════════════════════════════════════════

function openModal(id) {
  document.getElementById(id).classList.add('active');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}

// ══════════════════════════════════════════════════════════════
// Utility Functions
// ══════════════════════════════════════════════════════════════

function escHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return iso; }
}

function formatTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

function formatTimeShort(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  } catch { return iso; }
}

// ══════════════════════════════════════════════════════════════
// Initialization
// ══════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  // Navigation click handlers
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.addEventListener('click', () => navigateTo(el.dataset.page));
  });

  // User form submit
  document.getElementById('user-form').addEventListener('submit', submitUserForm);

  // Attendance filter handlers
  document.getElementById('att-filter-btn')?.addEventListener('click', loadAttendance);
  document.getElementById('att-export-btn')?.addEventListener('click', exportAttendance);

  // User search
  let searchTimer;
  document.getElementById('user-search')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadUsers(e.target.value), 300);
  });

  // Modal close on overlay click
  document.querySelectorAll('.modal-overlay').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target === el) el.classList.remove('active');
    });
  });

  // Start on dashboard
  navigateTo('dashboard');

  // Auto-refresh every 15 seconds
  state.refreshInterval = setInterval(() => {
    switch (state.currentPage) {
      case 'dashboard': loadDashboard(); break;
      case 'live-feed': loadRawLog(); break;
      case 'devices': loadDevices(); break;
    }
  }, 15000);
});
