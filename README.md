# ZKTeco Device Manager

A Node.js/Express application that acts as an **ADMS (Automatic Data Master Server)** for ZKTeco attendance devices. It receives attendance data via the Push Protocol and provides a web-based dashboard for device and user management.

## Features

- **ADMS Protocol Server** — Receives attendance data pushed from ZKTeco devices
- **User Management** — Add, edit, delete users on connected devices via web UI
- **Attendance Logs** — View, filter, and export attendance records
- **Device Management** — Monitor connected devices, send commands (reboot, sync, etc.)
- **Live Feed** — Debug view showing raw ADMS protocol data
- **JSON Storage** — Simple file-based storage (easily replaceable with a database)

## Quick Start

```bash
# Install dependencies
npm install

# Start the server
npm start

# Or with auto-restart on file changes (development)
npm run dev
```

Then open `http://localhost:1020` in your browser.

## Device Configuration

Configure your ZKTeco device to push data to this server:

1. On the device: **Menu → Comm → Cloud Server / ADMS**
2. Set **Server Address** to this PC's IP (e.g., `192.168.1.100`)
3. Set **Server Port** to `1020`
4. Enable the ADMS/Cloud Server function
5. Save and the device will auto-connect

> **Note:** If you were using BioTime on port 1020, stop BioTime first. Since the device is already configured for port 1020, it will auto-connect to our server without any changes.

## Environment Variables

See `.env.example` for all available options:

| Variable | Description | Default |
|---|---|---|
| `PORT` | Server port | `1020` |
| `DATA_DIR` | JSON data directory | `./data` |
| `LOG_LEVEL` | Log verbosity | `info` |
| `DEVICE_POLL_INTERVAL` | Device command poll interval (seconds) | `10` |

## API Endpoints

### ADMS Protocol (Device Communication)
- `GET /iclock/cdata` — Device handshake
- `POST /iclock/cdata` — Device data push (attendance, users)
- `GET /iclock/getrequest` — Device command polling
- `POST /iclock/devicecmd` — Device command results

### REST API (Web Dashboard)
- `GET /api/users` — List users
- `POST /api/users` — Create user
- `PUT /api/users/:id` — Update user
- `DELETE /api/users/:id` — Delete user
- `GET /api/attendance` — List attendance (supports ?from, ?to, ?pin filters)
- `GET /api/attendance/today` — Today's attendance
- `GET /api/attendance/stats` — Statistics
- `GET /api/attendance/export` — CSV export
- `GET /api/devices` — List devices
- `POST /api/devices/:sn/reboot` — Reboot device
- `POST /api/devices/:sn/sync-time` — Sync time
- `GET /api/devices/raw-log` — Raw ADMS data
- `GET /api/health` — Health check

## Project Structure

```
bio-device-manage/
├── src/
│   ├── server.js            # Express entry point
│   ├── config.js            # Configuration
│   ├── adms/                # ADMS protocol handling
│   │   ├── admsRouter.js    # Protocol endpoints
│   │   ├── admsHandler.js   # Data parsing/formatting
│   │   └── commandQueue.js  # Device command queue
│   ├── api/                 # REST API
│   │   ├── apiRouter.js     # Route definitions
│   │   ├── usersController.js
│   │   ├── attendanceController.js
│   │   └── devicesController.js
│   ├── storage/
│   │   └── jsonStore.js     # JSON file storage
│   └── utils/
│       └── logger.js        # Logger
├── public/                  # Web dashboard (HTML/CSS/JS)
├── data/                    # Auto-created JSON storage
└── .env                     # Configuration
```

## License

ISC
