# Video Support Platform

Real-time video calling platform for customer support teams. Built with mediasoup (self-hosted SFU), React, Node.js, PostgreSQL, and Redis.

## Quick Start

1. Copy env file: `cp .env.example .env`
2. Update `MEDIASOUP_ANNOUNCED_IP` to your machine's LAN IP address (e.g. `192.168.1.x`)
3. Start all services: `docker compose up --build`
4. Open http://localhost:5173

## Local Development (without Docker)

```bash
# Start PostgreSQL and Redis locally, then:

# Terminal 1 — Backend
cd server
npm install
cp ../.env.example .env   # then edit .env
node src/index.js

# Terminal 2 — Frontend
cd client
npm install
npm run dev
```

## Demo Credentials

| Role  | Email                | Password  |
|-------|----------------------|-----------|
| Agent | agent@support.local  | Agent@123 |
| Admin | admin@support.local  | Admin@123 |

## Demo Flow

1. Log in as Agent → Create a session → Copy invite link
2. Open the invite link in a new browser / incognito window
3. Enter your name as Customer → Join the call
4. Both parties can see/hear each other, chat in real time
5. Agent can start/stop recording
6. After call ends, AI summary appears in session details

## Architecture

```
Browser (Agent/Customer)
  ↕ HTTPS / WSS
Express + Socket.io (port 3001)
  ↕ mediasoup WebRTC SFU (UDP 10000-10100)
mediasoup Worker → PlainTransport → FFmpeg → MP4
  ↕ OpenAI Whisper + GPT-4o-mini (async, optional)
PostgreSQL ← → Redis
```

All media flows through the mediasoup SFU server. There are **zero** peer-to-peer WebRTC connections.

## Environment Variables

See `.env.example` for all configuration options.

Key variables:
- `MEDIASOUP_ANNOUNCED_IP` — must be your server's public/LAN IP
- `OPENAI_API_KEY` — optional, enables AI summaries
- `JWT_SECRET` — change in production

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/auth/login | Login |
| POST | /api/auth/register | Register |
| POST | /api/sessions | Create session (agent) |
| GET | /api/sessions | List sessions (agent) |
| POST | /api/sessions/:id/end | End session (agent) |
| POST | /api/sessions/:id/record/start | Start recording |
| POST | /api/sessions/:id/record/stop | Stop recording |
| GET | /api/invite/:token | Validate invite |
| POST | /api/invite/:token/join | Get customer JWT |
| GET | /api/admin/metrics | Admin metrics JSON |
| GET | /metrics | Prometheus metrics |

## Known Limitations

- mediasoup requires UDP port range 10000-10100 to be open on your firewall
- AI summary requires OpenAI API key (app works without it)
- Recording requires FFmpeg installed (bundled in Docker image)
- For LAN/internet use, set `MEDIASOUP_ANNOUNCED_IP` to your actual IP

## Unique Features

- **No P2P**: All media routes through mediasoup SFU (verifiable in WebRTC internals)
- **AI post-call summary**: Whisper transcription + GPT-4o-mini structured summary
- **Seamless reconnect**: 30-second grace window, no interruption for brief drops
- **Real-time network quality**: RTT-based signal strength indicator
- **Admin dashboard**: Live session monitoring with Prometheus-compatible metrics
