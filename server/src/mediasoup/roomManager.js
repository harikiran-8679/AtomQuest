const { createRouter } = require('./worker');

class Room {
  constructor(sessionId, router) {
    this.sessionId = sessionId;
    this.router = router;
    this.peers = new Map(); // socketId -> { name, role, transports, producers, consumers }
    this.createdAt = Date.now();
  }

  addPeer(socketId, name, role) {
    if (!this.peers.has(socketId)) {
      this.peers.set(socketId, {
        name,
        role,
        transports: new Map(),
        producers: new Map(),
        consumers: new Map(),
      });
    }
    return this.peers.get(socketId);
  }

  removePeer(socketId) {
    const peer = this.peers.get(socketId);
    if (peer) {
      peer.producers.forEach((p) => { try { p.close(); } catch (_) {} });
      peer.consumers.forEach((c) => { try { c.close(); } catch (_) {} });
      peer.transports.forEach((t) => { try { t.close(); } catch (_) {} });
      this.peers.delete(socketId);
    }
  }

  getPeer(socketId) {
    return this.peers.get(socketId);
  }

  getOtherPeers(socketId) {
    return [...this.peers.entries()]
      .filter(([id]) => id !== socketId)
      .map(([id, peer]) => ({ socketId: id, name: peer.name, role: peer.role, producers: peer.producers }));
  }

  getAllProducers(excludeSocketId) {
    const producers = [];
    this.peers.forEach((peer, socketId) => {
      if (socketId === excludeSocketId) return;
      peer.producers.forEach((producer, producerId) => {
        producers.push({
          producerId,
          peerId: socketId,
          peerName: peer.name,
          peerRole: peer.role,
          kind: producer.kind,
        });
      });
    });
    return producers;
  }

  isEmpty() {
    return this.peers.size === 0;
  }

  close() {
    this.peers.forEach((_, socketId) => this.removePeer(socketId));
    try { this.router.close(); } catch (_) {}
  }
}

class RoomManager {
  constructor() {
    this.rooms = new Map(); // sessionId -> Room
  }

  async getOrCreateRoom(sessionId) {
    if (!this.rooms.has(sessionId)) {
      const router = await createRouter();
      const room = new Room(sessionId, router);
      this.rooms.set(sessionId, room);
      console.log(`Room created for session ${sessionId}`);
    }
    return this.rooms.get(sessionId);
  }

  getRoom(sessionId) {
    return this.rooms.get(sessionId);
  }

  deleteRoom(sessionId) {
    const room = this.rooms.get(sessionId);
    if (room) {
      room.close();
      this.rooms.delete(sessionId);
      console.log(`Room deleted for session ${sessionId}`);
    }
  }

  getRoomStats() {
    let connectedPeers = 0;
    this.rooms.forEach((room) => {
      connectedPeers += room.peers.size;
    });
    return {
      activeRooms: this.rooms.size,
      connectedPeers,
    };
  }
}

module.exports = new RoomManager();
