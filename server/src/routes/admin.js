const express = require('express');
const pool = require('../db/pool');
const { verifyJWT } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/roleCheck');

const router = express.Router();

// GET /api/admin/metrics — Live metrics for dashboard
router.get('/metrics', verifyJWT, requireAdmin, async (req, res) => {
  try {
    const roomManager = req.app.get('roomManager');

    const [sessionCounts, recordingCount, participantResult] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status='active') as active_sessions,
          COUNT(*) FILTER (WHERE status='waiting') as waiting_sessions,
          COUNT(*) FILTER (WHERE status='ended') as ended_sessions,
          COUNT(*) as total_sessions
        FROM sessions
      `),
      pool.query(`SELECT COUNT(*) as total FROM recordings`),
      pool.query(`
        SELECT COUNT(*) as total
        FROM session_participants
        WHERE left_at IS NULL
      `),
    ]);

    const counts = sessionCounts.rows[0];
    const liveRooms = roomManager ? roomManager.getRoomStats() : { activeRooms: 0, connectedPeers: 0 };

    // Get live sessions with agent info
    const liveSessions = await pool.query(`
      SELECT s.*, u.name as agent_name,
        (SELECT COUNT(*) FROM session_participants sp WHERE sp.session_id = s.id AND sp.left_at IS NULL) as participant_count,
        EXTRACT(EPOCH FROM (NOW() - s.started_at))::int as duration_seconds
      FROM sessions s
      JOIN users u ON u.id = s.agent_id
      WHERE s.status = 'active'
      ORDER BY s.started_at DESC
    `);

    // Get recent sessions
    const recentSessions = await pool.query(`
      SELECT s.*, u.name as agent_name,
        EXTRACT(EPOCH FROM (s.ended_at - s.started_at))::int as duration_seconds
      FROM sessions s
      JOIN users u ON u.id = s.agent_id
      ORDER BY s.created_at DESC
      LIMIT 20
    `);

    res.json({
      stats: {
        activeSessions: parseInt(counts.active_sessions),
        waitingSessions: parseInt(counts.waiting_sessions),
        endedSessions: parseInt(counts.ended_sessions),
        totalSessions: parseInt(counts.total_sessions),
        totalRecordings: parseInt(recordingCount.rows[0].total),
        connectedParticipants: parseInt(participantResult.rows[0].total),
        liveRooms: liveRooms.activeRooms,
        connectedPeers: liveRooms.connectedPeers,
      },
      liveSessions: liveSessions.rows,
      recentSessions: recentSessions.rows,
    });
  } catch (err) {
    console.error('Admin metrics error:', err);
    res.status(500).json({ error: 'Failed to get metrics' });
  }
});

// GET /api/admin/sessions/:id/end — Admin force-end any session
router.post('/sessions/:id/end', verifyJWT, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query(`UPDATE sessions SET status='ended', ended_at=NOW() WHERE id=$1`, [id]);
    const io = req.app.get('io');
    if (io) {
      io.to(`session:${id}`).emit('sessionEnded', { message: 'Session ended by admin' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Admin end session error:', err);
    res.status(500).json({ error: 'Failed to end session' });
  }
});

module.exports = router;
