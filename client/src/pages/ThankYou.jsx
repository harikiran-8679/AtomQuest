import { useState, useEffect } from 'react';
import PostCallSummary from '../components/PostCallSummary';
import toast from 'react-hot-toast';

export default function ThankYou() {
  const sessionId    = localStorage.getItem('lastSessionId');
  const sessionTitle = localStorage.getItem('lastSessionTitle') || 'Support Session';
  const [rating, setRating]   = useState(0);
  const [hovered, setHovered] = useState(0);
  const [chatLoading, setChatLoading] = useState(false);

  // Animate in
  const [visible, setVisible] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVisible(true), 50); return () => clearTimeout(t); }, []);

  const downloadChat = async () => {
    if (!sessionId) { toast.error('Session info not found'); return; }
    setChatLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/sessions/${sessionId}/chat`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      const messages = data.messages || [];
      const lines = [
        `Chat Transcript — ${sessionTitle}`,
        `Downloaded: ${new Date().toLocaleString()}`,
        '─'.repeat(50),
        '',
        ...messages.map((m) =>
          `[${new Date(m.created_at).toLocaleTimeString()}] ${m.sender_name} (${m.sender_role}): ${m.content}`
        ),
        messages.length === 0 ? '(No messages in this session)' : '',
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `chat-${sessionTitle.replace(/\s+/g, '-')}-${(sessionId || 'session').slice(0, 8)}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Chat transcript downloaded!');
    } catch {
      toast.error('Could not download chat history');
    } finally {
      setChatLoading(false);
    }
  };

  const starColor = (i) => {
    if (i <= (hovered || rating)) return '#f59e0b';
    return 'rgba(255,255,255,0.15)';
  };

  return (
    <div
      className="min-h-screen overflow-y-auto"
      style={{ background: 'radial-gradient(ellipse at 30% 20%, rgba(99,102,241,0.1) 0%, rgba(16,185,129,0.06) 40%, #060912 70%)' }}
    >
      <div
        className="max-w-xl mx-auto px-6 py-12"
        style={{
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0)' : 'translateY(24px)',
          transition: 'opacity 0.5s ease, transform 0.5s ease',
        }}
      >
        {/* Hero */}
        <div className="text-center mb-8">
          <div
            className="inline-flex items-center justify-center w-24 h-24 rounded-full mb-6"
            style={{
              background: 'rgba(16,185,129,0.1)',
              border: '2px solid rgba(16,185,129,0.35)',
              boxShadow: '0 0 40px rgba(16,185,129,0.15)',
              animation: 'scalePop 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
            }}
          >
            <svg className="w-12 h-12" style={{ color: '#10b981' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <h1 className="text-3xl font-bold text-white mb-2">Thank You!</h1>
          <p className="text-slate-400 text-base">
            Your support session has ended. We hope your issue was resolved.
          </p>
          {sessionTitle && (
            <p className="text-sm mt-2" style={{ color: '#6366f1' }}>Session: <span className="font-semibold text-white">{sessionTitle}</span></p>
          )}
        </div>

        {/* Action buttons */}
        <div
          className="p-5 rounded-2xl flex flex-col gap-3 mb-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}
        >
          {sessionId && (
            <button
              onClick={downloadChat}
              disabled={chatLoading}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm transition-all"
              style={{
                background: chatLoading ? 'rgba(99,102,241,0.2)' : 'rgba(99,102,241,0.12)',
                border: '1px solid rgba(99,102,241,0.3)',
                color: '#a5b4fc',
                cursor: chatLoading ? 'not-allowed' : 'pointer',
              }}
            >
              {chatLoading ? (
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              )}
              {chatLoading ? 'Downloading…' : 'Download Chat Transcript'}
            </button>
          )}

          <button
            onClick={() => window.close()}
            className="w-full py-3 rounded-xl text-sm font-medium transition-all"
            style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.09)',
              color: '#64748b',
              cursor: 'pointer',
            }}
          >
            Close Window
          </button>
        </div>

        {/* Rating */}
        <div
          className="p-5 rounded-2xl text-center mb-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}
        >
          <p className="text-slate-400 text-sm mb-3 font-medium">How was your support experience?</p>
          <div className="flex justify-center gap-2">
            {[1,2,3,4,5].map((i) => (
              <button
                key={i}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(0)}
                onClick={() => { setRating(i); toast.success(i >= 4 ? 'Thank you for the kind rating! 🌟' : 'Thank you for your feedback!'); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', transition: 'transform 0.1s' }}
                className={i <= (hovered || rating) ? 'scale-110' : ''}
              >
                <svg width="32" height="32" viewBox="0 0 24 24" fill={starColor(i)}>
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                </svg>
              </button>
            ))}
          </div>
          {rating > 0 && (
            <p className="text-xs mt-2 text-slate-500">
              {rating === 5 ? '⭐ Excellent!' : rating === 4 ? '😊 Great!' : rating === 3 ? '👍 Good' : rating <= 2 ? '📝 We\'ll improve!' : ''}
            </p>
          )}
        </div>

        {/* AI Summary (customer view — no download button) */}
        {sessionId && <PostCallSummary sessionId={sessionId} isCustomer={true} />}

        <p className="text-center text-xs text-slate-600 mt-8">
          AtomQuest Support Platform · You can safely close this window
        </p>
      </div>

      <style>{`
        @keyframes scalePop {
          0%   { transform: scale(0.5); opacity: 0; }
          100% { transform: scale(1);   opacity: 1; }
        }
      `}</style>
    </div>
  );
}
