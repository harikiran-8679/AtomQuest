import { useState, useEffect, useRef, useCallback } from 'react';

function MicLevelMeter({ stream }) {
  const [level, setLevel] = useState(0);
  const animRef = useRef(null);
  const analyserRef = useRef(null);
  const contextRef = useRef(null);

  useEffect(() => {
    if (!stream || !stream.getAudioTracks().length) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      contextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyserRef.current = analyser;
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.slice(0, 32).reduce((s, v) => s + v, 0) / 32;
        setLevel(Math.min(100, avg * 2));
        animRef.current = requestAnimationFrame(tick);
      };
      animRef.current = requestAnimationFrame(tick);
    } catch (e) {}

    return () => {
      cancelAnimationFrame(animRef.current);
      try { contextRef.current?.close(); } catch (_) {}
    };
  }, [stream]);

  const bars = Array.from({ length: 12 }, (_, i) => i);
  return (
    <div className="flex items-end gap-0.5 h-8">
      {bars.map((i) => {
        const threshold = (i / 12) * 100;
        const active = level > threshold;
        return (
          <div
            key={i}
            className="w-2 rounded-sm transition-all duration-75"
            style={{
              height: `${30 + i * 5}%`,
              background: active
                ? i < 8 ? '#10b981' : i < 10 ? '#f59e0b' : '#ef4444'
                : 'rgba(255,255,255,0.08)',
            }}
          />
        );
      })}
    </div>
  );
}

export function DeviceSettings({ stream, onSwitchCamera, onSwitchMicrophone, onClose, compact = false }) {
  const [cameras, setCameras] = useState([]);
  const [mics, setMics] = useState([]);
  const [speakers, setSpeakers] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const videoRef = useRef(null);
  const previewStreamRef = useRef(null);

  useEffect(() => {
    loadDevices();
    return () => {
      stopPreview();
    };
  }, []);

  const loadDevices = async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true, video: true }).catch(() =>
        navigator.mediaDevices.getUserMedia({ audio: true })
      );
      const devices = await navigator.mediaDevices.enumerateDevices();
      setCameras(devices.filter((d) => d.kind === 'videoinput'));
      setMics(devices.filter((d) => d.kind === 'audioinput'));
      setSpeakers(devices.filter((d) => d.kind === 'audiooutput'));

      // Set defaults from current stream
      if (stream) {
        const vTrack = stream.getVideoTracks()[0];
        const aTrack = stream.getAudioTracks()[0];
        if (vTrack) setSelectedCamera(vTrack.getSettings().deviceId || '');
        if (aTrack) setSelectedMic(aTrack.getSettings().deviceId || '');
      }
    } catch (err) {
      console.error('loadDevices error:', err);
    }
  };

  const startPreview = async (deviceId) => {
    stopPreview();
    try {
      const constraints = deviceId
        ? { video: { deviceId: { exact: deviceId } } }
        : { video: true };
      const s = await navigator.mediaDevices.getUserMedia(constraints);
      previewStreamRef.current = s;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
      }
    } catch (err) {
      console.error('Preview error:', err);
    }
  };

  const stopPreview = () => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }
  };

  useEffect(() => {
    startPreview(selectedCamera || undefined);
  }, [selectedCamera]);

  const handleCameraChange = async (deviceId) => {
    setSelectedCamera(deviceId);
    if (onSwitchCamera) await onSwitchCamera(deviceId);
  };

  const handleMicChange = async (deviceId) => {
    setSelectedMic(deviceId);
    if (onSwitchMicrophone) await onSwitchMicrophone(deviceId);
  };

  const handleSpeakerChange = async (deviceId) => {
    setSelectedSpeaker(deviceId);
    // setSinkId on all audio elements in the document
    try {
      const audioEls = document.querySelectorAll('audio, video');
      for (const el of audioEls) {
        if (typeof el.setSinkId === 'function') {
          await el.setSinkId(deviceId);
        }
      }
    } catch (err) {
      console.error('setSinkId error:', err);
    }
  };

  const testSpeaker = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 800;
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch (e) {}
  };

  const selectStyle = {
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(99,102,241,0.2)',
    borderRadius: '10px',
    color: 'white',
    padding: '8px 12px',
    width: '100%',
    fontSize: '13px',
    outline: 'none',
    cursor: 'pointer',
  };

  return (
    <div
      style={{
        background: 'rgba(10,14,26,0.97)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(99,102,241,0.2)',
        borderRadius: '16px',
        padding: compact ? '16px' : '24px',
        width: compact ? '300px' : '360px',
      }}
    >
      {!compact && (
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-white font-semibold text-base">Device Settings</h3>
          {onClose && (
            <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      )}

      {/* Camera preview */}
      <div className="mb-4">
        <div
          className="w-full aspect-video rounded-xl overflow-hidden relative"
          style={{ background: '#000', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
          />
          <div
            className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-xs"
            style={{ background: 'rgba(0,0,0,0.6)', color: '#10b981' }}
          >
            Camera Preview
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {/* Camera */}
        <div>
          <label className="block text-xs text-slate-400 mb-1.5 font-medium">📷 Camera</label>
          <select
            value={selectedCamera}
            onChange={(e) => handleCameraChange(e.target.value)}
            style={selectStyle}
          >
            {cameras.length === 0 && <option value="">No camera detected</option>}
            {cameras.map((d) => (
              <option key={d.deviceId} value={d.deviceId} style={{ background: '#0f1422' }}>
                {d.label || `Camera ${d.deviceId.slice(0, 8)}`}
              </option>
            ))}
          </select>
        </div>

        {/* Microphone */}
        <div>
          <label className="block text-xs text-slate-400 mb-1.5 font-medium">🎤 Microphone</label>
          <select
            value={selectedMic}
            onChange={(e) => handleMicChange(e.target.value)}
            style={selectStyle}
          >
            {mics.length === 0 && <option value="">No microphone detected</option>}
            {mics.map((d) => (
              <option key={d.deviceId} value={d.deviceId} style={{ background: '#0f1422' }}>
                {d.label || `Mic ${d.deviceId.slice(0, 8)}`}
              </option>
            ))}
          </select>
          {/* Mic level meter */}
          <div className="mt-2 flex items-center gap-3">
            <span className="text-xs text-slate-500">Level:</span>
            <MicLevelMeter stream={stream} />
          </div>
        </div>

        {/* Speaker */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs text-slate-400 font-medium">🔊 Speaker Output</label>
            <button
              onClick={testSpeaker}
              className="text-xs px-2 py-0.5 rounded-full transition-colors"
              style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.2)' }}
            >
              Test
            </button>
          </div>
          <select
            value={selectedSpeaker}
            onChange={(e) => handleSpeakerChange(e.target.value)}
            style={selectStyle}
          >
            {speakers.length === 0 && <option value="">Default output</option>}
            {speakers.map((d) => (
              <option key={d.deviceId} value={d.deviceId} style={{ background: '#0f1422' }}>
                {d.label || `Speaker ${d.deviceId.slice(0, 8)}`}
              </option>
            ))}
          </select>
          {speakers.length === 0 && (
            <p className="text-xs text-slate-600 mt-1">Speaker selection requires Chrome/Edge</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default DeviceSettings;
