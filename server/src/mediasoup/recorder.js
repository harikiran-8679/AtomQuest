const { spawn } = require('child_process');
const dgram = require('dgram');
const path = require('path');
const fs = require('fs');
const pool = require('../db/pool');
const config = require('../config');

// Ports for FFmpeg - well outside mediasoup's RTC range (10000-10100)
const FFMPEG_BASE_PORT = 24000;
const FFMPEG_MAX_PORT  = 24400;
let _portCursor = FFMPEG_BASE_PORT;

function findFreeUdpPort() {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const attempt = () => {
      if (tries++ > 200) return reject(new Error('No free port in FFmpeg range'));
      if (_portCursor > FFMPEG_MAX_PORT) _portCursor = FFMPEG_BASE_PORT;
      const port = _portCursor;
      _portCursor += 2;

      const sock = dgram.createSocket('udp4');
      sock.once('error', () => attempt());
      sock.bind(port, '0.0.0.0', () => sock.close(() => resolve(port)));
    };
    attempt();
  });
}

class Recorder {
  constructor(room, sessionId, recordingId) {
    this.room          = room;
    this.sessionId     = sessionId;
    this.recordingId   = recordingId;
    this.ffmpegProcess = null;
    this.outputPath    = null;
    this.startTime     = null;
    this._sdpFile      = null;
    this._transport    = null;
    this._consumer     = null;
  }

  async start() {
    const router = this.room.router;

    // Ensure recordings directory exists
    const recDir = path.resolve(config.recordings.dir);
    if (!fs.existsSync(recDir)) fs.mkdirSync(recDir, { recursive: true });
    this.outputPath = path.join(recDir, `recording-${this.recordingId}.mp4`);
    await pool.query('UPDATE recordings SET file_path=$1 WHERE id=$2', [this.outputPath, this.recordingId]);

    // Find audio producer
    let audioProducer = null;
    for (const [, peer] of this.room.peers) {
      for (const [, producer] of peer.producers) {
        if (producer.kind === 'audio' && !audioProducer) audioProducer = producer;
      }
    }
    if (!audioProducer) throw new Error('No audio producer in room');
    console.log('[Recorder] Found audio producer:', audioProducer.id);

    // ── Step 1: Allocate a free UDP port for FFmpeg ──────────────────────────
    const ffmpegPort = await findFreeUdpPort();
    console.log('[Recorder] FFmpeg will listen on port:', ffmpegPort);

    // ── Step 2: Create transport (mediasoup will SEND to ffmpegPort) ─────────
    this._transport = await router.createPlainTransport({
      listenIp: { ip: '0.0.0.0', announcedIp: '127.0.0.1' },
      rtcpMux:  true,
      comedia:  false,
    });
    await this._transport.connect({ ip: '127.0.0.1', port: ffmpegPort });
    console.log('[Recorder] Transport connected → 127.0.0.1:', ffmpegPort);

    // ── Step 3: Create consumer → discover the REAL payload type ────────────
    this._consumer = await this._transport.consume({
      producerId:      audioProducer.id,
      rtpCapabilities: router.rtpCapabilities,
      paused:          true, // ← PAUSED so mediasoup doesn't send yet
    });

    // Get the actual codec parameters the consumer uses (may differ from producer's)
    const codec = this._consumer.rtpParameters.codecs[0];
    const pt    = codec.payloadType;
    const ch    = codec.channels || 2;
    console.log(`[Recorder] Consumer PT=${pt}  codec=${codec.mimeType}  channels=${ch}`);

    // ── Step 4: Write SDP with the CONSUMER's actual PT ─────────────────────
    const sdpContent = [
      'v=0',
      'o=- 0 0 IN IP4 127.0.0.1',
      's=AtomQuest Recording',
      'c=IN IP4 127.0.0.1',
      't=0 0',
      `m=audio ${ffmpegPort} RTP/AVP ${pt}`,
      `a=rtpmap:${pt} OPUS/${codec.clockRate}/${ch}`,
      'a=recvonly',
    ].join('\r\n') + '\r\n';

    this._sdpFile = `/tmp/atomquest-${this.recordingId}.sdp`;
    fs.writeFileSync(this._sdpFile, sdpContent);
    console.log(`[Recorder] SDP written:\n${sdpContent}`);

    // ── Step 5: Spawn FFmpeg (now it binds to ffmpegPort and waits) ──────────
    const ffmpegArgs = [
      '-y',
      '-protocol_whitelist', 'file,udp,rtp',
      '-fflags', '+genpts+discardcorrupt',
      '-thread_queue_size', '1024',
      '-i', this._sdpFile,
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '48000',
      '-f', 'mp4',
      '-movflags', '+frag_keyframe+empty_moov+faststart',
      this.outputPath,
    ];

    const ffmpegPath = config.recordings.ffmpegPath;
    console.log(`[Recorder] Spawning FFmpeg:\n  ${ffmpegPath} ${ffmpegArgs.join(' ')}`);

    this.ffmpegProcess = spawn(ffmpegPath, ffmpegArgs, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.startTime = Date.now();

    this.ffmpegProcess.stderr.on('data', (d) => {
      const s = d.toString().trim();
      if (s) console.log('[FFmpeg]', s.slice(0, 500));
    });
    this.ffmpegProcess.on('error', async (err) => {
      console.error('[Recorder] FFmpeg spawn error:', err.message);
      await pool.query(`UPDATE recordings SET status='failed', completed_at=NOW() WHERE id=$1`, [this.recordingId]).catch(() => {});
    });
    this.ffmpegProcess.on('close', (code) => console.log(`[Recorder] FFmpeg exit: ${code}`));

    // ── Step 6: Wait 2s for FFmpeg to bind UDP port ──────────────────────────
    console.log('[Recorder] Waiting 2s for FFmpeg to bind...');
    await new Promise((r) => setTimeout(r, 2000));

    // ── Step 7: RESUME consumer → mediasoup starts sending RTP ──────────────
    await this._consumer.resume();
    console.log('[Recorder] ✅ Consumer resumed — RTP flowing to FFmpeg');
    console.log(`[Recorder] ✅ Recording started → ${this.outputPath}`);
  }

  async stop() {
    return new Promise((resolve) => {
      const duration = this.startTime ? Math.floor((Date.now() - this.startTime) / 1000) : 0;

      const finalize = async () => {
        // Close mediasoup resources
        try { this._consumer?.close(); }  catch (_) {}
        try { this._transport?.close(); } catch (_) {}

        // Remove temp SDP
        try { if (this._sdpFile) fs.unlinkSync(this._sdpFile); } catch (_) {}

        // Wait for filesystem to flush
        await new Promise((r) => setTimeout(r, 1500));

        let fileSize = 0;
        try {
          if (this.outputPath && fs.existsSync(this.outputPath)) {
            fileSize = fs.statSync(this.outputPath).size;
          }
        } catch (_) {}

        const ok = fileSize > 2000; // >2KB = real content
        const status = ok ? 'processing' : 'failed';
        console.log(`[Recorder] ${status.toUpperCase()} — size=${fileSize}B  duration=${duration}s`);

        await pool.query(
          `UPDATE recordings SET status=$1, duration_seconds=$2 WHERE id=$3`,
          [status, duration, this.recordingId]
        ).catch(console.error);

        resolve(ok ? this.outputPath : null);
      };

      if (!this.ffmpegProcess) { finalize().catch(console.error); return; }

      // Safety: force kill after 8s
      const forceKill = setTimeout(() => {
        console.warn('[Recorder] Force-killing FFmpeg');
        try { this.ffmpegProcess.kill('SIGKILL'); } catch (_) {}
      }, 8000);

      this.ffmpegProcess.once('close', () => {
        clearTimeout(forceKill);
        setTimeout(() => finalize().catch(console.error), 1500);
      });

      // Graceful quit: 'q' → FFmpeg writes moov atom and exits cleanly
      try {
        this.ffmpegProcess.stdin.write('q');
        this.ffmpegProcess.stdin.end();
        console.log('[Recorder] Sent q to FFmpeg stdin');
      } catch (_) {
        try { this.ffmpegProcess.kill('SIGTERM'); } catch (_2) {}
      }
    });
  }
}

module.exports = Recorder;
