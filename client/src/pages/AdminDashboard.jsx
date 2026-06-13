import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import http from '../api/http';

function StatCard({ label, value, sub, color, icon }) {
  return (
    <div className="glass-card p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-slate-400 text-sm">{label}</span>
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ background: `${color}20`, color }}
        >
          {icon}
        </div>
      </div>
      <p className="text-3xl font-bold text-white">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

function AgentRow({ agent, onDeactivate, onResetPassword }) {
  return (
    <div
      className="flex items-center justify-between p-4 rounded-xl transition-colors"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(99,102,241,0.08)' }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold"
          style={{ background: 'linear-gradient(135deg, #6366f1, #4f46e5)', color: 'white' }}
        >
          {agent.name?.charAt(0)?.toUpperCase() || agent.email?.charAt(0)?.toUpperCase() || '?'}
        </div>
        <div>
          <p className="font-medium text-white text-sm">{agent.name || '—'}</p>
          <p className="text-xs text-slate-400">{agent.email}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span
          className={agent.active !== false ? 'status-active' : 'status-ended'}
        >
          {agent.active !== false ? 'Active' : 'Inactive'}
        </span>
        <div className="flex gap-2">
          <button
            className="btn-ghost text-xs py-1.5 px-3"
            onClick={() => onResetPassword(agent.id)}
          >
            Reset PW
          </button>
          <button
            className="text-xs px-3 py-1.5 rounded-lg transition-colors"
            style={{
              background: agent.active !== false ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
              color: agent.active !== false ? '#ef4444' : '#10b981',
              border: `1px solid ${agent.active !== false ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)'}`,
            }}
            onClick={() => onDeactivate(agent.id, agent.active !== false)}
          >
            {agent.active !== false ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CreateAgentModal({ onClose, onCreate }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'agent' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await onCreate(form);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create agent');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
      <div className="glass-card w-full max-w-md p-6 animate-slide-up">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">Create Agent</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Full name</label>
            <input
              type="text"
              className="input-field"
              placeholder="Jane Smith"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Email</label>
            <input
              type="email"
              className="input-field"
              placeholder="jane@support.local"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Password</label>
            <input
              type="password"
              className="input-field"
              placeholder="Min. 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
              minLength={8}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">Role</label>
            <select
              className="input-field"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="agent">Agent</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">Cancel</button>
            <button
              id="create-agent-btn"
              type="submit"
              className="btn-primary flex-1 flex items-center justify-center gap-2"
              disabled={loading}
            >
              {loading ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : 'Create Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [agents, setAgents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateAgent, setShowCreateAgent] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchData = async () => {
    try {
      const [statsRes, agentsRes, sessionsRes] = await Promise.all([
        http.get('/admin/stats'),
        http.get('/admin/agents'),
        http.get('/admin/sessions'),
      ]);
      setStats(statsRes.data);
      setAgents(agentsRes.data.agents || []);
      setSessions(sessionsRes.data.sessions || []);
    } catch (err) {
      console.error('Admin fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchRecordings = async () => {
    try {
      const res = await http.get('/admin/recordings');
      setRecordings(res.data.recordings || []);
    } catch (err) {
      console.error('Recordings fetch error:', err);
    }
  };

  useEffect(() => {
    if (activeTab === 'recordings') fetchRecordings();
  }, [activeTab]);

  const handleCreateAgent = async (data) => {
    await http.post('/admin/agents', data);
    await fetchData();
    showToast('Agent created successfully');
  };

  const handleDeactivate = async (agentId, isActive) => {
    try {
      await http.patch(`/admin/agents/${agentId}`, { active: !isActive });
      await fetchData();
      showToast(`Agent ${isActive ? 'deactivated' : 'activated'}`);
    } catch (err) {
      console.error('Toggle agent error:', err);
    }
  };

  const handleResetPassword = async (agentId) => {
    const newPassword = prompt('Enter new password (min 8 chars):');
    if (!newPassword || newPassword.length < 8) return;
    try {
      await http.patch(`/admin/agents/${agentId}`, { password: newPassword });
      showToast('Password updated');
    } catch (err) {
      console.error('Reset PW error:', err);
    }
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/login');
  };

  const formatDuration = (seconds) => {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
  };

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'agents', label: 'Agents' },
    { id: 'sessions', label: 'Sessions' },
    { id: 'recordings', label: 'Recordings' },
  ];

  return (
    <div className="min-h-screen" style={{ background: '#060912' }}>
      {/* Header */}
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
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div>
              <span className="font-bold text-white">SupportCall</span>
              <span className="ml-2 text-xs px-2 py-0.5 rounded-full" style={{ background: 'rgba(99,102,241,0.2)', color: '#818cf8' }}>Admin</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              id="create-agent-header-btn"
              onClick={() => setShowCreateAgent(true)}
              className="btn-primary flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
              Add Agent
            </button>
            <button onClick={handleLogout} className="btn-ghost text-xs py-2">Logout</button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 px-4 py-2 rounded-xl text-sm font-medium animate-slide-up"
          style={{ transform: 'translateX(-50%)', background: 'rgba(16,185,129,0.9)', color: 'white', backdropFilter: 'blur(10px)' }}
        >
          {toast}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b px-6" style={{ borderColor: 'rgba(99,102,241,0.1)' }}>
        <div className="max-w-7xl mx-auto flex gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="px-4 py-3 text-sm font-medium transition-colors relative"
              style={{ color: activeTab === tab.id ? '#818cf8' : '#64748b' }}
            >
              {tab.label}
              {activeTab === tab.id && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                  style={{ background: '#6366f1' }}
                />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {loading ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="glass-card h-28 skeleton" />)}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard
                  label="Total Sessions"
                  value={stats?.totalSessions ?? '—'}
                  color="#6366f1"
                  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" /></svg>}
                />
                <StatCard
                  label="Active Now"
                  value={stats?.activeSessions ?? '—'}
                  color="#10b981"
                  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728m-9.9-2.829a5 5 0 010-7.07m7.072 0a5 5 0 010 7.07M13 12a1 1 0 11-2 0 1 1 0 012 0z" /></svg>}
                />
                <StatCard
                  label="Total Agents"
                  value={stats?.totalAgents ?? '—'}
                  color="#22d3ee"
                  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>}
                />
                <StatCard
                  label="Avg Duration"
                  value={stats?.avgDuration ? `${Math.round(stats.avgDuration / 60)}m` : '—'}
                  color="#f59e0b"
                  icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                />
              </div>
            )}

            {/* Recent sessions table */}
            <div className="glass-card overflow-hidden">
              <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(99,102,241,0.1)' }}>
                <h2 className="font-semibold text-white">Recent Sessions</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
                      {['Title', 'Agent', 'Customer', 'Status', 'Duration', 'Started'].map((h) => (
                        <th key={h} className="px-5 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.slice(0, 10).map((s) => (
                      <tr
                        key={s.id}
                        className="transition-colors"
                        style={{ borderBottom: '1px solid rgba(99,102,241,0.05)' }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <td className="px-5 py-3 text-sm text-white font-medium">{s.title || 'Support Session'}</td>
                        <td className="px-5 py-3 text-sm text-slate-400">{s.agentName || '—'}</td>
                        <td className="px-5 py-3 text-sm text-slate-400">{s.customerName || '—'}</td>
                        <td className="px-5 py-3">
                          <span className={s.status === 'active' ? 'status-active' : s.status === 'waiting' ? 'status-waiting' : 'status-ended'}>
                            {s.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-sm text-slate-400">{formatDuration(s.durationSeconds)}</td>
                        <td className="px-5 py-3 text-sm text-slate-400">
                          {new Date(s.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                    {sessions.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-slate-500 text-sm">No sessions yet</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Agents Tab */}
        {activeTab === 'agents' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-white">Agents ({agents.length})</h2>
              <button onClick={() => setShowCreateAgent(true)} className="btn-primary text-sm flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add Agent
              </button>
            </div>
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => <div key={i} className="h-16 rounded-xl skeleton" />)}
              </div>
            ) : (
              <div className="space-y-3">
                {agents.map((agent) => (
                  <AgentRow
                    key={agent.id}
                    agent={agent}
                    onDeactivate={handleDeactivate}
                    onResetPassword={handleResetPassword}
                  />
                ))}
                {agents.length === 0 && (
                  <div className="text-center py-12 text-slate-500 text-sm">No agents yet</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Sessions Tab */}
        {activeTab === 'sessions' && (
          <div className="glass-card overflow-hidden">
            <div className="px-5 py-4 border-b" style={{ borderColor: 'rgba(99,102,241,0.1)' }}>
              <h2 className="font-semibold text-white">All Sessions ({sessions.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(99,102,241,0.1)' }}>
                    {['Title', 'Agent', 'Customer', 'Status', 'Recording', 'Duration', 'Started'].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr
                      key={s.id}
                      className="transition-colors"
                      style={{ borderBottom: '1px solid rgba(99,102,241,0.05)' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <td className="px-5 py-3 text-sm text-white font-medium">{s.title || 'Support Session'}</td>
                      <td className="px-5 py-3 text-sm text-slate-400">{s.agentName || '—'}</td>
                      <td className="px-5 py-3 text-sm text-slate-400">{s.customerName || '—'}</td>
                      <td className="px-5 py-3">
                        <span className={s.status === 'active' ? 'status-active' : s.status === 'waiting' ? 'status-waiting' : 'status-ended'}>
                          {s.status}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        {s.recordingEnabled ? (
                          <span className="text-xs" style={{ color: '#ef4444' }}>● Yes</span>
                        ) : (
                          <span className="text-xs text-slate-600">No</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-sm text-slate-400">{formatDuration(s.durationSeconds)}</td>
                      <td className="px-5 py-3 text-sm text-slate-400">
                        {new Date(s.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {sessions.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-slate-500 text-sm">No sessions found</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recordings Tab */}
        {activeTab === 'recordings' && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white mb-2">Recordings ({recordings.length})</h2>
            {recordings.length === 0 ? (
              <div className="text-center py-16 glass-card">
                <svg className="w-12 h-12 mx-auto mb-3 opacity-30" style={{ color: '#6366f1' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                </svg>
                <p className="text-slate-500 text-sm">No recordings yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {recordings.map((rec) => (
                  <div key={rec.id} className="glass-card p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <p className="font-medium text-white text-sm">{rec.sessionTitle || 'Recording'}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{new Date(rec.createdAt).toLocaleString()}</p>
                      </div>
                      <span className="px-2 py-1 rounded-lg text-xs" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.2)' }}>
                        REC
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-400 mb-4">
                      <span>{formatDuration(rec.durationSeconds)}</span>
                      {rec.fileSizeMb && <span>{rec.fileSizeMb} MB</span>}
                    </div>
                    {rec.downloadUrl && (
                      <a
                        href={rec.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost w-full text-center text-xs py-2 block"
                      >
                        Download
                      </a>
                    )}
                    {rec.aiSummary && (
                      <div className="mt-3 p-3 rounded-xl text-xs text-slate-400" style={{ background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.1)' }}>
                        <p className="font-semibold text-slate-300 mb-1">AI Summary</p>
                        <p className="line-clamp-3">{rec.aiSummary}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {showCreateAgent && (
        <CreateAgentModal
          onClose={() => setShowCreateAgent(false)}
          onCreate={handleCreateAgent}
        />
      )}
    </div>
  );
}
