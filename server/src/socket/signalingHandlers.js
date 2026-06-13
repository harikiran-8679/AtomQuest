const RoomManager = require('../mediasoup/roomManager');
const { redis } = require('../redis/client');
const pool = require('../db/pool');
const config = require('../config');

function setupSignalingHandlers(io, socket) {
  const user = socket.data.user;

  // Helper to get transport options
  function getTransportOptions() {
    return {
      listenIps: [{
        ip: config.mediasoup.listenIp,
        announcedIp: config.mediasoup.announcedIp,
      }],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
    };
  }

  // joinRoom
  socket.on('joinRoom', async ({ sessionId, name, role }, callback) => {
    try {
      // Validate session
      const sessionResult = await pool.query('SELECT * FROM sessions WHERE id=$1', [sessionId]);
      if (!sessionResult.rows.length) {
        return callback({ error: 'Session not found' });
      }
      const session = sessionResult.rows[0];
      if (session.status === 'ended') {
        return callback({ error: 'Session has ended' });
      }

      // Validate authorization
      if (user.role === 'customer' && user.sessionId !== sessionId) {
        return callback({ error: 'Not authorized for this session' });
      }
      if (user.role === 'agent' && session.agent_id !== user.id && user.role !== 'admin') {
        return callback({ error: 'Not authorized for this session' });
      }

      const room = await RoomManager.getOrCreateRoom(sessionId);

      // Check for reconnect
      const reconnectKey = `reconnect:${sessionId}:${name}`;
      const existingReconnect = await redis.get(reconnectKey);
      const isReconnect = !!existingReconnect;

      if (isReconnect) {
        await redis.del(reconnectKey);
        console.log(`Peer reconnected (within grace window): ${name} in session ${sessionId}`);
      }

      // Join the socket room
      socket.join(`session:${sessionId}`);

      // Store session info on socket
      socket.data.sessionId = sessionId;
      socket.data.participantName = name;
      socket.data.role = role;

      // Add peer to room
      room.addPeer(socket.id, name, role);

      // Notify others (unless silent reconnect)
      if (!isReconnect) {
        socket.to(`session:${sessionId}`).emit('peerJoined', {
          peerId: socket.id,
          peerName: name,
          peerRole: role,
        });
      }

      // Update session status to active if waiting
      if (session.status === 'waiting') {
        await pool.query(
          `UPDATE sessions SET status='active', started_at=NOW() WHERE id=$1 AND status='waiting'`,
          [sessionId]
        );
      }

      // Send existing producers to the new peer
      const existingProducers = room.getAllProducers(socket.id);

      callback({
        rtpCapabilities: room.router.rtpCapabilities,
        existingProducers,
      });
    } catch (err) {
      console.error('joinRoom error:', err);
      callback({ error: err.message });
    }
  });

  // createTransport
  socket.on('createTransport', async ({ sessionId, direction }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback({ error: 'Peer not in room' });

      // Tag transport with direction so consume can find the recv one
      const transport = await room.router.createWebRtcTransport({
        ...getTransportOptions(),
        appData: { direction },
      });

      transport.on('dtlsstatechange', (dtlsState) => {
        if (dtlsState === 'closed') transport.close();
      });

      transport.on('icestatechange', (iceState) => {
        if (iceState === 'failed') {
          socket.emit('iceConnectionFailed', { transportId: transport.id });
        }
      });

      peer.transports.set(transport.id, transport);

      callback({
        id: transport.id,
        iceParameters: transport.iceParameters,
        iceCandidates: transport.iceCandidates,
        dtlsParameters: transport.dtlsParameters,
        appData: { direction },
      });
    } catch (err) {
      console.error('createTransport error:', err);
      callback({ error: err.message });
    }
  });

  // connectTransport
  socket.on('connectTransport', async ({ sessionId, transportId, dtlsParameters }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback({ error: 'Peer not in room' });

      const transport = peer.transports.get(transportId);
      if (!transport) return callback({ error: 'Transport not found' });

      await transport.connect({ dtlsParameters });
      callback({ connected: true });
    } catch (err) {
      console.error('connectTransport error:', err);
      callback({ error: err.message });
    }
  });

  // produce
  socket.on('produce', async ({ sessionId, transportId, kind, rtpParameters, appData }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback({ error: 'Peer not in room' });

      const transport = peer.transports.get(transportId);
      if (!transport) return callback({ error: 'Transport not found' });

      const producer = await transport.produce({ kind, rtpParameters, appData });

      producer.on('transportclose', () => producer.close());
      producer.on('score', () => {}); // suppress verbose logs

      peer.producers.set(producer.id, producer);

      // Notify all other peers about the new producer
      socket.to(`session:${sessionId}`).emit('newProducer', {
        producerId: producer.id,
        peerId: socket.id,
        peerName: peer.name,
        peerRole: peer.role,
        kind,
      });

      callback({ producerId: producer.id });
    } catch (err) {
      console.error('produce error:', err);
      callback({ error: err.message });
    }
  });

  // consume
  socket.on('consume', async ({ sessionId, producerId, rtpCapabilities }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback({ error: 'Peer not in room' });

      if (!room.router.canConsume({ producerId, rtpCapabilities })) {
        return callback({ error: 'Cannot consume: incompatible codecs' });
      }

      // Find recv transport by appData.direction tag (set during createTransport)
      let consumingTransport = null;
      for (const [, t] of peer.transports) {
        if (t.appData && t.appData.direction === 'recv') {
          consumingTransport = t;
          break;
        }
      }

      // Fallback: use the last transport (recv is created after send)
      if (!consumingTransport) {
        const list = [...peer.transports.values()];
        consumingTransport = list[list.length - 1] || null;
      }

      if (!consumingTransport) return callback({ error: 'No receive transport found' });

      const consumer = await consumingTransport.consume({
        producerId,
        rtpCapabilities,
        paused: true,
      });

      consumer.on('transportclose', () => consumer.close());
      consumer.on('producerclose', () => {
        consumer.close();
        peer.consumers.delete(consumer.id);
        socket.emit('producerClosed', { producerId, peerId: socket.id });
      });

      peer.consumers.set(consumer.id, consumer);

      callback({
        id: consumer.id,
        producerId,
        kind: consumer.kind,
        rtpParameters: consumer.rtpParameters,
      });
    } catch (err) {
      console.error('consume error:', err);
      callback({ error: err.message });
    }
  });

  // resumeConsumer
  socket.on('resumeConsumer', async ({ sessionId, consumerId }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback({ error: 'Peer not in room' });

      const consumer = peer.consumers.get(consumerId);
      if (!consumer) return callback({ error: 'Consumer not found' });

      await consumer.resume();
      callback({ resumed: true });
    } catch (err) {
      console.error('resumeConsumer error:', err);
      callback({ error: err.message });
    }
  });

  // pauseProducer
  socket.on('pauseProducer', async ({ sessionId, producerId }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback && callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback && callback({ error: 'Peer not in room' });

      const producer = peer.producers.get(producerId);
      if (!producer) return callback && callback({ error: 'Producer not found' });

      await producer.pause();
      socket.to(`session:${sessionId}`).emit('producerPaused', { producerId, peerId: socket.id });
      callback && callback({ paused: true });
    } catch (err) {
      console.error('pauseProducer error:', err);
      callback && callback({ error: err.message });
    }
  });

  // resumeProducer
  socket.on('resumeProducer', async ({ sessionId, producerId }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback && callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback && callback({ error: 'Peer not in room' });

      const producer = peer.producers.get(producerId);
      if (!producer) return callback && callback({ error: 'Producer not found' });

      await producer.resume();
      socket.to(`session:${sessionId}`).emit('producerResumed', { producerId, peerId: socket.id });
      callback && callback({ resumed: true });
    } catch (err) {
      console.error('resumeProducer error:', err);
      callback && callback({ error: err.message });
    }
  });

  // closeProducer
  socket.on('closeProducer', async ({ sessionId, producerId }, callback) => {
    try {
      const room = RoomManager.getRoom(sessionId);
      if (!room) return callback && callback({ error: 'Room not found' });

      const peer = room.getPeer(socket.id);
      if (!peer) return callback && callback({ error: 'Peer not in room' });

      const producer = peer.producers.get(producerId);
      if (!producer) return callback && callback({ error: 'Producer not found' });

      producer.close();
      peer.producers.delete(producerId);
      socket.to(`session:${sessionId}`).emit('producerClosed', { producerId, peerId: socket.id });
      callback && callback({ closed: true });
    } catch (err) {
      console.error('closeProducer error:', err);
      callback && callback({ error: err.message });
    }
  });

  // leaveRoom
  socket.on('leaveRoom', async ({ sessionId }, callback) => {
    try {
      handlePeerLeave(io, socket, sessionId, false);
      callback && callback({ left: true });
    } catch (err) {
      console.error('leaveRoom error:', err);
      callback && callback({ error: err.message });
    }
  });

  // Handle disconnection with grace window
  socket.on('disconnect', async () => {
    const { sessionId, participantName, role } = socket.data;
    if (!sessionId) return;

    const graceSeconds = config.reconnectGraceSeconds;
    const reconnectKey = `reconnect:${sessionId}:${participantName}`;

    // Store reconnect state in Redis
    await redis.setEx(reconnectKey, graceSeconds, JSON.stringify({
      sessionId,
      participantName,
      role,
      disconnectedAt: Date.now(),
    }));

    // Notify clients about temporary disconnect (for countdown banner)
    socket.to(`session:${sessionId}`).emit('peerTemporarilyLeft', {
      peerName: participantName,
      graceSeconds,
    });

    // Wait for grace window, then officially remove peer
    setTimeout(async () => {
      try {
        const stillGone = await redis.get(reconnectKey);
        if (stillGone) {
          // Grace window expired
          const room = RoomManager.getRoom(sessionId);
          if (room) {
            room.removePeer(socket.id);
            if (room.isEmpty()) {
              // Don't delete room immediately — agent might reconnect
            }
          }
          io.to(`session:${sessionId}`).emit('peerLeft', { peerName: participantName, peerId: socket.id });
          await redis.del(reconnectKey);

          // Update DB participant record
          await pool.query(
            `UPDATE session_participants SET left_at=NOW() WHERE session_id=$1 AND participant_name=$2 AND left_at IS NULL`,
            [sessionId, participantName]
          );
        }
      } catch (err) {
        console.error('Grace window expiry error:', err);
      }
    }, graceSeconds * 1000);
  });
}

async function handlePeerLeave(io, socket, sessionId, emitEvent = true) {
  const { participantName } = socket.data;
  const room = RoomManager.getRoom(sessionId);

  if (room) {
    room.removePeer(socket.id);
  }

  socket.leave(`session:${sessionId}`);

  if (emitEvent) {
    socket.to(`session:${sessionId}`).emit('peerLeft', {
      peerId: socket.id,
      peerName: participantName,
    });
  }

  await pool.query(
    `UPDATE session_participants SET left_at=NOW() WHERE session_id=$1 AND participant_name=$2 AND left_at IS NULL`,
    [sessionId, participantName]
  ).catch(console.error);
}

module.exports = { setupSignalingHandlers };
