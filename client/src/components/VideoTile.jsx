import { useEffect, useRef } from 'react';

export default function VideoTile({
  stream,
  audioTrack,
  videoTrack,
  name,
  role,
  muted = false,
  className = '',
  isLocal = false,
  audioMuted = false,
  videoOff = false,
  isScreenShare = false,
  isPinned = false,
  onClick = null,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (!videoRef.current) return;
    if (stream) {
      videoRef.current.srcObject = stream;
    } else if (videoTrack || audioTrack) {
      const ms = new MediaStream();
      if (videoTrack) ms.addTrack(videoTrack);
      if (audioTrack) ms.addTrack(audioTrack);
      videoRef.current.srcObject = ms;
    } else {
      videoRef.current.srcObject = null;
    }
  }, [stream, audioTrack, videoTrack, videoOff]);

  const hasVideo = !videoOff && (
    stream
      ? stream.getVideoTracks().some((t) => t.readyState === 'live')
      : !!videoTrack
  );

  // Screen share uses contain (show full screen), cameras use cover (fill tile)
  const objectFit = isScreenShare ? 'contain' : 'cover';

  const isClickable = !!onClick;

  return (
    <div
      className={`video-container ${className}`}
      onClick={onClick}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: isScreenShare
          ? '#000'
          : 'linear-gradient(135deg, #0a0e1a, #0f1525)',
        cursor: isClickable ? 'pointer' : 'default',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Video element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted || isLocal}
        style={{
          width: '100%',
          height: '100%',
          objectFit,
          display: hasVideo ? 'block' : 'none',
        }}
      />

      {/* Avatar when no video */}
      {!hasVideo && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: 72, height: 72,
              borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '28px', fontWeight: 700, color: 'white',
              background: isLocal
                ? 'linear-gradient(135deg, #6366f1, #4f46e5)'
                : 'linear-gradient(135deg, #22d3ee, #06b6d4)',
              boxShadow: isLocal
                ? '0 0 30px rgba(99,102,241,0.3)'
                : '0 0 30px rgba(34,211,238,0.3)',
            }}
          >
            {name?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <p style={{ color: '#64748b', fontSize: '12px', margin: 0 }}>
            {videoOff ? 'Camera off' : 'No video'}
          </p>
        </div>
      )}

      {/* Screen share label */}
      {isScreenShare && (
        <div
          style={{
            position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
            padding: '4px 12px', borderRadius: '999px',
            background: 'rgba(99,102,241,0.85)',
            color: 'white', fontSize: '11px', fontWeight: 600,
            display: 'flex', alignItems: 'center', gap: 5,
            backdropFilter: 'blur(8px)',
          }}
        >
          <svg width="12" height="12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          Screen Share
        </div>
      )}

      {/* Pinned indicator */}
      {isPinned && (
        <div
          style={{
            position: 'absolute', top: 10, right: 10,
            padding: '4px 10px', borderRadius: '999px',
            background: 'rgba(16,185,129,0.85)',
            color: 'white', fontSize: '10px', fontWeight: 700,
            backdropFilter: 'blur(8px)',
          }}
        >
          📌 Pinned
        </div>
      )}

      {/* Click-to-pin hint on hover */}
      {isClickable && !isPinned && (
        <div
          className="pin-hint"
          style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0)',
            transition: 'background 0.2s',
            opacity: 0,
          }}
        >
          <span style={{ color: 'white', fontSize: '12px', fontWeight: 600 }}>📌 Click to pin</span>
        </div>
      )}

      {/* Name + mute badge */}
      <div
        style={{
          position: 'absolute', bottom: 10, left: 10,
          display: 'flex', alignItems: 'center', gap: 6,
        }}
      >
        <span
          style={{
            padding: '3px 10px', borderRadius: '8px',
            fontSize: '12px', fontWeight: 600, color: 'white',
            background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(10px)',
            maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}
        >
          {name || 'Unknown'}{isLocal ? ' (You)' : ''}
        </span>
        {audioMuted && (
          <span
            style={{
              width: 22, height: 22, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(239,68,68,0.9)',
            }}
          >
            <svg width="10" height="10" fill="none" stroke="white" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
            </svg>
          </span>
        )}
      </div>
    </div>
  );
}
