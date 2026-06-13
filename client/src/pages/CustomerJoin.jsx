import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import http from '../api/http';
import DeviceSettings from '../components/DeviceSettings';

export default function CustomerJoin() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [validating, setValidating] = useState(true);
  const [sessionInfo, setSessionInfo] = useState(null);
  const [invalidReason, setInvalidReason] = useState('');
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [showDeviceCheck, setShowDeviceCheck] = useState(false);
  const [previewStream, setPreviewStream] = useState(null);

  useEffect(() => {
    validateToken();
    return () => {
      // Cleanup preview stream on unmount
      if (previewStream) {
        previewStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [token]);

  // Start preview stream when device check is opened
  useEffect(() => {
    if (showDeviceCheck && !previewStream) {
      navigator.mediaDevices
        .getUserMedia({ audio: true, video: true })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: true, video: false }))
        .then((s) => setPreviewStream(s))
        .catch(() => {});
    }
    if (!showDeviceCheck && previewStream) {
      previewStream.getTracks().forEach((t) => t.stop());
      setPreviewStream(null);
    }
  }, [showDeviceCheck]);

  const validateToken = async () => {
    try {
      const res = await http.get(`/invite/${token}`);
      if (res.data.valid) {
        setSessionInfo(res.data);
      } else {
        setInvalidReason(res.data.reason);
      }
    } catch (err) {
      setInvalidReason('error');
    } finally {
      setValidating(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setJoining(true);
    setError('');

    // Stop preview stream before joining
    if (previewStream) {
      previewStream.getTracks().forEach((t) => t.stop());
      setPreviewStream(null);
    }

    try {
      const res = await http.post(`/invite/${token}/join`, { name: name.trim() });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify({ name: name.trim(), role: 'customer', sessionId: res.data.sessionId }));
      navigate(`/room/${res.data.sessionId}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to join. Please try again.');
    } finally {
      setJoining(false);
    }
  };

  const getErrorMessage = (reason) => {
    switch (reason) {
      case 'expired': return 'This invite link has expired. Please ask the agent for a new one.';
      case 'session_ended': return 'This support session has ended.';
      case 'not_found': return 'This invite link is invalid or does not exist.';
      default: return 'Unable to validate this invite link. Please contact support.';
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden" style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(34, 211, 238, 0.1) 0%, #060912 60%)' }}>
      <div className="absolute top-1/3 -right-32 w-80 h-80 rounded-full opacity-15 blur-3xl" style={{ background: 'radial-gradient(circle, #22d3ee, transparent)' }} />
      <div className="absolute bottom-1/3 -left-32 w-80 h-80 rounded-full opacity-15 blur-3xl" style={{ background: 'radial-gradient(circle, #6366f1, transparent)' }} />

      <div className="w-full max-w-md px-6 animate-slide-up">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4" style={{ background: 'linear-gradient(135deg, #22d3ee, #6366f1)', boxShadow: '0 0 40px rgba(34,211,238,0.3)' }}>
            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white">Join Support Call</h1>
          <p className="text-slate-400 mt-1 text-sm">You've been invited to a video support session</p>
        </div>

        {validating ? (
          <div className="glass-card p-10 text-center">
            <div className="flex justify-center">
              <svg className="animate-spin h-8 w-8" style={{ color: '#22d3ee' }} viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            </div>
            <p className="text-slate-400 mt-4">Validating invite link...</p>
          </div>
        ) : invalidReason ? (
          <div className="glass-card p-8 text-center">
            <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'rgba(239,68,68,0.1)' }}>
              <svg className="w-8 h-8" style={{ color: '#ef4444' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-white mb-2">Link Unavailable</h2>
            <p className="text-slate-400 text-sm">{getErrorMessage(invalidReason)}</p>
          </div>
        ) : (
          <div className="glass-card p-8">
            {sessionInfo && (
              <div className="mb-6 p-4 rounded-xl" style={{ background: 'rgba(34,211,238,0.05)', border: '1px solid rgba(34,211,238,0.2)' }}>
                <p className="text-sm text-slate-400">You're joining a session with</p>
                <p className="text-lg font-semibold text-white mt-1">{sessionInfo.agentName}</p>
                {sessionInfo.title && <p className="text-sm text-slate-400 mt-1">{sessionInfo.title}</p>}
              </div>
            )}

            {error && (
              <div className="mb-5 px-4 py-3 rounded-xl text-sm" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171' }}>
                {error}
              </div>
            )}

            <form onSubmit={handleJoin} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">Your name</label>
                <input
                  id="customer-name-input"
                  type="text"
                  className="input-field"
                  placeholder="Enter your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                  maxLength={100}
                />
              </div>

              {/* Device Check Section */}
              <div>
                <button
                  type="button"
                  id="toggle-device-check-btn"
                  onClick={() => setShowDeviceCheck((v) => !v)}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm transition-all"
                  style={{
                    background: showDeviceCheck ? 'rgba(99,102,241,0.1)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${showDeviceCheck ? 'rgba(99,102,241,0.3)' : 'rgba(255,255,255,0.07)'}`,
                    color: showDeviceCheck ? '#818cf8' : '#94a3b8',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                    </svg>
                    Check camera & microphone
                  </div>
                  <svg
                    className="w-4 h-4 transition-transform duration-200"
                    style={{ transform: showDeviceCheck ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {showDeviceCheck && (
                  <div className="mt-3 animate-slide-up">
                    <DeviceSettings
                      stream={previewStream}
                      onClose={() => setShowDeviceCheck(false)}
                      compact={false}
                    />
                  </div>
                )}
              </div>

              <button
                id="join-call-btn"
                type="submit"
                className="btn-primary w-full flex items-center justify-center gap-2"
                style={{ background: 'linear-gradient(135deg, #22d3ee, #06b6d4)', boxShadow: '0 4px 15px rgba(34,211,238,0.3)' }}
                disabled={joining || !name.trim()}
              >
                {joining ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Joining...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                    </svg>
                    Join Call
                  </>
                )}
              </button>
            </form>
            <p className="text-xs text-slate-500 text-center mt-4">No account required. Your browser will ask for camera and microphone access.</p>
          </div>
        )}
      </div>
    </div>
  );
}
