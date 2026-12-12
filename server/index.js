const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { RoomManager } = require('./roomManager');

const PORT = process.env.PORT || 3001;
const RAW_ORIGINS = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const ALLOWED_ORIGINS = RAW_ORIGINS.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  methods: ['GET', 'POST'],
};

const app = express();
app.use(cors(corsOptions));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: corsOptions,
});

const roomManager = new RoomManager(io);
roomManager.startTicker();

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    activeRooms: roomManager.rooms.size,
  });
});

app.get('/api/rooms', (req, res) => {
  res.json({ rooms: roomManager.getPublicRoomList() });
});

io.on('connection', (socket) => {
  socket.on('room:join', (payload = {}) => {
    if (!payload.username || !payload.roomId) return;
    roomManager.joinRoom(socket, payload);
  });

  socket.on('room:leave', () => {
    roomManager.leaveRoom(socket);
  });

  socket.on('user:setGoal', (payload = {}) => {
    roomManager.setUserGoal(socket, payload);
  });

  socket.on('user:addTask', (payload = {}) => {
    roomManager.addUserTask(socket, payload.text);
  });

  socket.on('user:toggleTask', (payload = {}) => {
    roomManager.toggleUserTask(socket, payload.taskId);
  });

  socket.on('user:deleteTask', (payload = {}) => {
    roomManager.deleteUserTask(socket, payload.taskId);
  });

  socket.on('user:cheer', (payload = {}) => {
    roomManager.cheerUser(socket, payload.targetSocketId);
  });

  socket.on('chat:send', (payload = {}, ack) => {
    const message = roomManager.sendMessage(socket, payload);
    if (typeof ack === 'function') {
      ack(message ? { ok: true, message } : { ok: false });
    }
  });

  socket.on('chat:delete', (payload = {}) => {
    roomManager.deleteMessage(socket, payload.messageId);
  });

  socket.on('chat:react', (payload = {}) => {
    roomManager.toggleMessageReaction(socket, payload);
  });

  socket.on('chat:typing', (payload = {}) => {
    roomManager.setTyping(socket, Boolean(payload.isTyping));
  });

  socket.on('timer:start', () => {
    roomManager.startTimer(socket);
  });

  socket.on('timer:pause', () => {
    roomManager.pauseTimer(socket);
  });

  socket.on('timer:reset', () => {
    roomManager.resetTimer(socket);
  });

  socket.on('timer:setMode', (payload = {}) => {
    roomManager.setTimerMode(socket, payload.mode);
  });

  socket.on('timer:setCustom', (payload = {}) => {
    roomManager.setCustomDuration(socket, payload.minutes);
  });

  socket.on('timer:skip', () => {
    roomManager.skipPhase(socket);
  });

  socket.on('disconnect', () => {
    roomManager.leaveRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(`FocusRoom server listening on http://localhost:${PORT}`);
});

function shutdown() {
  roomManager.stopTicker();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
