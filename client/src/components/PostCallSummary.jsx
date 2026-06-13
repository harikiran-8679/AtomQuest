import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';

const sentimentConfig = {
  positive: { emoji: '😊', label: 'Positive', color: '#10b981', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.3)' },
  neutral:  { emoji: '😐', label: 'Neutral',  color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.3)' },
  negative: { emoji: '😞', label: 'Negative', color: '#ef4444', bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.3)'  },
};

function Skeleton() {
  return (
    <div className="animate-pulse space-y-3">
      <div className="h-4 rounded" style={{ background: 'rgba(255,255,255,0.06)', width: '60%' }} />
      <div className="h-4 rounded" style={{ background: 'rgba(255,255,255,0.06)', width: '85%' }} />
      <div className="h-4 rounded" style={{ background: 'rgba(255,255,255,0.06)', width: '45%' }} />
    </div>
  );
}

export default function PostCallSummary({ sessionId, isCustomer = false }) {
  const [recording, setRecording] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showTranscript, setShowTranscript] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const fetchRecording = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`/api/sessions/${sessionId}/recording`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      setRecording(data.recording);
    } catch (_) {}
    finally { setLoading(false); }
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    fetchRecording();
  }, [sessionId, fetchRecording]);

  // Poll every 5s while processing
  useEffect(() => {
    if (!recording || recording.status !== 'processing') return;
    const interval = setInterval(fetchRecording, 5000);
    return () => clearInterval(interval);
  }, [recording, fetchRecording]);

  const downloadRecording = async () => {
    if (!recording?.id) return;
    setDownloading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/recordings/${recording.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `recording-${sessionId.slice(0, 8)}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Download started!');
    } catch (err) {
      toast.error('Download failed: ' + err.message);
    } finally {
      setDownloading(false);
    }
  };

  const cardStyle = {
    background: 'linear-gradient(135deg, rgba(99,102,241,0.06), rgba(15,21,37,0.95))',
    border: '1px solid rgba(99,102,241,0.2)',
    borderRadius: '16px',
    padding: '24px',
    marginTop: '24px',
  };

  if (loading) {
    return (
      <div style={cardStyle}>
        <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
          <span>🤖 AI Call Summary</span>
          <span className="text-xs text-slate-400 font-normal">Loading...</span>
        </h3>
        <Skeleton />
      </div>
    );
  }

  if (!recording) return null;

  if (recording.status === 'processing') {
    return (
      <div style={cardStyle}>
        <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
          <span>🤖 AI Call Summary</span>
          <span className="animate-pulse text-xs font-normal" style={{ color: '#f59e0b' }}>● Processing recording…</span>
        </h3>
        <Skeleton />
        <p className="text-xs text-slate-500 mt-4">AI summary will appear here shortly. Page auto-updates.</p>
      </div>
    );
  }

  if (recording.status === 'failed') {
    return (
      <div style={cardStyle}>
        <h3 className="text-white font-semibold mb-2">🤖 AI Call Summary</h3>
        <p className="text-sm text-slate-400">Recording failed — no summary available.</p>
      </div>
    );
  }

  let summary = null;
  try {
    summary = recording.ai_summary ? JSON.parse(recording.ai_summary) : null;
  } catch (_) {
    summary = null;
  }

  const sentiment = sentimentConfig[summary?.sentiment] || sentimentConfig.neutral;

  return (
    <div style={cardStyle}>
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-white font-bold text-lg flex items-center gap-2">
          🤖 AI Call Summary
        </h3>
        {!isCustomer && recording.status === 'ready' && (
          <button
            onClick={downloadRecording}
            disabled={downloading}
            className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-lg transition-all"
            style={{
              background: downloading ? 'rgba(99,102,241,0.3)' : 'rgba(99,102,241,0.15)',
              border: '1px solid rgba(99,102,241,0.35)',
              color: '#a5b4fc',
              cursor: downloading ? 'not-allowed' : 'pointer',
            }}
          >
            {downloading ? (
              <svg className="w-3 h-3 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
              </svg>
            ) : (
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            )}
            {downloading ? 'Downloading…' : 'Download Recording'}
          </button>
        )}
      </div>

      {!summary ? (
        <p className="text-sm text-slate-400">Summary not available for this recording.</p>
      ) : (
        <div className="space-y-4">
          {/* Sentiment */}
          <div className="flex items-center gap-3">
            <span
              className="px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5"
              style={{ background: sentiment.bg, border: `1px solid ${sentiment.border}`, color: sentiment.color }}
            >
              {sentiment.emoji} {sentiment.label} Sentiment
            </span>
            {summary.duration_summary && (
              <span className="text-xs text-slate-500 italic">{summary.duration_summary}</span>
            )}
          </div>

          {/* Issue */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#6366f1' }}>Customer Issue</p>
            <p className="text-sm text-slate-300 leading-relaxed">{summary.issue}</p>
          </div>

          {/* Resolution */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#10b981' }}>Resolution</p>
            <p className="text-sm text-slate-300 leading-relaxed">{summary.resolution}</p>
          </div>

          {/* Action Items */}
          {summary.action_items?.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#f59e0b' }}>Action Items</p>
              <ul className="space-y-1">
                {summary.action_items.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                    <span style={{ color: '#f59e0b', marginTop: '2px', flexShrink: 0 }}>•</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Transcript toggle */}
          {recording.transcript && (
            <div>
              <button
                onClick={() => setShowTranscript(v => !v)}
                className="text-xs font-medium flex items-center gap-1.5 transition-colors"
                style={{ color: '#94a3b8' }}
              >
                <svg className={`w-3.5 h-3.5 transition-transform ${showTranscript ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
                {showTranscript ? 'Hide' : 'View'} Full Transcript
              </button>
              {showTranscript && (
                <textarea
                  readOnly
                  value={recording.transcript}
                  className="w-full mt-2 text-xs rounded-lg p-3 resize-none"
                  rows={8}
                  style={{
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: '#94a3b8',
                    fontFamily: 'monospace',
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
