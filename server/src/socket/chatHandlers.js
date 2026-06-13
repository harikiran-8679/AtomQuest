const pool = require('../db/pool');

function setupChatHandlers(io, socket) {
  const user = socket.data.user;

  // sendMessage
  socket.on('sendMessage', async ({ sessionId, content, messageType = 'text', fileUrl = null }, callback) => {
    try {
      // Validate session
      const sessionResult = await pool.query('SELECT status FROM sessions WHERE id=$1', [sessionId]);
      if (!sessionResult.rows.length) {
        return callback({ error: 'Session not found' });
      }
      if (sessionResult.rows[0].status === 'ended') {
        return callback({ error: 'Session has ended' });
      }

      // Validate content
      if (!content || !content.trim()) {
        return callback({ error: 'Message cannot be empty' });
      }
      if (content.length > 2000) {
        return callback({ error: 'Message too long (max 2000 characters)' });
      }

      const senderName = user.name || user.email || 'Unknown';
      const senderRole = user.role;

      const result = await pool.query(
        `INSERT INTO chat_messages (session_id, sender_name, sender_role, content, message_type, file_url)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [sessionId, senderName, senderRole, content.trim(), messageType, fileUrl]
      );

      const message = result.rows[0];

      // Broadcast to everyone in the room (including sender)
      io.to(`session:${sessionId}`).emit('newMessage', {
        id: message.id,
        senderName: message.sender_name,
        senderRole: message.sender_role,
        content: message.content,
        messageType: message.message_type,
        fileUrl: message.file_url,
        createdAt: message.created_at,
      });

      callback({ saved: true, messageId: message.id });
    } catch (err) {
      console.error('sendMessage error:', err);
      callback({ error: 'Failed to send message' });
    }
  });

  // getHistory
  socket.on('getHistory', async ({ sessionId }, callback) => {
    try {
      // Auth check
      if (user.role === 'customer' && user.sessionId !== sessionId) {
        return callback({ error: 'Not authorized' });
      }

      const result = await pool.query(
        'SELECT * FROM chat_messages WHERE session_id=$1 ORDER BY created_at ASC',
        [sessionId]
      );

      callback({
        messages: result.rows.map((m) => ({
          id: m.id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          content: m.content,
          messageType: m.message_type,
          fileUrl: m.file_url,
          createdAt: m.created_at,
        })),
      });
    } catch (err) {
      console.error('getHistory error:', err);
      callback({ error: 'Failed to get chat history' });
    }
  });
}

module.exports = { setupChatHandlers };
