const path = require('path');
// Load .env from server/ directory (works regardless of where node is started from)
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

module.exports = {
  port: parseInt(process.env.PORT || '3001'),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },

  inviteTokenExpiresHours: parseInt(process.env.INVITE_TOKEN_EXPIRES_HOURS || '24'),

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'videosupport',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },

  mediasoup: {
    listenIp: process.env.MEDIASOUP_LISTEN_IP || '0.0.0.0',
    announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
    rtcMinPort: parseInt(process.env.MEDIASOUP_RTC_MIN_PORT || '10000'),
    rtcMaxPort: parseInt(process.env.MEDIASOUP_RTC_MAX_PORT || '10100'),
  },

  recordings: {
    // Default to absolute path inside server/ directory so it always works
    dir: process.env.RECORDINGS_DIR || path.join(__dirname, '..', 'recordings'),
    // Default to Homebrew ffmpeg on macOS
    ffmpegPath: process.env.FFMPEG_PATH || '/opt/homebrew/bin/ffmpeg',
  },

  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
  },

  reconnectGraceSeconds: parseInt(process.env.RECONNECT_GRACE_SECONDS || '30'),
};
