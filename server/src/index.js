require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const { runMigrations } = require('./db/migrations');
const { connectRedis } = require('./redis/client');
const { setupSocket } = require('./socket');
const RoomManager = require('./mediasoup/roomManager');

const authRoutes = require('./routes/auth');
const sessionRoutes = require('./routes/sessions');
const inviteRoutes = require('./routes/invite');
const recordingRoutes = require('./routes/recordings');
const adminRoutes = require('./routes/admin');
const metricsRoute = require('./routes/metrics');

async function start() {
  // Ensure recordings directory exists
  const recordingsDir = path.resolve(config.recordings.dir);
  if (!fs.existsSync(recordingsDir)) {
    fs.mkdirSync(recordingsDir, { recursive: true });
  }

  // Connect databases
  await connectRedis();
  await runMigrations();

  const app = express();
  const server = http.createServer(app);

  // Middleware
  app.use(cors({
    origin: config.clientUrl,
    credentials: true,
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Attach shared state to app
  app.set('roomManager', RoomManager);

  // Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/invite', inviteRoutes);
  app.use('/api/recordings', recordingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/metrics', metricsRoute);

  // Health check
  app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

  // Setup Socket.io
  const io = setupSocket(server);
  app.set('io', io);

  // Setup recorder manager
  const RecorderManager = require('./mediasoup/recorder');
  const recorderManager = {
    activeRecorders: new Map(),
    async startRecording(sessionId, recordingId) {
      const room = RoomManager.getRoom(sessionId);
      if (!room) throw new Error('Room not found');
      const Recorder = require('./mediasoup/recorder');
      const recorder = new Recorder(room, sessionId, recordingId);
      this.activeRecorders.set(sessionId, recorder);
      await recorder.start();
    },
    async stopRecording(sessionId, recordingId) {
      const recorder = this.activeRecorders.get(sessionId);
      let filePath = null;
      if (recorder) {
        filePath = await recorder.stop();
        this.activeRecorders.delete(sessionId);
      } else {
        // No in-memory recorder (e.g. server restarted) — mark failed via summarize
        console.warn(`[RecorderManager] No active recorder for session ${sessionId}`);
      }
      // Always trigger summary/status update so it never stays stuck at 'processing'
      const { generateSummary } = require('./ai/summarize');
      generateSummary(recordingId, filePath).catch(console.error);
      return filePath;
    },
  };
  app.set('recorderManager', recorderManager);

  // Serve built React frontend (single port for API + UI)
  const distPath = path.join(__dirname, '../../client/dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    // SPA fallback — all non-API routes → index.html
    app.get('*', (req, res) => {
      if (!req.path.startsWith('/api') && !req.path.startsWith('/socket.io') && req.path !== '/health' && req.path !== '/metrics') {
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
    console.log('Serving React frontend from', distPath);
  }

  server.listen(config.port, () => {
    console.log(`Server running on port ${config.port}`);
    console.log(`Open: http://localhost:${config.port}`);
    console.log(`Environment: ${config.nodeEnv}`);
  });
}

start().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
