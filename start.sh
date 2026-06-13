#!/bin/bash
# AtomQuest — Start everything with one command
# Usage: ./start.sh

set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "🚀 Starting AtomQuest..."

# ── Kill any existing processes on our ports ─────────────────────────────────
echo "→ Clearing ports 3001 and 5173..."
lsof -ti:3001 | xargs kill -9 2>/dev/null || true
lsof -ti:5173 | xargs kill -9 2>/dev/null || true
sleep 1

# ── Ensure Homebrew services are running ────────────────────────────────────
export PATH="/opt/homebrew/opt/postgresql@15/bin:/opt/homebrew/bin:$PATH"

echo "→ Starting PostgreSQL..."
brew services start postgresql@15 2>/dev/null || true
sleep 2

echo "→ Starting Redis..."
brew services start redis 2>/dev/null || true
sleep 1

# ── Verify DB connection ─────────────────────────────────────────────────────
echo "→ Checking database..."
psql -U postgres -d videosupport -c "SELECT 1" > /dev/null 2>&1 && echo "  ✅ PostgreSQL connected" || {
  echo "  ⚠️  Creating database..."
  psql -U postgres -c "CREATE DATABASE videosupport" 2>/dev/null || true
}

# ── Start backend ────────────────────────────────────────────────────────────
echo "→ Starting backend server..."
nohup node "$ROOT/server/src/index.js" > /tmp/atomquest-server.log 2>&1 &
SERVER_PID=$!
echo "  Server PID: $SERVER_PID"

# Wait for server to be ready
for i in $(seq 1 20); do
  curl -s http://localhost:3001/health | grep -q '"ok"' && echo "  ✅ Backend ready" && break
  sleep 1
done

# ── Start frontend ───────────────────────────────────────────────────────────
echo "→ Starting frontend..."
nohup bash -c "cd '$ROOT/client' && npm run dev" > /tmp/atomquest-client.log 2>&1 &
CLIENT_PID=$!
echo "  Client PID: $CLIENT_PID"

sleep 4

# ── Done ─────────────────────────────────────────────────────────────────────
echo ""
echo "✅ AtomQuest is running!"
echo ""
echo "  🌐 App:      http://localhost:5173"
echo "  🔧 API:      http://localhost:3001"
echo "  📊 Metrics:  http://localhost:3001/metrics"
echo "  👑 Admin:    http://localhost:5173/admin"
echo ""
echo "  Demo credentials:"
echo "    Agent: agent@support.local / Agent@123"
echo "    Admin: admin@support.local / Admin@123"
echo ""
echo "  Logs:"
echo "    Backend:  tail -f /tmp/atomquest-server.log"
echo "    Frontend: tail -f /tmp/atomquest-client.log"
echo ""
echo "  Press Ctrl+C to stop watching logs (servers keep running)"
echo "  To stop servers: kill $SERVER_PID $CLIENT_PID"
echo ""

# Save PIDs for stop script
echo "$SERVER_PID $CLIENT_PID" > /tmp/atomquest-pids.txt

# Follow server log
tail -f /tmp/atomquest-server.log
