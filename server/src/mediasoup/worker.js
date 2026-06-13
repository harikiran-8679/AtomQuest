const mediasoup = require('mediasoup');
const config = require('../config');

const mediaCodecs = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    clockRate: 48000,
    channels: 2,
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    clockRate: 90000,
    parameters: { 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/VP9',
    clockRate: 90000,
    parameters: { 'profile-id': 2, 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/h264',
    clockRate: 90000,
    parameters: {
      'packetization-mode': 1,
      'profile-level-id': '4d0032',
      'level-asymmetry-allowed': 1,
      'x-google-start-bitrate': 1000,
    },
  },
];

let worker = null;

async function getWorker() {
  if (!worker) {
    worker = await mediasoup.createWorker({
      logLevel: 'warn',
      logTags: ['rtx', 'srtp', 'rtp'],
      rtcMinPort: config.mediasoup.rtcMinPort,
      rtcMaxPort: config.mediasoup.rtcMaxPort,
    });

    worker.on('died', (error) => {
      console.error('mediasoup worker died, will restart on next request:', error);
      worker = null;
    });

    console.log(`mediasoup worker created, pid: ${worker.pid}`);
  }
  return worker;
}

async function createRouter() {
  const w = await getWorker();
  const router = await w.createRouter({ mediaCodecs });
  return router;
}

module.exports = { createRouter, getWorker };
