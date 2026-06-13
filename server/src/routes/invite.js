const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const pool = require('../db/pool');
const config = require('../config');

const router = express.Router();

// Rate limit invite validation: 10 per IP per minute
const inviteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Too many attempts. Try again in a minute.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// GET /api/invite/:token — Validate invite token
router.get('/:token', inviteLimiter, async (req, res) => {
  try {
    const { token } = req.params;

    const result = await pool.query(
      `SELECT s.*, u.name as agent_name
       FROM sessions s
       JOIN users u ON u.id = s.agent_id
       WHERE s.invite_token = $1`,
      [token]
    );

    if (!result.rows.length) {
      return res.json({ valid: false, reason: 'not_found' });
    }

    const session = result.rows[0];

    if (session.status === 'ended') {
      return res.json({ valid: false, reason: 'session_ended' });
    }

    if (new Date() > new Date(session.invite_expires_at)) {
      return res.json({ valid: false, reason: 'expired' });
    }

    res.json({
      valid: true,
      sessionId: session.id,
      agentName: session.agent_name,
      title: session.title,
    });
  } catch (err) {
    console.error('Validate invite error:', err);
    res.status(500).json({ error: 'Failed to validate invite' });
  }
});

// POST /api/invite/:token/join — Exchange invite token for customer JWT
router.post('/:token/join', inviteLimiter, async (req, res) => {
  try {
    const { token } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const result = await pool.query(
      `SELECT s.*, u.name as agent_name
       FROM sessions s
       JOIN users u ON u.id = s.agent_id
       WHERE s.invite_token = $1`,
      [token]
    );

    if (!result.rows.length) {
      return res.status(404).json({ valid: false, reason: 'not_found' });
    }

    const session = result.rows[0];

    if (session.status === 'ended') {
      return res.status(400).json({ valid: false, reason: 'session_ended' });
    }

    if (new Date() > new Date(session.invite_expires_at)) {
      return res.status(400).json({ valid: false, reason: 'expired' });
    }

    // Record participant
    await pool.query(
      'INSERT INTO session_participants (session_id, participant_name, role) VALUES ($1, $2, $3)',
      [session.id, name.trim(), 'customer']
    );

    // Update session to active if it was waiting
    if (session.status === 'waiting') {
      await pool.query(
        `UPDATE sessions SET status='active', started_at=NOW() WHERE id=$1 AND status='waiting'`,
        [session.id]
      );
    }

    const customerToken = jwt.sign(
      { role: 'customer', name: name.trim(), sessionId: session.id },
      config.jwt.secret,
      { expiresIn: '24h' }
    );

    res.json({
      token: customerToken,
      sessionId: session.id,
      agentName: session.agent_name,
    });
  } catch (err) {
    console.error('Join invite error:', err);
    res.status(500).json({ error: 'Failed to join session' });
  }
});

module.exports = router;
