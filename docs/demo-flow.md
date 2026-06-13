# Demo Script — AtomQuest Video Support Platform

## Setup (before judges arrive — 2 min)

```bash
cd /Users/harikiran/Downloads/AtomQuest
./start.sh
```

Then open:
- **Tab 1 (Chrome)** → http://localhost:5173 → Agent
- **Tab 2 (Safari / Incognito)** → Customer (paste invite link here)
- **Tab 3** → http://localhost:3001/metrics (Prometheus output)
- **Tab 4** → http://localhost:5173/admin (Admin dashboard)

---

## Step 1 — Agent creates a session (30 seconds)

1. Open Tab 1 (Chrome) → http://localhost:5173/login
2. Login: `agent@support.local` / `Agent@123`
3. Click **"New Session"** → Title: "Live Demo Call" → Create
4. Click the **copy icon** on the session card to copy invite link
5. Show the session card with "Waiting" status badge

---

## Step 2 — Customer joins (30 seconds)

1. Open Tab 2 (Safari or Incognito)
2. Paste the invite link → press Enter
3. Enter name: **"Demo Customer"** → click Join
4. Both tabs now show live video — point this out!

💡 **Judge talking point:** "All media routes through our mediasoup SFU server — zero P2P connections. You can verify this in chrome://webrtc-internals."

---

## Step 3 — Demo call features (90 seconds)

Walk through controls quickly:

| Action | What to show |
|--------|-------------|
| Mute mic | Mute indicator badge appears on other participant's tile |
| Camera off | Camera indicator light turns OFF (hardware released), avatar appears |
| Send chat | Message appears instantly on both sides |
| Share Screen | Click Share button → screen tile appears on remote side |
| Network quality | Point to 3-bar indicator in the header |
| Notes | Click Notes (agent only) → type a note → saved automatically |

---

## Step 4 — Recording + AI (60 seconds)

1. Agent clicks **Start Recording** → red pulsing **REC** badge in header
2. Talk for 20-30 seconds naturally
3. Click **Stop Recording** → toast "Recording stopped — processing…"
4. Dashboard shows recording card with "processing" status
5. Wait 15-30 seconds → status changes to **"ready"**
6. AI Summary card appears with:
   - Issue, Resolution, Sentiment badge 😊/😐/😞
   - Action items list
   - "View Full Transcript" toggle
   - "Download Recording" button

💡 **If OPENAI_API_KEY is set:** Live AI summary from Whisper + GPT-4o-mini
💡 **If no API key:** "Summary not available" shown gracefully — still impresses!

---

## Step 5 — Admin + Prometheus metrics (30 seconds)

1. Switch to Tab 3 → `http://localhost:3001/metrics`
   - Show Prometheus-format output with live counters
   - Point out: `active_sessions_total`, `connected_participants_total`

2. Switch to Tab 4 → `/admin`
   - Show live session table with participant count
   - Click **"End Session"** button → session ends for all

3. Customer (Tab 2) sees: "Session ended by agent" overlay → redirected to `/thank-you`
4. Show the thank-you page:
   - 5-star rating
   - Chat transcript download
   - AI summary card (customer view)

---

## Total demo time: ~4 minutes

---

## Talking Points for Judges

- **"No P2P"**: mediasoup SFU means all media goes through our server — you can see this in WebRTC internals. This enables recording, monitoring, and future AI features.

- **"Production-ready architecture"**: PostgreSQL + Redis + mediasoup — the same stack used by enterprise platforms like Whereby and Livekit.

- **"AI pipeline"**: Whisper for transcription + GPT-4o-mini for structured analysis. Post-call summaries auto-generate, no agent effort required.

- **"Screen sharing via SFU"**: Unlike P2P screen share, ours routes through the server — recordable, monitorable, and doesn't require TURN.

- **"Push notifications"**: Browser Notification API — agents know the moment a customer joins, even with the tab in the background.

- **"One-command startup"**: `./start.sh` launches Redis, PostgreSQL, backend, and frontend — no Docker, no config needed.

---

## Backup Plan (if live demo fails)

Pre-record a 2-minute screen recording of the full flow and have it ready as a fallback. Key moments to capture: join, video call, recording start/stop, AI summary appearing.
