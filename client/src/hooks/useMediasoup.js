import { useState, useRef, useCallback, useEffect } from 'react';
import { Device } from 'mediasoup-client';

export function useMediasoup(socket) {
  const [device, setDevice] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState(new Map());
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [mediaError, setMediaError] = useState(null);
  const [isJoined, setIsJoined] = useState(false);
  const [sendTransport, setSendTransport] = useState(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const sendTransportRef = useRef(null);
  const recvTransportRef = useRef(null);
  const audioProducerRef = useRef(null);
  const videoProducerRef = useRef(null);
  const screenProducerRef = useRef(null);
  const sessionIdRef = useRef(null);
  const deviceRef = useRef(null);
  const localStreamRef = useRef(null);
  const selectedVideoDeviceIdRef = useRef(null);
  const selectedAudioDeviceIdRef = useRef(null);

  const emitWithAck = useCallback((event, data) => {
    return new Promise((resolve, reject) => {
      if (!socket) return reject(new Error('Socket not connected'));
      socket.emit(event, data, (response) => {
        if (response?.error) reject(new Error(response.error));
        else resolve(response);
      });
    });
  }, [socket]);

  const joinCall = useCallback(async (sessionId, name, role) => {
    try {
      sessionIdRef.current = sessionId;

      // 1. Join room
      const { rtpCapabilities, existingProducers } = await emitWithAck('joinRoom', {
        sessionId, name, role,
      });

      // 2. Load device
      const newDevice = new Device();
      await newDevice.load({ routerRtpCapabilities: rtpCapabilities });
      deviceRef.current = newDevice;
      setDevice(newDevice);

      // 3. Create send transport (tagged with direction:'send')
      const sendParams = await emitWithAck('createTransport', { sessionId, direction: 'send' });
      const st = newDevice.createSendTransport({
        ...sendParams,
        appData: { direction: 'send' },
      });
      sendTransportRef.current = st;
      setSendTransport(st);

      st.on('connect', async ({ dtlsParameters }, callback, errback) => {
        try {
          await emitWithAck('connectTransport', { sessionId, transportId: st.id, dtlsParameters });
          callback();
        } catch (err) { errback(err); }
      });

      st.on('produce', async ({ kind, rtpParameters, appData }, callback, errback) => {
        try {
          const { producerId } = await emitWithAck('produce', {
            sessionId, transportId: st.id, kind, rtpParameters, appData,
          });
          callback({ id: producerId });
        } catch (err) { errback(err); }
      });

      // 4. Create recv transport (tagged with direction:'recv')
      const recvParams = await emitWithAck('createTransport', { sessionId, direction: 'recv' });
      const rt = newDevice.createRecvTransport({
        ...recvParams,
        appData: { direction: 'recv' },
      });
      recvTransportRef.current = rt;

      rt.on('connect', async ({ dtlsParameters }, callback, errback) => {
        try {
          await emitWithAck('connectTransport', { sessionId, transportId: rt.id, dtlsParameters });
          callback();
        } catch (err) { errback(err); }
      });

      // 5. Get local media
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        });
        setLocalStream(stream);
        localStreamRef.current = stream;
        setMediaError(null);
      } catch (err) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setLocalStream(stream);
          localStreamRef.current = stream;
          setMediaError('Camera not available — audio only');
          setVideoOff(true);
        } catch (audioErr) {
          setMediaError('Microphone access denied. You can still view the call.');
        }
      }

      // 6. Produce audio
      if (stream) {
        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) {
          const audioProducer = await st.produce({ track: audioTrack });
          audioProducerRef.current = audioProducer;
        }

        // 7. Produce video (with simulcast)
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const videoProducer = await st.produce({
            track: videoTrack,
            encodings: [
              { maxBitrate: 100000, scaleResolutionDownBy: 4 },
              { maxBitrate: 300000, scaleResolutionDownBy: 2 },
              { maxBitrate: 900000 },
            ],
            codecOptions: { videoGoogleStartBitrate: 1000 },
          });
          videoProducerRef.current = videoProducer;
        }
      }

      // 8. Consume existing producers
      if (existingProducers && existingProducers.length > 0) {
        for (const ep of existingProducers) {
          await consumeProducer(ep.producerId, ep.peerId, ep.peerName, ep.peerRole, ep.kind, sessionId, rt, newDevice);
        }
      }

      setIsJoined(true);
    } catch (err) {
      console.error('joinCall error:', err);
      setMediaError(err.message);
    }
  }, [socket, emitWithAck]);

  const consumeProducer = useCallback(async (producerId, peerId, peerName, peerRole, kind, sessionId, recvTransport, dev) => {
    try {
      const transport = recvTransport || recvTransportRef.current;
      const d = dev || deviceRef.current;
      if (!transport || !d) return;

      const consumerParams = await emitWithAck('consume', {
        sessionId: sessionId || sessionIdRef.current,
        producerId,
        rtpCapabilities: d.rtpCapabilities,
      });

      const consumer = await transport.consume(consumerParams);

      await emitWithAck('resumeConsumer', {
        sessionId: sessionId || sessionIdRef.current,
        consumerId: consumer.id,
      });

      const track = consumer.track;
      // Detect screen share from appData
      const isScreen = consumer.appData?.type === 'screen' || consumerParams.appData?.type === 'screen';

      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const existing = next.get(peerId) || { name: peerName, role: peerRole, audio: null, video: null, screenVideo: null };
        const update = {
          ...existing,
          name: peerName,
          role: peerRole,
        };
        if (kind === 'video' && isScreen) {
          // Screen share goes in screenVideo slot, not video (prevents overwriting webcam)
          update.screenVideo = track;
          update.screenVideoConsumer = consumer;
          update.isScreenShare = true;
        } else {
          update[kind] = track;
          update[`${kind}Consumer`] = consumer;
          if (kind === 'video') update.isScreenShare = false;
        }
        next.set(peerId, update);
        return next;
      });
    } catch (err) {
      console.error('consumeProducer error:', err.message);
    }
  }, [emitWithAck]);

  const toggleAudio = useCallback(async () => {
    const producer = audioProducerRef.current;
    if (!producer) return;
    const sessionId = sessionIdRef.current;
    if (audioMuted) {
      await producer.resume();
      socket?.emit('resumeProducer', { sessionId, producerId: producer.id });
      setAudioMuted(false);
    } else {
      await producer.pause();
      socket?.emit('pauseProducer', { sessionId, producerId: producer.id });
      setAudioMuted(true);
    }
  }, [audioMuted, socket]);

  const toggleVideo = useCallback(async () => {
    const producer = videoProducerRef.current;
    if (!producer) return;
    const sessionId = sessionIdRef.current;

    if (videoOff) {
      // ── Turn camera ON ─────────────────────────────────────────────────
      // Request a new video track (re-acquires camera hardware)
      try {
        const constraints = selectedVideoDeviceIdRef.current
          ? { video: { deviceId: { exact: selectedVideoDeviceIdRef.current }, width: { ideal: 1280 }, height: { ideal: 720 } } }
          : { video: { width: { ideal: 1280 }, height: { ideal: 720 } } };
        const newStream = await navigator.mediaDevices.getUserMedia(constraints);
        const newTrack = newStream.getVideoTracks()[0];

        // Replace the producer track with the new live track
        await producer.replaceTrack({ track: newTrack });
        await producer.resume();

        // Update local stream so VideoTile renders the new track
        const current = localStreamRef.current;
        if (current) {
          // Stop old (already-stopped) video tracks first
          current.getVideoTracks().forEach((t) => { try { t.stop(); current.removeTrack(t); } catch (_) {} });
          current.addTrack(newTrack);
          setLocalStream(new MediaStream(current.getTracks()));
        } else {
          setLocalStream(newStream);
        }

        socket?.emit('resumeProducer', { sessionId, producerId: producer.id });
        setVideoOff(false);
      } catch (err) {
        console.error('toggleVideo (on) error:', err);
      }
    } else {
      // ── Turn camera OFF ────────────────────────────────────────────────
      // Stop the actual track — this releases camera hardware (light off)
      const current = localStreamRef.current;
      if (current) {
        current.getVideoTracks().forEach((t) => {
          // Remember which device was in use so we can re-open it
          try { selectedVideoDeviceIdRef.current = t.getSettings().deviceId; } catch (_) {}
          t.stop(); // <-- releases camera, turns off indicator light
          current.removeTrack(t);
        });
        setLocalStream(new MediaStream(current.getTracks()));
      }

      await producer.pause();
      socket?.emit('pauseProducer', { sessionId, producerId: producer.id });
      setVideoOff(true);
    }
  }, [videoOff, socket]);

  // Switch camera mid-call
  const switchCamera = useCallback(async (deviceId) => {
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;

      const producer = videoProducerRef.current;
      if (producer) await producer.replaceTrack({ track: newTrack });

      // Update local stream display
      const current = localStreamRef.current;
      if (current) {
        current.getVideoTracks().forEach((t) => { t.stop(); current.removeTrack(t); });
        current.addTrack(newTrack);
        setLocalStream(new MediaStream(current.getTracks()));
      }
    } catch (err) {
      console.error('switchCamera error:', err);
    }
  }, []);

  // Switch microphone mid-call
  const switchMicrophone = useCallback(async (deviceId) => {
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
        video: false,
      });
      const newTrack = newStream.getAudioTracks()[0];
      if (!newTrack) return;

      const producer = audioProducerRef.current;
      if (producer) await producer.replaceTrack({ track: newTrack });

      const current = localStreamRef.current;
      if (current) {
        current.getAudioTracks().forEach((t) => { t.stop(); current.removeTrack(t); });
        current.addTrack(newTrack);
      }
    } catch (err) {
      console.error('switchMicrophone error:', err);
    }
  }, []);

  // ── Screen Share ──────────────────────────────────────────────────────────
  const startScreenShare = useCallback(async () => {
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15, width: { ideal: 1920 } },
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;

      const st = sendTransportRef.current;
      if (!st) return;

      // If we already have a screen producer, replace its track
      if (screenProducerRef.current && !screenProducerRef.current.closed) {
        await screenProducerRef.current.replaceTrack({ track: screenTrack });
        await screenProducerRef.current.resume();
      } else {
        // Create a dedicated screen producer
        const sp = await st.produce({
          track: screenTrack,
          appData: { type: 'screen' },
        });
        screenProducerRef.current = sp;
      }

      setIsScreenSharing(true);

      // Auto-stop when user clicks browser "Stop sharing"
      screenTrack.addEventListener('ended', () => {
        stopScreenShare();
      }, { once: true });
    } catch (err) {
      if (err.name !== 'NotAllowedError') {
        console.error('Screen share error:', err);
      }
    }
  }, []);

  const stopScreenShare = useCallback(async () => {
    try {
      if (screenProducerRef.current && !screenProducerRef.current.closed) {
        // Restore camera track into screen producer slot
        if (!videoOff) {
          const constraints = selectedVideoDeviceIdRef.current
            ? { video: { deviceId: { exact: selectedVideoDeviceIdRef.current } } }
            : { video: true };
          try {
            const camStream = await navigator.mediaDevices.getUserMedia(constraints);
            const camTrack = camStream.getVideoTracks()[0];
            if (camTrack) await screenProducerRef.current.replaceTrack({ track: camTrack });
          } catch (_) {}
        }
        screenProducerRef.current.pause();
      }
    } catch (err) {
      console.error('stopScreenShare error:', err);
    }
    setIsScreenSharing(false);
  }, [videoOff]);


  const leaveCall = useCallback(() => {
    const sessionId = sessionIdRef.current;
    if (sessionId && socket) socket.emit('leaveRoom', { sessionId });

    const stream = localStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }

    try { sendTransportRef.current?.close(); } catch (_) {}
    try { recvTransportRef.current?.close(); } catch (_) {}
    sendTransportRef.current = null;
    recvTransportRef.current = null;
    audioProducerRef.current = null;
    videoProducerRef.current = null;
    sessionIdRef.current = null;

    setRemoteStreams(new Map());
    setIsJoined(false);
    setDevice(null);
    setSendTransport(null);
  }, [socket]);

  // Listen for signaling events
  useEffect(() => {
    if (!socket) return;

    const handleNewProducer = ({ producerId, peerId, peerName, peerRole, kind }) => {
      consumeProducer(producerId, peerId, peerName, peerRole, kind, sessionIdRef.current, null, null);
    };

    const handleProducerClosed = ({ producerId, peerId }) => {
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        const peer = next.get(peerId);
        if (peer) {
          if (peer.audioConsumer?.producerId === producerId) {
            next.set(peerId, { ...peer, audio: null, audioConsumer: null });
          } else if (peer.videoConsumer?.producerId === producerId) {
            next.set(peerId, { ...peer, video: null, videoConsumer: null });
          }
        }
        return next;
      });
    };

    const handlePeerLeft = ({ peerId }) => {
      setRemoteStreams((prev) => {
        const next = new Map(prev);
        next.delete(peerId);
        return next;
      });
    };

    socket.on('newProducer', handleNewProducer);
    socket.on('producerClosed', handleProducerClosed);
    socket.on('peerLeft', handlePeerLeft);

    return () => {
      socket.off('newProducer', handleNewProducer);
      socket.off('producerClosed', handleProducerClosed);
      socket.off('peerLeft', handlePeerLeft);
    };
  }, [socket, consumeProducer]);

  return {
    device,
    localStream,
    remoteStreams,
    audioMuted,
    videoOff,
    mediaError,
    isJoined,
    isScreenSharing,
    joinCall,
    toggleAudio,
    toggleVideo,
    leaveCall,
    switchCamera,
    switchMicrophone,
    startScreenShare,
    stopScreenShare,
    sendTransport,
  };
}
