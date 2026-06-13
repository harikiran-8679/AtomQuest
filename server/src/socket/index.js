const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { setupSignalingHandlers } = require('./signalingHandlers');
const { setupChatHandlers } = require('./chatHandlers');

function setupSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: config.clientUrl,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // JWT authentication middleware for socket
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }

    try {
      const decoded = jwt.verify(token, config.jwt.secret);
      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    console.log(`Socket connected: ${socket.id} (${user.name || user.email}, role: ${user.role})`);

    setupSignalingHandlers(io, socket);
    setupChatHandlers(io, socket);

    socket.on('disconnect', (reason) => {
      console.log(`Socket disconnected: ${socket.id}, reason: ${reason}`);
    });
  });

  return io;
}

module.exports = { setupSocket };
