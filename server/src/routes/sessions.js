const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const pool = require('../db/pool');
const { redis } = require('../redis/client');
const { verifyJWT } = require('../middleware/auth');
const { requireAgent } = require('../middleware/roleCheck');
const config = require('../config');
const { generateSummary } = require('../ai/summarize');

const router = express.Router();

// Multer storage for browser-recorded audio uploads
const recDir = path.resolve(config.recordings.dir);
if (!fs.existsSync(recDir)) fs.mkdirSync(recDir, { recursive: true });

const storage = multer.diskStorage({
  destination: recDir,
  filename: (req, _file, cb) => {
    cb(null, `recording-${req.params.recordingId}.webm`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }, // 500 MB max
});


// POST /api/sessions — Create session (agent only)
router.post('/', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { title } = req.body;
    const agentId = req.user.id;
    const inviteToken = uuidv4();
    const expiresAt = new Date(Date.now() + config.inviteTokenExpiresHours * 60 * 60 * 1000);

    const result = await pool.query(
      `INSERT INTO sessions (agent_id, title, invite_token, invite_expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [agentId, title || 'Support Session', inviteToken, expiresAt]
    );

    const session = result.rows[0];
    const inviteUrl = `${config.clientUrl}/join/${inviteToken}`;

    res.status(201).json({ session, inviteUrl });
  } catch (err) {
    console.error('Create session error:', err);
    res.status(500).json({ error: 'Failed to create session' });
  }
});

// GET /api/sessions — List agent's sessions
router.get('/', verifyJWT, requireAgent, async (req, res) => {
  try {
    const agentId = req.user.id;
    const result = await pool.query(
      `SELECT s.*,
        (SELECT COUNT(*) FROM session_participants sp WHERE sp.session_id = s.id AND sp.left_at IS NULL) as participant_count,
        (SELECT r.status FROM recordings r WHERE r.session_id = s.id ORDER BY r.created_at DESC LIMIT 1) as recording_status
       FROM sessions s
       WHERE s.agent_id = $1
       ORDER BY s.created_at DESC
       LIMIT 100`,
      [agentId]
    );
    res.json({ sessions: result.rows });
  } catch (err) {
    console.error('List sessions error:', err);
    res.status(500).json({ error: 'Failed to list sessions' });
  }
});

// GET /api/sessions/:id — Get session details
router.get('/:id', verifyJWT, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT s.*, u.name as agent_name, u.email as agent_email
       FROM sessions s
       JOIN users u ON u.id = s.agent_id
       WHERE s.id = $1`,
      [id]
    );

    if (!result.rows.length) return res.status(404).json({ error: 'Session not found' });

    const session = result.rows[0];

    if (req.user.role === 'customer' && req.user.sessionId !== id)
      return res.status(403).json({ error: 'Forbidden' });
    if (req.user.role === 'agent' && session.agent_id !== req.user.id && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Forbidden' });

    const recResult = await pool.query(
      'SELECT * FROM recordings WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1',
      [id]
    );

    res.json({ session, recording: recResult.rows[0] || null });
  } catch (err) {
    console.error('Get session error:', err);
    res.status(500).json({ error: 'Failed to get session' });
  }
});

// POST /api/sessions/:id/end — End session (agent only)
router.post('/:id/end', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { id } = req.params;
    const agentId = req.user.id;

    const sessionResult = await pool.query('SELECT * FROM sessions WHERE id = $1', [id]);
    if (!sessionResult.rows.length) return res.status(404).json({ error: 'Session not found' });

    const session = sessionResult.rows[0];
    if (session.agent_id !== agentId && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Cannot end another agent\'s session' });
    if (session.status === 'ended')
      return res.status(400).json({ error: 'Session already ended' });

    // Mark any in-progress recording as failed (browser upload already handles saving)
    await pool.query(
      `UPDATE recordings SET status='failed', completed_at=NOW()
       WHERE session_id=$1 AND status IN ('recording','processing')`,
      [id]
    );
    await redis.del(`recording:${id}`).catch(() => {});

    await pool.query(`UPDATE sessions SET status='ended', ended_at=NOW() WHERE id=$1`, [id]);

    const io = req.app.get('io');
    if (io) io.to(`session:${id}`).emit('sessionEnded', { message: 'Session ended by agent' });

    await pool.query(
      `UPDATE session_participants SET left_at=NOW() WHERE session_id=$1 AND left_at IS NULL`,
      [id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('End session error:', err);
    res.status(500).json({ error: 'Failed to end session' });
  }
});

// GET /api/sessions/:id/chat
router.get('/:id/chat', verifyJWT, async (req, res) => {
  try {
    const { id } = req.params;
    if (req.user.role === 'customer' && req.user.sessionId !== id)
      return res.status(403).json({ error: 'Forbidden' });

    const result = await pool.query(
      'SELECT * FROM chat_messages WHERE session_id = $1 ORDER BY created_at ASC',
      [id]
    );
    res.json({ messages: result.rows });
  } catch (err) {
    console.error('Get chat error:', err);
    res.status(500).json({ error: 'Failed to get chat history' });
  }
});

// POST /api/sessions/:id/record/start — Start recording (creates DB row, signals clients)
router.post('/:id/record/start', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { id } = req.params;

    const recordingKey = `recording:${id}`;
    const existing = await redis.get(recordingKey);
    if (existing) return res.status(409).json({ error: 'Recording already in progress' });

    const existingDbRec = await pool.query(
      `SELECT id FROM recordings WHERE session_id=$1 AND status='recording'`, [id]
    );
    if (existingDbRec.rows.length > 0)
      return res.status(409).json({ error: 'Recording already in progress' });

    const sessionResult = await pool.query('SELECT * FROM sessions WHERE id=$1', [id]);
    if (!sessionResult.rows.length) return res.status(404).json({ error: 'Session not found' });
    const session = sessionResult.rows[0];
    if (session.status === 'ended') return res.status(400).json({ error: 'Session has ended' });
    if (session.agent_id !== req.user.id && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Forbidden' });

    const recResult = await pool.query(
      'INSERT INTO recordings (session_id, status) VALUES ($1, $2) RETURNING *',
      [id, 'recording']
    );
    const recording = recResult.rows[0];

    const io = req.app.get('io');
    if (io) io.to(`session:${id}`).emit('recordingStarted', { recordingId: recording.id });

    await redis.setEx(recordingKey, 86400, JSON.stringify({ recordingId: recording.id }));

    res.json({ recording });
  } catch (err) {
    console.error('Start recording error:', err);
    res.status(500).json({ error: err.message || 'Failed to start recording' });
  }
});

// POST /api/sessions/:id/record/stop — Mark recording as processing (browser will upload)
router.post('/:id/record/stop', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { id } = req.params;
    const recordingKey = `recording:${id}`;
    const recordingData = await redis.get(recordingKey);
    if (!recordingData) return res.status(400).json({ error: 'No active recording' });

    const { recordingId } = JSON.parse(recordingData);

    await pool.query(`UPDATE recordings SET status='processing' WHERE id=$1`, [recordingId]);
    await redis.del(recordingKey);

    const io = req.app.get('io');
    if (io) io.to(`session:${id}`).emit('recordingStopped', { recordingId });

    res.json({ recordingId, status: 'processing' });
  } catch (err) {
    console.error('Stop recording error:', err);
    res.status(500).json({ error: 'Failed to stop recording' });
  }
});

// POST /api/sessions/:sessionId/record/:recordingId/upload — Upload browser-recorded audio
router.post('/:sessionId/record/:recordingId/upload',
  verifyJWT, requireAgent,
  upload.single('recording'),
  async (req, res) => {
    try {
      const { recordingId } = req.params;
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

      const filePath = req.file.path;
      const fileSize = req.file.size;
      const durationSeconds = req.body.duration ? Math.round(parseFloat(req.body.duration)) : null;

      console.log(`[Upload] Recording ${recordingId}: ${fileSize} bytes, duration=${durationSeconds}s`);

      if (fileSize < 1000) {
        fs.unlink(filePath, () => {});
        await pool.query(
          `UPDATE recordings SET status='failed', completed_at=NOW() WHERE id=$1`,
          [recordingId]
        );
        return res.status(400).json({ error: 'Recording file too small' });
      }

      await pool.query(
        `UPDATE recordings SET status='ready', file_path=$1, duration_seconds=$2, completed_at=NOW() WHERE id=$3`,
        [filePath, durationSeconds, recordingId]
      );

      console.log(`[Upload] ✅ Recording saved: ${filePath}`);
      res.json({ success: true, recordingId });
    } catch (err) {
      console.error('Upload recording error:', err);
      res.status(500).json({ error: 'Failed to save recording' });
    }
  }
);

// GET /api/sessions/:id/recording — Get recording status
router.get('/:id/recording', verifyJWT, async (req, res) => {
  try {
    const { id } = req.params;
    if (req.user.role === 'customer' && req.user.sessionId !== id)
      return res.status(403).json({ error: 'Forbidden' });

    const result = await pool.query(
      'SELECT * FROM recordings WHERE session_id=$1 ORDER BY created_at DESC LIMIT 1',
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'No recording found' });

    const recording = result.rows[0];
    const response = { ...recording };
    if (['agent', 'admin'].includes(req.user.role) && recording.status === 'ready' && recording.file_path) {
      response.downloadUrl = `/api/recordings/${recording.id}/download`;
    }
    if (req.user.role === 'customer') delete response.file_path;

    res.json({ recording: response });
  } catch (err) {
    console.error('Get recording error:', err);
    res.status(500).json({ error: 'Failed to get recording' });
  }
});

module.exports = router;
