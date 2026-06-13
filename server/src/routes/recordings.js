const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../db/pool');
const { verifyJWT } = require('../middleware/auth');
const { requireAgent } = require('../middleware/roleCheck');

const router = express.Router();

// GET /api/recordings/:id — Get recording details
router.get('/:id', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM recordings WHERE id=$1', [id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Recording not found' });

    const rec = result.rows[0];
    const response = { ...rec };

    if (rec.file_path && fs.existsSync(rec.file_path)) {
      response.downloadUrl = `/api/recordings/${rec.id}/download`;
      response.fileSizeBytes = fs.statSync(rec.file_path).size;
    }

    res.json({ recording: response });
  } catch (err) {
    console.error('Get recording error:', err);
    res.status(500).json({ error: 'Failed to get recording' });
  }
});

// GET /api/recordings/:id/download — Stream recording file
router.get('/:id/download', verifyJWT, requireAgent, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM recordings WHERE id=$1', [id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Recording not found' });

    const recording = result.rows[0];

    // Allow download for ready OR processing (file may exist even during processing)
    if (!['ready', 'processing'].includes(recording.status)) {
      return res.status(400).json({ error: `Recording not available (status: ${recording.status})` });
    }

    if (!recording.file_path || !fs.existsSync(recording.file_path)) {
      return res.status(404).json({ error: 'Recording file not found on server' });
    }

    const stat = fs.statSync(recording.file_path);
    if (stat.size < 100) {
      return res.status(404).json({ error: 'Recording file is empty' });
    }

    const ext = path.extname(recording.file_path).toLowerCase();
    const isWebm = ext === '.webm';
    const filename = `recording-${id}${ext || '.webm'}`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', isWebm ? 'audio/webm' : 'video/mp4');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Accept-Ranges', 'bytes');

    const stream = fs.createReadStream(recording.file_path);
    stream.pipe(res);
    stream.on('error', (err) => {
      console.error('Recording stream error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to stream file' });
    });
  } catch (err) {
    console.error('Download recording error:', err);
    res.status(500).json({ error: 'Failed to download recording' });
  }
});

module.exports = router;
