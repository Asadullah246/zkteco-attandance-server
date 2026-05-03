ZKTeco Device Manager — Node.js/Express Backend
A Node.js/Express application that acts as a lightweight ADMS (Automatic Data Master Server) to communicate with ZKTeco attendance devices using the Push Protocol. Includes a web-based management interface for user CRUD operations, attendance log viewing, and device monitoring.

Answers to Your Questions
1. Push vs Pull — Which is Better?
Push (ADMS) is the correct choice. Here's a comparison:

Feature	Push Protocol (ADMS) ✅	Pull Protocol (SDK/Socket)
Connection	Device → Server (device initiates)	Server → Device (server initiates)
Real-time	Event-driven, instant delivery	Requires constant polling
Scalability	High — handles many devices easily	Low — poll-heavy, one connection per device
Network	Works through firewalls, NAT, internet	Requires direct LAN access to device IP
Device Static IP	Not needed	Required
Complexity	Medium (HTTP server)	High (proprietary binary TCP/UDP protocol)
Reliability	Device retries if server doesn't respond	App must handle reconnection logic
2. What Does BioTime / ZKTeco's Own Apps Use?
BioTime uses the ADMS Push Protocol. This is exactly what we'll implement:

The device is configured with the server's IP and port
The device makes HTTP POST/GET requests to endpoints like /iclock/cdata
The server responds with commands (sync users, update settings, etc.)
Communication is bi-directional via HTTP request-response cycles
3. Replacing BioTime — Do You Need to Change Device Settings?
IMPORTANT

Short answer: You may NOT need to change anything on the device if you run your server on the SAME port (1020) that BioTime was using.

The device is currently configured to push data to 127.0.0.1:1020 (your BioTime instance). Here's what matters:

If our app runs on the same IP and port (1020): The device will automatically connect to our app instead — no device changes needed. Our app just needs to implement the same ADMS protocol endpoints (/iclock/cdata, /iclock/getrequest, etc.).

If our app runs on a DIFFERENT port: You'll need to update the device's ADMS/Cloud Server settings:

Device Menu → Comm → Cloud Server / ADMS
Change the Server Address and Port to match our new app
However, 127.0.0.1 means BioTime is running on the same PC — the device is likely configured to point to the PC's actual LAN IP (e.g., 192.168.x.x:1020), not 127.0.0.1. The 127.0.0.1:1020 is just how you access BioTime from the same PC.

WARNING

Before stopping BioTime, check the device's ADMS settings to note the exact Server Address and Port configured. Then configure our app to use the same port, OR update the device settings.

Architecture Overview
Admin Browser
Our Node.js Server (Same LAN)
ZKTeco Device
HTTP PushAttendance logsUser sync requests
HTTP ResponseCommands (add/delete user)
Attendance Terminal(Fingerprint/Face)
ADMS Protocol Handler/iclock/* endpoints
Web UI(HTML/CSS/JS)
REST API/api/* endpoints
JSON File Storage(data/*.json)
Web Dashboard
How ADMS Communication Works (Simplified)
Device boots → connects to our server at the configured IP:Port
Device sends heartbeat → GET /iclock/cdata?SN=xxx&options=all (handshake)
Server responds with configuration commands (sync interval, etc.)
When someone punches → Device POSTs to /iclock/cdata?SN=xxx&table=ATTLOG
Device polls for commands → GET /iclock/getrequest?SN=xxx
We queue commands (add user, delete user, etc.) → device picks them up on next poll
Proposed Changes
Project Structure
bio-device-manage/
├── src/
│   ├── server.js                    # Entry point — Express app bootstrap
│   ├── config.js                    # Centralized configuration
│   ├── adms/
│   │   ├── admsRouter.js            # ADMS protocol routes (/iclock/*)
│   │   ├── admsHandler.js           # ADMS request parsing & response logic
│   │   └── commandQueue.js          # Queued commands for devices
│   ├── api/
│   │   ├── apiRouter.js             # REST API routes (/api/*)
│   │   ├── usersController.js       # User CRUD operations
│   │   ├── attendanceController.js  # Attendance log queries
│   │   └── devicesController.js     # Device status & management
│   ├── storage/
│   │   └── jsonStore.js             # JSON file read/write utility
│   └── utils/
│       └── logger.js                # Simple logging utility
├── public/
│   ├── index.html                   # Main dashboard page
│   ├── css/
│   │   └── styles.css               # Dashboard styles
│   └── js/
│       └── app.js                   # Frontend JavaScript
├── data/                            # Auto-created data directory
│   ├── users.json                   # Enrolled users
│   ├── attendance.json              # Attendance logs
│   ├── devices.json                 # Connected device registry
│   └── command_queue.json           # Pending commands for devices
├── .env.example
├── .env
├── .gitignore
├── package.json
└── README.md
ADMS Protocol Layer
[NEW] 
admsRouter.js
Implements the ZKTeco ADMS protocol endpoints. These are the URLs the device expects to communicate with:

Method	Endpoint	Purpose
GET/POST	/iclock/cdata	Device handshake + attendance data push
GET	/iclock/getrequest	Device polls for pending commands
Handshake flow: When the device first connects, it sends a GET to /iclock/cdata with options=all. Server responds with device configuration (timezone, sync interval, log flags, etc.).

Attendance push: Device sends POST to /iclock/cdata?table=ATTLOG with tab-separated attendance records. Server parses and stores them.

Command polling: Device calls /iclock/getrequest periodically. Server returns queued commands (add user, delete user, reboot, etc.) one at a time.

[NEW] 
admsHandler.js
Handles the parsing logic for ADMS protocol data:

Parse tab-separated attendance records from ATTLOG table
Parse user info from OPERLOG and ATTPHOTO tables
Format commands in the ADMS-expected format for responses
Handle device registration on first connection
[NEW] 
commandQueue.js
Manages pending commands to send to devices:

Queue commands (add user, delete user, sync, reboot, etc.)
Dequeue on device poll (getrequest)
Persist to data/command_queue.json for crash recovery
Track command status (pending → sent → acknowledged)
REST API Layer (for the Web UI)
[NEW] 
apiRouter.js
REST API endpoints consumed by the web dashboard:

Users:

Method	Endpoint	Description
GET	/api/users	List all enrolled users
GET	/api/users/:id	Get single user details
POST	/api/users	Add new user (queues command to device)
PUT	/api/users/:id	Update user (queues command to device)
DELETE	/api/users/:id	Remove user (queues command to device)
Attendance:

Method	Endpoint	Description
GET	/api/attendance	Get attendance logs (with date filters)
GET	/api/attendance/today	Get today's attendance
GET	/api/attendance/export	Export attendance as CSV
Devices:

Method	Endpoint	Description
GET	/api/devices	List connected devices
GET	/api/devices/:sn/status	Get device status
POST	/api/devices/:sn/sync	Force sync with device
POST	/api/devices/:sn/reboot	Reboot device
Web Dashboard (HTML/CSS/JS)
[NEW] 
index.html
Single-page dashboard with sections for:

Dashboard — Overview: connected devices, today's attendance count, recent activity
Users — Table with search, add/edit/delete user modals
Attendance — Filterable attendance log with date range picker, export button
Devices — Device status cards, sync/reboot buttons
Logs — Real-time command queue and system activity log
Design: Dark theme, clean cards, modern look using vanilla CSS.

[NEW] 
styles.css
Modern dashboard styling with:

CSS custom properties for theming
Dark mode as default
Card-based layout with subtle gradients
Responsive design
Smooth transitions and hover effects
[NEW] 
app.js
Frontend logic:

Fetch data from REST API
Render tables, cards, modals
Form handling for user CRUD
Auto-refresh attendance log (polling every 30 seconds)
Toast notifications for operations
Storage Layer
[NEW] 
jsonStore.js
Simple JSON file storage utility:

Atomic read/write (write to temp file, rename)
Auto-create data directory and files
Methods: read(file), write(file, data), append(file, record), findById(file, id), update(file, id, data), remove(file, id)
Designed to be easily replaceable with a database later
Configuration
[NEW] 
config.js
Variable	Description	Default
PORT	Server port	1020
DATA_DIR	Path to data directory	./data
LOG_LEVEL	Logging verbosity	info
NOTE

We default to port 1020 to match BioTime's port, so the device may not need reconfiguration. You can change this if needed.

Dependencies
Package	Purpose
express	HTTP server framework
dotenv	Environment variable management
uuid	Generate unique IDs for users and events
cors	Cross-origin support (if needed)
morgan	HTTP request logging
Minimal dependencies — no heavy frameworks. The ADMS protocol handling is custom-built since it's just HTTP request/response parsing.

User Review Required
IMPORTANT

Port Configuration: Should we default to port 1020 (same as BioTime) so the device auto-connects to our app? Or do you want a different port? If we use 1020, you must stop BioTime first before starting our app.

IMPORTANT

Device ADMS Settings: Before we proceed, can you check your device's current ADMS/Cloud Server settings? Go to:

Device Menu → Comm → Cloud Server / ADMS
Note the Server Address and Server Port This tells us exactly what IP and port the device is pushing to.
WARNING

BioTime Data: Once you stop BioTime and switch to our app, BioTime will no longer receive data from the device. If you need historical data from BioTime, export it first.

Open Questions
Port number — Should we use 1020 (same as BioTime) or a different port?  - use same port
Device model — What is your exact ZKTeco device model? (e.g., K40, K50, SpeedFace, uFace, MB460) — ADMS data formats can vary slightly between models. - i dont know, we can also console log or display in the ui directly also.
User data fields — What user info do you want to manage? (Name, ID, card number, department, fingerprint enrollment via web UI?): all
Multiple devices — Will there be just one device or potentially more in the future?: multiple in future
Authentication — Should the web dashboard have a login system, or is it for internal/local use only?- dont need authentication.

Verification Plan
Automated Tests
bash
# Start the server
npm start
# Test ADMS handshake (simulates device connection)
curl "http://localhost:1020/iclock/cdata?SN=TEST001&options=all"
# Test attendance push (simulates device sending a punch)
curl -X POST "http://localhost:1020/iclock/cdata?SN=TEST001&table=ATTLOG&Stamp=9999" \
  -H "Content-Type: text/plain" \
  -d "1	2026-05-03 08:00:00	1	0		0	0"
# Test command polling
curl "http://localhost:1020/iclock/getrequest?SN=TEST001"
# Test REST API
curl http://localhost:1020/api/users
curl http://localhost:1020/api/attendance
curl http://localhost:1020/api/devices
Manual Verification
Start our server → check web dashboard at http://localhost:1020
Stop BioTime → verify device connects to our server (check server logs)
Punch on the device → verify attendance record appears in the dashboard
Add a user via web UI → verify command is queued and sent to device
Delete a user via web UI → verify user is removed from device on next sync