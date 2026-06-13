import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import http from '../api/http';
import { useSocket } from '../hooks/useSocket';
import toast from 'react-hot-toast';

function NetworkBar({ quality }) {
  const bars = [1, 2, 3];
  const color = quality === 3 ? '#10b981' : quality === 2 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-end gap-0.5 h-4">
      {bars.map((bar) => (
        <div
          key={bar}
          className="w-1 rounded-sm transition-all duration-300"
          style={{
            height: `${bar * 33}%`,
            background: quality >= bar ? color : 'rgba(255,255,255,0.1)',
          }}
        />
      ))}
    </div>
  );
}

function SessionCard({ session, inviteLink, onEnterRoom, onEndSession, onCopyInvite, onDownloadRecording }) {
  const statusMap = {
    waiting: { label: 'Waiting', cls: 'status-waiting' },
    active: { label: 'Active', cls: 'status-active' },
    ended: { label: 'Ended', cls: 'status-ended' },
  };
  const s = statusMap[session.status] || statusMap.ended;

  const formatDuration = (session) => {
    if (session.status === 'ended') {
      // Fixed duration: ended_at - started_at
      if (session.started_at && session.ended_at) {
        const secs = Math.floor(
          (new Date(session.ended_at) - new Date(session.started_at)) / 1000
        );
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m}m ${s}s`;
      }
      return 'Ended';
    }
    if (session.status === 'active' && session.started_at) {
      const secs = Math.floor((Date.now() - new Date(session.started_at).getTime()) / 1000);
      const m = Math.floor(secs / 60);
      return m > 0 ? `${m}m active` : 'Just started';
    }
    // Waiting — age since created
    const mins = Math.floor((Date.now() - new Date(session.created_at).getTime()) / 60000);
    return mins > 0 ? `${mins}m ago` : 'Just now';
  };

  return (
    <div className="glass-card-hover p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-white truncate">{session.title || 'Support Session'}</h3>
          <p className="text-xs text-slate-400 mt-1 truncate">
            {session.status === 'waiting' ? 'Awaiting customer' : session.status === 'active' ? 'In progress' : 'Ended'}
          </p>
        </div>
        <span className={s.cls}>{s.label}</span>
      </div>

      <div className="flex items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {formatDuration(session)}
        </span>
        {session.recording_status === 'ready' && (
          <span className="flex items-center gap-1" style={{ color: '#10b981' }}>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
            </svg>
            Recorded
          </span>
        )}
      </div>

      <div className="flex gap-2 flex-wrap">
        {session.status !== 'ended' && (
          <button
            className="btn-primary flex-1 text-xs py-2"
            onClick={() => onEnterRoom(session.id)}
          >
            {session.status === 'active' ? 'Rejoin' : 'Enter Room'}
          </button>
        )}
        {session.status !== 'ended' && inviteLink && (
          <button
            className="btn-ghost text-xs py-2 px-3"
            onClick={() => onCopyInvite(inviteLink)}
            title="Copy invite link"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </button>
        )}
        {session.status !== 'ended' && (
          <button
            className="btn-danger text-xs py-2 px-3"
            onClick={() => onEndSession(session.id)}
            title="End session"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
        {session.status === 'ended' && (
          <button
            className="btn-ghost flex-1 text-xs py-2 flex items-center justify-center gap-1.5"
            onClick={() => onDownloadRecording(session.id)}
            title="Download recording"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Recording
          </button>
        )}
      </div>
    </div>
  );
}

function CreateSessionModal({ onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [enableRecording, setEnableRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await onCreate({ title: title.trim() || undefined, enableRecording });
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create session');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="glass-card w-full max-w-md p-6 animate-slide-up">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">New Support Session</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-xl text-sm" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Session title (optional)</label>
            <input
              id="session-title-input"
              type="text"
              className="input-field"
              placeholder="e.g. Billing inquiry"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              autoFocus
            />
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(99,102,241,0.1)' }}>
            <div>
              <p className="text-sm font-medium text-white">Enable recording</p>
              <p className="text-xs text-slate-500 mt-0.5">Call will be saved for review</p>
            </div>
            <button
              type="button"
              id="recording-toggle"
              onClick={() => setEnableRecording(!enableRecording)}
              className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200"
              style={{ background: enableRecording ? '#6366f1' : 'rgba(255,255,255,0.1)' }}
            >
              <span
                className="inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-200"
                style={{ transform: enableRecording ? 'translateX(22px)' : 'translateX(4px)' }}
              />
            </button>
          </div>

          <div className="flex gap-3 mt-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">Cancel</button>
            <button
              id="create-session-btn"
              type="submit"
              className="btn-primary flex-1 flex items-center justify-center gap-2"
              disabled={loading}
            >
              {loading ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Create Session
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AgentDashboard() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [copyToast, setCopyToast] = useState('');
  const [user, setUser] = useState(null);
  const [inviteLinks, setInviteLinks] = useState({});
  const { connect, getSocket } = useSocket();

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try { setUser(JSON.parse(stored)); } catch (_) {}
    }
    fetchSessions();
    const socket = connect();

    // Request browser notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    if (socket) {
      socket.on('sessionUpdated', () => fetchSessions());

      // Customer joined handler — push notification + toast
      const handleCustomerJoined = ({ sessionId, sessionTitle, customerName }) => {
        // Always show in-app toast
        toast.success(
          `👋 ${customerName} joined "${sessionTitle || 'Support Session'}"`,
          {
            duration: 8000,
            id: `customer-joined-${sessionId}`,
          }
        );

        // Browser notification if tab is hidden
        if (document.hidden && Notification.permission === 'granted') {
          try {
            const notif = new Notification('Customer joined your call! 👋', {
              body: `${customerName} is waiting in "${sessionTitle || 'Support Session'}"`,
              icon: '/favicon.ico',
            });
            notif.onclick = () => { window.focus(); navigate(`/room/${sessionId}`); notif.close(); };
            setTimeout(() => notif.close(), 10000);
          } catch (_) {}
        }

        fetchSessions();
      };

      socket.on('customerJoined', handleCustomerJoined);
    }

    const interval = setInterval(fetchSessions, 15000);
    return () => {
      clearInterval(interval);
      const s = getSocket();
      if (s) {
        s.off('sessionUpdated');
        s.off('customerJoined');
      }
    };
  }, []);

  const fetchSessions = async () => {
    try {
      const res = await http.get('/sessions');
      setSessions(res.data.sessions || []);
    } catch (err) {
      console.error('fetchSessions error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSession = async (data) => {
    const res = await http.post('/sessions', data);
    if (res.data.inviteUrl && res.data.session?.id) {
      setInviteLinks((prev) => ({ ...prev, [res.data.session.id]: res.data.inviteUrl }));
    }
    await fetchSessions();
    return res.data;
  };

  const handleEnterRoom = (sessionId) => {
    navigate(`/room/${sessionId}`);
  };

  const handleEndSession = async (sessionId) => {
    if (!confirm('End this session?')) return;
    try {
      await http.post(`/sessions/${sessionId}/end`);
      await fetchSessions();
    } catch (err) {
      console.error('End session error:', err);
    }
  };

  const handleCopyInvite = (link) => {
    if (!link) { setCopyToast('No invite link available'); setTimeout(() => setCopyToast(''), 2000); return; }
    navigator.clipboard.writeText(link).then(() => {
      setCopyToast('Invite link copied!');
      setTimeout(() => setCopyToast(''), 2500);
    });
  };

  const handleDownloadRecording = async (sessionId) => {
    try {
      const res = await http.get(`/sessions/${sessionId}/recording`);
      const rec = res.data.recording;
      if (!rec) { alert('No recording found for this session'); return; }
      if (rec.status === 'recording') { alert('Recording still in progress — stop it first'); return; }
      if (rec.status === 'failed') { alert('Recording failed and is not available'); return; }
      const token = localStorage.getItem('token');
      const link = document.createElement('a');
      const resp = await fetch(`/api/recordings/${rec.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) { alert('Download failed: ' + (await resp.json()).error); return; }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = `recording-${sessionId}.mp4`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setCopyToast('Download started!');
      setTimeout(() => setCopyToast(''), 2500);
    } catch (err) {
      alert('No recording available for this session');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  const activeSessions = sessions.filter((s) => s.status === 'active');
  const waitingSessions = sessions.filter((s) => s.status === 'waiting');
  const endedSessions = sessions.filter((s) => s.status === 'ended');

  return (
    <div className="min-h-screen" style={{ background: '#060912' }}>
      <header
        className="sticky top-0 z-40 border-b px-6 py-4"
        style={{ background: 'rgba(6,9,18,0.9)', backdropFilter: 'blur(20px)', borderColor: 'rgba(99,102,241,0.15)' }}
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #6366f1, #22d3ee)' }}
            >
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
              </svg>
            </div>
            <span className="font-bold text-white text-lg">SupportCall</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{ background: 'rgba(255,255,255,0.04)' }}>
              <div className="w-2 h-2 rounded-full" style={{ background: '#10b981' }} />
              <span className="text-xs text-slate-400">{user?.name || user?.email || 'Agent'}</span>
            </div>
            <button
              id="new-session-btn"
              onClick={() => setShowCreate(true)}
              className="btn-primary flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New Session
            </button>
            <button onClick={handleLogout} className="btn-ghost text-xs py-2">Logout</button>
          </div>
        </div>
      </header>

      {copyToast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 px-4 py-2 rounded-xl text-sm font-medium animate-slide-up"
          style={{
            transform: 'translateX(-50%)',
            background: 'rgba(16,185,129,0.9)',
            color: 'white',
            backdropFilter: 'blur(10px)',
          }}
        >
          {copyToast}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-3 gap-4 mb-8">
          {[
            { label: 'Active', value: activeSessions.length, color: '#10b981', bg: 'rgba(16,185,129,0.1)' },
            { label: 'Waiting', value: waitingSessions.length, color: '#f59e0b', bg: 'rgba(245,158,11,0.1)' },
            { label: 'Total Today', value: sessions.length, color: '#6366f1', bg: 'rgba(99,102,241,0.1)' },
          ].map((stat) => (
            <div key={stat.label} className="glass-card p-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl font-bold" style={{ background: stat.bg, color: stat.color }}>
                {stat.value}
              </div>
              <div>
                <p className="text-slate-400 text-xs">{stat.label}</p>
                <p className="text-white font-semibold">{stat.label === 'Active' ? 'Sessions' : stat.label === 'Waiting' ? 'Customers' : 'Sessions'}</p>
              </div>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="glass-card p-5 h-44 skeleton" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-24">
            <div
              className="inline-flex items-center justify-center w-20 h-20 rounded-2xl mb-6"
              style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)' }}
            >
              <svg className="w-10 h-10" style={{ color: '#6366f1' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-white mb-2">No sessions yet</h2>
            <p className="text-slate-400 mb-6">Create a session and share the invite link with your customer.</p>
            <button onClick={() => setShowCreate(true)} className="btn-primary">Create First Session</button>
          </div>
        ) : (
          <div className="space-y-8">
            {activeSessions.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Active</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeSessions.map((s) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      inviteLink={inviteLinks[s.id] || (s.invite_token ? `${window.location.origin}/join/${s.invite_token}` : '')}
                      onEnterRoom={handleEnterRoom}
                      onEndSession={handleEndSession}
                      onCopyInvite={handleCopyInvite}
                      onDownloadRecording={handleDownloadRecording}
                    />
                  ))}
                </div>
              </section>
            )}

            {waitingSessions.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Waiting for Customer</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {waitingSessions.map((s) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      inviteLink={inviteLinks[s.id] || (s.invite_token ? `${window.location.origin}/join/${s.invite_token}` : '')}
                      onEnterRoom={handleEnterRoom}
                      onEndSession={handleEndSession}
                      onCopyInvite={handleCopyInvite}
                      onDownloadRecording={handleDownloadRecording}
                    />
                  ))}
                </div>
              </section>
            )}

            {endedSessions.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Ended</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {endedSessions.slice(0, 6).map((s) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      inviteLink=''
                      onEnterRoom={handleEnterRoom}
                      onEndSession={handleEndSession}
                      onCopyInvite={handleCopyInvite}
                      onDownloadRecording={handleDownloadRecording}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {showCreate && (
        <CreateSessionModal
          onClose={() => setShowCreate(false)}
          onCreate={handleCreateSession}
        />
      )}
    </div>
  );
}
