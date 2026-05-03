const { v4: uuidv4 } = require('uuid');
const store = require('../storage/jsonStore');
const commandQueue = require('../adms/commandQueue');
const logger = require('../utils/logger').child('USERS_API');

/**
 * Users Controller
 *
 * Manages user records and queues ADMS commands to sync
 * user changes to connected devices.
 */

/**
 * GET /api/users — List all users with optional search
 */
function listUsers(req, res) {
  try {
    let users = store.findAll('users');

    // Optional search by name or PIN
    const search = req.query.search || req.query.q || '';
    if (search) {
      const q = search.toLowerCase();
      users = users.filter(
        (u) =>
          (u.name && u.name.toLowerCase().includes(q)) ||
          (u.pin && u.pin.toString().includes(q)) ||
          (u.cardNumber && u.cardNumber.includes(q))
      );
    }

    // Sort by PIN ascending
    users.sort((a, b) => parseInt(a.pin, 10) - parseInt(b.pin, 10));

    res.json({ success: true, count: users.length, data: users });
  } catch (err) {
    logger.error('Failed to list users:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * GET /api/users/:id — Get single user
 */
function getUser(req, res) {
  try {
    const user = store.findById('users', req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    res.json({ success: true, data: user });
  } catch (err) {
    logger.error('Failed to get user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/users — Add a new user
 * Body: { pin, name, privilege?, password?, cardNumber?, group?, deviceSN? }
 */
function createUser(req, res) {
  try {
    const { pin, name, privilege, password, cardNumber, group, deviceSN } = req.body;

    if (!pin) {
      return res.status(400).json({ success: false, error: 'PIN is required' });
    }
    if (!name) {
      return res.status(400).json({ success: false, error: 'Name is required' });
    }

    // Check for duplicate PIN
    const existing = store.findById('users', pin.toString());
    if (existing) {
      return res.status(409).json({ success: false, error: `User with PIN ${pin} already exists` });
    }

    const user = {
      id: pin.toString(),
      pin: pin.toString(),
      name: name.trim(),
      privilege: parseInt(privilege, 10) || 0,
      password: password || '',
      cardNumber: cardNumber || '',
      group: group || '1',
    };

    store.create('users', user);

    // Queue command to add user on the device
    const targetDevice = deviceSN || '*';
    commandQueue.enqueue(targetDevice, 'addUser', user);

    logger.info(`Created user: PIN=${user.pin}, Name=${user.name}`);
    res.status(201).json({ success: true, data: user, message: 'User created. Command queued for device sync.' });
  } catch (err) {
    logger.error('Failed to create user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * PUT /api/users/:id — Update a user
 */
function updateUser(req, res) {
  try {
    const id = req.params.id;
    const existing = store.findById('users', id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const { name, privilege, password, cardNumber, group, deviceSN } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (privilege !== undefined) updates.privilege = parseInt(privilege, 10) || 0;
    if (password !== undefined) updates.password = password;
    if (cardNumber !== undefined) updates.cardNumber = cardNumber;
    if (group !== undefined) updates.group = group;

    const updated = store.update('users', id, updates);

    // Queue update command
    const targetDevice = deviceSN || '*';
    commandQueue.enqueue(targetDevice, 'updateUser', { ...existing, ...updates });

    logger.info(`Updated user: PIN=${id}`);
    res.json({ success: true, data: updated, message: 'User updated. Command queued for device sync.' });
  } catch (err) {
    logger.error('Failed to update user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * DELETE /api/users/:id — Delete a user
 */
function deleteUser(req, res) {
  try {
    const id = req.params.id;
    const existing = store.findById('users', id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const deviceSN = req.query.deviceSN || '*';

    store.remove('users', id);

    // Queue delete command
    commandQueue.enqueue(deviceSN, 'deleteUser', { pin: existing.pin });

    logger.info(`Deleted user: PIN=${id}`);
    res.json({ success: true, message: `User ${id} deleted. Command queued for device sync.` });
  } catch (err) {
    logger.error('Failed to delete user:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = { listUsers, getUser, createUser, updateUser, deleteUser };
