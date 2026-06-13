const express = require('express');
const pool = require('../db/pool');

const router = express.Router();

// GET /metrics — Prometheus format
router.get('/', async (req, res) => {
  try {
    const roomManager = req.app.get('roomManager');
    const liveRooms = roomManager ? roomManager.getRoomStats() : { activeRooms: 0, connectedPeers: 0 };

    const [sessionResult, recordingResult] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status='active') as active_count,
          COUNT(*) FILTER (WHERE status='ended') as ended_count,
          COUNT(*) as total_count
        FROM sessions
      `),
      pool.query(`SELECT COUNT(*) as total FROM recordings`),
    ]);

    const s = sessionResult.rows[0];
    const lines = [
      '# HELP active_sessions_total Number of currently active sessions',
      '# TYPE active_sessions_total gauge',
      `active_sessions_total ${s.active_count}`,
      '',
      '# HELP connected_participants_total Number of currently connected participants',
      '# TYPE connected_participants_total gauge',
      `connected_participants_total ${liveRooms.connectedPeers}`,
      '',
      '# HELP sessions_created_total Total sessions ever created',
      '# TYPE sessions_created_total counter',
      `sessions_created_total ${s.total_count}`,
      '',
      '# HELP sessions_ended_total Total sessions ended',
      '# TYPE sessions_ended_total counter',
      `sessions_ended_total ${s.ended_count}`,
      '',
      '# HELP recordings_total Total recordings created',
      '# TYPE recordings_total counter',
      `recordings_total ${recordingResult.rows[0].total}`,
    ];

    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('Metrics error:', err);
    res.status(500).send('# Error generating metrics\n');
  }
});

module.exports = router;
