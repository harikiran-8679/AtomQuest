import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSocket } from '../hooks/useSocket';
import { useMediasoup } from '../hooks/useMediasoup';
import { useNetworkQuality } from '../hooks/useNetworkQuality';
import VideoTile from '../components/VideoTile';
import ChatPanel from '../components/ChatPanel';
import DeviceSettings from '../components/DeviceSettings';
import http from '../api/http';
import toast from 'react-hot-toast';

function NetworkIndicator({ quality }) {
  const bars = [1, 2, 3];
  const color = quality === 3 ? '#10b981' : quality === 2 ? '#f59e0b' : '#ef4444';
  const label = quality === 3 ? 'Good' : quality === 2 ? 'Fair' : quality === 1 ? 'Poor' : '—';
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-end gap-0.5 h-3.5">
        {bars.map((bar) => (
          <div
            key={bar}
            style={{
              width: 4, borderRadius: 2,
              height: `${bar * 33}%`,
              background: quality >= bar ? color : 'rgba(255,255,255,0.12)',
              transition: 'background 0.3s',
            }}
          />
        ))}
      </div>
      <span className="text-xs" style={{ color: quality ? color : '#475569' }}>{label}</span>
    </div>
  );
}

function CtrlBtn({ id, onClick, active, danger, icon, label, title, badge }) {
  return (
    <div className="flex flex-col items-center gap-1" title={title}>
      <div className="relative">
        <button
          id={id}
          onClick={onClick}
          className="w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-150 hover:scale-105 active:scale-95"
          style={{
            background: active
              ? danger ? 'linear-gradient(135deg,#ef4444,#dc2626)' : 'rgba(99,102,241,0.3)'
              : 'rgba(255,255,255,0.07)',
            boxShadow: active
              ? danger ? '0 0 18px rgba(239,68,68,0.4)' : '0 0 18px rgba(99,102,241,0.35)'
              : 'none',
            border: `1px solid ${active ? (danger ? 'rgba(239,68,68,0.4)' : 'rgba(99,102,241,0.35)') : 'rgba(255,255,255,0.07)'}`,
          }}
        >
          {icon}
        </button>
        {badge > 0 && (
          <span
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-white flex items-center justify-center"
            style={{ background: '#ef4444', fontSize: '9px' }}
          >
            {badge}
          </span>
        )}
      </div>
      {label && <span className="text-xs text-slate-500 leading-none">{label}</span>}
    </div>
  );
}

export default function CallRoom() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { connect } = useSocket();
  const [socket, setSocket] = useState(null);
  const [user, setUser] = useState(null);
  const [sessionInfo, setSessionInfo] = useState(null);
  const [showChat, setShowChat] = useState(false);
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [recording, setRecording] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reconnectBanner, setReconnectBanner] = useState(null);
  const [showNotes, setShowNotes] = useState(false);
  const [isScreenSharingLocal, setIsScreenSharingLocal] = useState(false);
  const [pinnedId, setPinnedId] = useState(null); // 'local' | peerId | null
  const [uploadingRecording, setUploadingRecording] = useState(false);
  const joinedRef = useRef(false);
  // Browser-based recording refs
  const mediaRecorderRef = useRef(null);
  const recordingChunksRef = useRef([]);
  const recordingIdRef = useRef(null);
  const recordingStartTimeRef = useRef(null);
  const audioCtxRef = useRef(null);

  // Session notes — persisted to localStorage per session
  const noteKey = `session-notes-${sessionId}`;
  const [notes, setNotes] = useState(() => {
    try { return localStorage.getItem(noteKey) || ''; } catch { return ''; }
  });
  const saveNote = (val) => { setNotes(val); try { localStorage.setItem(noteKey, val); } catch {} };

  const {
    localStream, remoteStreams,
    audioMuted, videoOff, mediaError,
    isJoined, isScreenSharing, joinCall, toggleAudio, toggleVideo,
    leaveCall, switchCamera, switchMicrophone, sendTransport,
    startScreenShare, stopScreenShare,
  } = useMediasoup(socket);

  const networkQuality = useNetworkQuality(sendTransport);
  const isAgent = user?.role === 'agent' || user?.role === 'admin';

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) { try { setUser(JSON.parse(stored)); } catch (_) {} }
  }, []);

  useEffect(() => {
    if (!user) return;
    const s = connect();
    setSocket(s);

    s?.on('sessionEnded', () => {
      leaveCall();
      navigate(user?.role === 'customer' ? '/thank-you' : '/dashboard');
    });
    s?.on('recordingStarted', () => setRecording(true));
    s?.on('recordingStopped', () => setRecording(false));
    s?.on('peerTemporarilyLeft', ({ peerName, graceSeconds }) => {
      setReconnectBanner({ peerName, graceSeconds });
      setTimeout(() => setReconnectBanner(null), graceSeconds * 1000);
    });

    return () => {
      s?.off('sessionEnded');
      s?.off('recordingStarted');
      s?.off('recordingStopped');
      s?.off('peerTemporarilyLeft');
    };
  }, [user]);

  useEffect(() => {
    if (!socket || !user || joinedRef.current) return;
    const fetchAndJoin = async () => {
      try {
        const res = await http.get(`/sessions/${sessionId}`);
        setSessionInfo(res.data.session);
        // Save for ThankYou page
        localStorage.setItem('lastSessionId', sessionId);
        localStorage.setItem('lastSessionTitle', res.data.session?.title || 'Support Session');
        joinedRef.current = true;
        await joinCall(sessionId, user.name || user.email, user.role || 'agent');
      } catch (err) {
        console.error('Failed to load/join session:', err);
      }
    };
    fetchAndJoin();
  }, [socket, user, sessionId, joinCall]);

  useEffect(() => {
    if (!isJoined) return;
    const iv = setInterval(() => setCallDuration((d) => d + 1), 1000);
    return () => clearInterval(iv);
  }, [isJoined]);

  useEffect(() => {
    if (!socket) return;
    const h = () => { if (!showChat) setUnreadCount((c) => c + 1); };
    socket.on('newMessage', h);
    return () => socket.off('newMessage', h);
  }, [socket, showChat]);

  useEffect(() => { if (showChat) setUnreadCount(0); }, [showChat]);

  const fmt = (s) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
    return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
  };

  const handleLeave = () => {
    setCallDuration(0);
    leaveCall();
    navigate(user?.role === 'customer' ? '/thank-you' : '/dashboard');
  };

  const handleEndSession = async () => {
    if (!confirm('End this session for everyone?')) return;
    // Auto-stop recording if active
    if (recording) {
      try { await http.post(`/sessions/${sessionId}/record/stop`); } catch (_) {}
      setRecording(false);
    }
    try { await http.post(`/sessions/${sessionId}/end`); } catch (_) {}
    setCallDuration(0);
    leaveCall();
    navigate('/dashboard');
  };

  const handleStartRecording = async () => {
    try {
      // 1. Create recording row in DB, get recordingId
      const { data } = await http.post(`/sessions/${sessionId}/record/start`);
      const recId = data.recording.id;
      recordingIdRef.current = recId;
      recordingChunksRef.current = [];

      // 2. Build mixed audio stream (local + all remote)
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtxRef.current = audioCtx;
      const dest = audioCtx.createMediaStreamDestination();

      if (localStream) {
        const localAudioTracks = localStream.getAudioTracks();
        if (localAudioTracks.length > 0) {
          const src = audioCtx.createMediaStreamSource(new MediaStream(localAudioTracks));
          src.connect(dest);
        }
      }
      for (const [, peer] of remoteStreams) {
        if (peer.audio) {
          try {
            const src = audioCtx.createMediaStreamSource(new MediaStream([peer.audio]));
            src.connect(dest);
          } catch (_) {}
        }
      }

      // 3. Start MediaRecorder on the mixed stream
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const mr = new MediaRecorder(dest.stream, { mimeType });
      mediaRecorderRef.current = mr;
      recordingStartTimeRef.current = Date.now();

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordingChunksRef.current.push(e.data);
      };

      mr.start(1000); // collect chunks every 1s
      setRecording(true);
      toast.success('Recording started');
    } catch (err) {
      console.error('Start recording error:', err);
      toast.error(err.response?.data?.error || 'Failed to start recording');
    }
  };

  const handleStopRecording = async () => {
    const mr = mediaRecorderRef.current;
    const recId = recordingIdRef.current;
    if (!mr || !recId) {
      setRecording(false);
      return;
    }

    setRecording(false);
    setUploadingRecording(true);

    try {
      // 1. Signal server to mark as processing
      await http.post(`/sessions/${sessionId}/record/stop`);

      // 2. Stop MediaRecorder and collect all chunks
      await new Promise((resolve) => {
        mr.onstop = resolve;
        mr.stop();
      });

      // 3. Close AudioContext
      try { audioCtxRef.current?.close(); } catch (_) {}

      // 4. Build blob and upload
      const blob = new Blob(recordingChunksRef.current, { type: 'audio/webm' });
      const duration = recordingStartTimeRef.current
        ? (Date.now() - recordingStartTimeRef.current) / 1000
        : 0;

      if (blob.size < 1000) {
        toast.error('Recording too short or empty');
        setUploadingRecording(false);
        return;
      }

      const formData = new FormData();
      formData.append('recording', blob, `recording-${recId}.webm`);
      formData.append('duration', String(Math.round(duration)));

      await http.post(
        `/sessions/${sessionId}/record/${recId}/upload`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );

      toast.success('Recording saved ✓ — check session details to download');
      recordingIdRef.current = null;
      recordingChunksRef.current = [];
    } catch (err) {
      console.error('Stop/upload recording error:', err);
      toast.error('Failed to save recording');
    } finally {
      setUploadingRecording(false);
    }
  };

  const handleScreenShare = async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      toast('Screen sharing stopped', { icon: '🖥️' });
    } else {
      await startScreenShare();
      if (!isScreenSharing) toast('Screen sharing started', { icon: '🖥️' });
    }
  };

  const copyNotes = () => {
    navigator.clipboard.writeText(notes).then(() => toast.success('Notes copied!')).catch(() => {});
  };

  // Build remoteEntries — mark screen-share video tiles
  const remoteEntries = Array.from(remoteStreams.entries()).map(([peerId, peer]) => {
    // Detect screen share: check if the videoConsumer's producer has screen appData
    const isRemoteScreenShare = peer.videoConsumer?.appData?.type === 'screen' ||
      peer.screenVideo != null;
    return [peerId, { ...peer, isScreenShare: isRemoteScreenShare }];
  });

  return (
    <div className="h-screen flex flex-col" style={{ background: '#060912' }}>

      {/* Top bar */}
      <div
        className="flex items-center justify-between px-5 py-3 flex-shrink-0 border-b"
        style={{ background: 'rgba(8,12,24,0.97)', backdropFilter: 'blur(20px)', borderColor: 'rgba(99,102,241,0.1)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg,#6366f1,#22d3ee)' }}
          >
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
            </svg>
          </div>
          <span className="font-semibold text-white hidden sm:block text-sm">
            {sessionInfo?.title || 'Support Session'}
          </span>
          {isScreenSharing && (
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.3)' }}
            >
              <svg className="w-3 h-3" style={{ color: '#6366f1' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span className="text-xs font-semibold" style={{ color: '#a5b4fc' }}>Sharing</span>
            </div>
          )}
          {recording && (
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)' }}
            >
              <span className="w-2 h-2 rounded-full recording-pulse" style={{ background: '#ef4444' }} />
              <span className="text-xs font-semibold" style={{ color: '#ef4444' }}>REC</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4">
          {isJoined && <span className="text-sm font-mono text-slate-400">{fmt(callDuration)}</span>}
          <NetworkIndicator quality={networkQuality} />
        </div>
      </div>

      {/* Reconnect banner */}
      {reconnectBanner && (
        <div
          className="px-5 py-2 text-xs text-center flex-shrink-0 flex items-center justify-center gap-2"
          style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b', borderBottom: '1px solid rgba(245,158,11,0.15)' }}
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {reconnectBanner.peerName} lost connection — waiting up to {reconnectBanner.graceSeconds}s to reconnect...
        </div>
      )}

      {/* Media error */}
      {mediaError && (
        <div
          className="px-5 py-2 text-xs text-center flex-shrink-0"
          style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b', borderBottom: '1px solid rgba(245,158,11,0.15)' }}
        >
          ⚠ {mediaError}
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Video area */}
        <div className="flex-1 p-3 flex flex-col gap-3 min-w-0 overflow-hidden">
          {(() => {
            const allPeers = [
              { id: 'local', stream: localStream, name: user?.name || user?.email, isLocal: true, isScreenShare: isScreenSharing },
              ...remoteEntries.map(([peerId, peer]) => ({ id: peerId, ...peer, isLocal: false })),
            ];

            const pinned = pinnedId ? allPeers.find(p => p.id === pinnedId) : null;
            // Auto-pin screen share if nobody explicitly pinned
            const autoPin = !pinnedId && isScreenSharing ? allPeers[0] : null;
            const mainPeer = pinned || autoPin;

            // Thumbnails = everyone except the main view
            const thumbs = mainPeer
              ? allPeers.filter(p => p.id !== mainPeer.id)
              : [];

            const handlePin = (id) => setPinnedId(prev => prev === id ? null : id);

            if (!mainPeer) {
              // No pinned — default grid
              if (remoteEntries.length === 0) {
                return (
                  <div className="flex-1 flex flex-col items-center justify-center gap-6">
                    <div className="w-full max-w-2xl" style={{ aspectRatio: '16/9' }}>
                      <VideoTile
                        stream={localStream}
                        name={user?.name || user?.email}
                        isLocal={true}
                        audioMuted={audioMuted}
                        videoOff={videoOff}
                        onClick={() => handlePin('local')}
                        className="w-full h-full rounded-2xl"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-slate-500 text-sm">
                      <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#6366f1' }} />
                      Waiting for others to join...
                    </div>
                  </div>
                );
              }

              if (remoteEntries.length === 1) {
                const [peerId, peer] = remoteEntries[0];
                return (
                  <div className="flex-1 relative">
                    <VideoTile
                      audioTrack={peer.audio}
                      videoTrack={peer.video}
                      name={peer.name}
                      isLocal={false}
                      onClick={() => handlePin(peerId)}
                      className="w-full h-full rounded-2xl"
                    />
                    {/* Local PiP */}
                    <div
                      className="absolute top-3 right-3 rounded-xl overflow-hidden shadow-2xl"
                      style={{ width: 176, aspectRatio: '16/9', border: '2px solid rgba(99,102,241,0.4)', cursor: 'pointer' }}
                      onClick={() => handlePin('local')}
                    >
                      <VideoTile
                        stream={localStream}
                        name={user?.name || user?.email}
                        isLocal={true}
                        audioMuted={audioMuted}
                        videoOff={videoOff}
                        isScreenShare={isScreenSharing}
                        className="w-full h-full"
                      />
                    </div>
                  </div>
                );
              }

              // Multi-person grid
              const cols = Math.min(allPeers.length, 3);
              return (
                <div
                  className="flex-1 gap-2"
                  style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)` }}
                >
                  {allPeers.map((p) => (
                    <VideoTile
                      key={p.id}
                      stream={p.isLocal ? localStream : undefined}
                      audioTrack={!p.isLocal ? p.audio : undefined}
                      videoTrack={!p.isLocal ? p.video : undefined}
                      name={p.name || p.id}
                      isLocal={p.isLocal}
                      audioMuted={p.isLocal ? audioMuted : false}
                      videoOff={p.isLocal ? videoOff : false}
                      isScreenShare={p.isScreenShare}
                      onClick={() => handlePin(p.id)}
                      className="w-full h-full rounded-2xl"
                      style={{ minHeight: 160 }}
                    />
                  ))}
                </div>
              );
            }

            // ── Pinned / screen-share layout ─────────────────────────────────
            return (
              <div className="flex-1 flex gap-2">
                {/* Main pinned view */}
                <div className="flex-1 relative">
                  <VideoTile
                    stream={mainPeer.isLocal ? localStream : undefined}
                    audioTrack={!mainPeer.isLocal ? mainPeer.audio : undefined}
                    videoTrack={!mainPeer.isLocal ? mainPeer.video : undefined}
                    name={mainPeer.name || mainPeer.id}
                    isLocal={mainPeer.isLocal}
                    audioMuted={mainPeer.isLocal ? audioMuted : false}
                    videoOff={mainPeer.isLocal ? videoOff : false}
                    isScreenShare={mainPeer.isScreenShare}
                    isPinned={!!pinnedId}
                    onClick={() => setPinnedId(null)}
                    className="w-full h-full rounded-2xl"
                  />
                  {/* Unpin hint */}
                  {pinnedId && (
                    <button
                      onClick={() => setPinnedId(null)}
                      style={{
                        position: 'absolute', top: 12, right: 12,
                        background: 'rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.15)',
                        color: 'white', fontSize: '11px', fontWeight: 600,
                        padding: '4px 10px', borderRadius: 8, cursor: 'pointer',
                        backdropFilter: 'blur(8px)',
                      }}
                    >
                      Unpin
                    </button>
                  )}
                </div>

                {/* Thumbnail strip */}
                {thumbs.length > 0 && (
                  <div
                    className="flex flex-col gap-2"
                    style={{ width: 160, flexShrink: 0 }}
                  >
                    {thumbs.map((p) => (
                      <div
                        key={p.id}
                        style={{ aspectRatio: '16/9', flexShrink: 0 }}
                      >
                        <VideoTile
                          stream={p.isLocal ? localStream : undefined}
                          audioTrack={!p.isLocal ? p.audio : undefined}
                          videoTrack={!p.isLocal ? p.video : undefined}
                          name={p.name || p.id}
                          isLocal={p.isLocal}
                          audioMuted={p.isLocal ? audioMuted : false}
                          videoOff={p.isLocal ? videoOff : false}
                          isScreenShare={p.isScreenShare}
                          onClick={() => handlePin(p.id)}
                          className="w-full h-full rounded-xl"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Chat sidebar */}
        {showChat && (
          <div
            className="w-80 flex-shrink-0 border-l flex flex-col"
            style={{ borderColor: 'rgba(99,102,241,0.12)', background: 'rgba(6,9,18,0.8)' }}
          >
            <ChatPanel
              socket={socket}
              sessionId={sessionId}
              userName={user?.name || user?.email}
              userRole={user?.role}
              onClose={() => setShowChat(false)}
            />
          </div>
        )}

        {/* Device settings floating panel */}
        {showDeviceSettings && (
          <div className="absolute bottom-4 right-4 z-50 animate-slide-up shadow-2xl">
            <DeviceSettings
              stream={localStream}
              onSwitchCamera={switchCamera}
              onSwitchMicrophone={switchMicrophone}
              onClose={() => setShowDeviceSettings(false)}
            />
          </div>
        )}
      </div>

      {/* Controls bar */}
      <div
        className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-t"
        style={{ background: 'rgba(8,12,24,0.97)', backdropFilter: 'blur(20px)', borderColor: 'rgba(99,102,241,0.08)' }}
      >
        {/* Left: Device settings, Screen Share, Notes */}
        <div className="flex items-center gap-2 relative">
          <CtrlBtn
            id="device-settings-btn"
            onClick={() => setShowDeviceSettings(v => !v)}
            active={showDeviceSettings}
            title="Device settings (camera/mic/speaker)"
            label="Devices"
            icon={
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            }
          />

          {/* Screen Share button */}
          <CtrlBtn
            id="screen-share-btn"
            onClick={handleScreenShare}
            active={isScreenSharing}
            title={isScreenSharing ? 'Stop screen sharing' : 'Share your screen'}
            label={isScreenSharing ? 'Stop Share' : 'Share'}
            icon={
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            }
          />

          {/* Notes button (agent only) */}
          {isAgent && (
            <CtrlBtn
              id="notes-btn"
              onClick={() => setShowNotes(v => !v)}
              active={showNotes}
              title="Call notes (saved locally)"
              label="Notes"
              icon={
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              }
            />
          )}

          {/* Notes floating panel */}
          {showNotes && (
            <div
              className="absolute bottom-20 left-4 z-50 w-80 rounded-2xl shadow-2xl"
              style={{ background: '#0c1222', border: '1px solid rgba(99,102,241,0.25)' }}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                <span className="text-sm font-semibold text-white">📝 Call Notes</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={copyNotes}
                    className="text-xs px-2 py-1 rounded-lg transition-colors"
                    style={{ background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.25)', cursor: 'pointer' }}
                  >
                    Copy
                  </button>
                  <button onClick={() => setShowNotes(false)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>
              </div>
              <div className="p-3">
                <textarea
                  value={notes}
                  onChange={(e) => saveNote(e.target.value)}
                  placeholder="Type notes during the call — saved automatically..."
                  className="w-full text-sm rounded-xl p-3 resize-none focus:outline-none"
                  rows={7}
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    color: '#e2e8f0',
                    caretColor: '#6366f1',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Center: Core controls */}
        <div className="flex items-center gap-3">
          <CtrlBtn
            id="toggle-mic-btn"
            onClick={toggleAudio}
            active={audioMuted}
            danger
            label={audioMuted ? 'Unmute' : 'Mute'}
            title={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
            icon={
              audioMuted ? (
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 016 0v6a3 3 0 01-3 3z" />
                </svg>
              )
            }
          />

          <CtrlBtn
            id="toggle-video-btn"
            onClick={toggleVideo}
            active={videoOff}
            danger
            label={videoOff ? 'Start Cam' : 'Stop Cam'}
            title={videoOff ? 'Turn on camera' : 'Turn off camera'}
            icon={
              videoOff ? (
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.879V15.12a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                </svg>
              )
            }
          />

          <CtrlBtn
            id="toggle-chat-btn"
            onClick={() => setShowChat((v) => !v)}
            active={showChat}
            label="Chat"
            title="Toggle chat panel"
            badge={unreadCount}
            icon={
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            }
          />

          {/* Recording — agent only */}
          {isAgent && (
            <CtrlBtn
              id="recording-btn"
              onClick={recording ? handleStopRecording : handleStartRecording}
              active={recording}
              danger={recording}
              disabled={uploadingRecording}
              label={uploadingRecording ? 'Saving…' : recording ? 'Stop Rec' : 'Record'}
              title={uploadingRecording ? 'Uploading recording…' : recording ? 'Stop recording' : 'Start recording'}
              icon={
                uploadingRecording ? (
                  <svg className="w-5 h-5 text-white animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={3} strokeDasharray="40 20" />
                  </svg>
                ) : recording ? (
                  <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="5" fill="#ef4444" />
                    <circle cx="12" cy="12" r="9" strokeWidth={1.5} />
                  </svg>
                )
              }
            />
          )}
        </div>

        {/* Right: Leave / End */}
        <div className="flex items-center gap-2 w-32 justify-end">
          {isAgent ? (
            <>
              <button
                id="leave-room-btn"
                onClick={handleLeave}
                className="px-3 h-10 rounded-xl text-sm font-medium transition-all hover:scale-105 active:scale-95"
                style={{
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: 'white',
                }}
              >
                Leave
              </button>
              <button
                id="end-session-btn"
                onClick={handleEndSession}
                className="px-3 h-10 rounded-xl text-sm font-semibold transition-all hover:scale-105 active:scale-95"
                style={{
                  background: 'linear-gradient(135deg,#ef4444,#dc2626)',
                  boxShadow: '0 4px 16px rgba(239,68,68,0.35)',
                  color: 'white',
                }}
              >
                End
              </button>
            </>
          ) : (
            <button
              id="leave-room-btn"
              onClick={handleLeave}
              className="px-4 h-10 rounded-xl text-sm font-semibold transition-all hover:scale-105 active:scale-95"
              style={{
                background: 'linear-gradient(135deg,#ef4444,#dc2626)',
                boxShadow: '0 4px 16px rgba(239,68,68,0.35)',
                color: 'white',
              }}
            >
              Leave Call
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
