const TIMER_PRESETS = {
  focus: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
  custom: 45 * 60,
};

const AVATAR_COLORS = [
  '#8B5A2B',
  '#A0522D',
  '#6B4F3B',
  '#7D6B5D',
  '#B4694E',
  '#6B7F5E',
  '#9C6644',
  '#5C3D2E',
];

const MAX_MESSAGES_PER_ROOM = 100;

function pickAvatarColor(seedText) {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = seedText.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function createRoomState(roomId) {
  return {
    id: roomId,
    users: new Map(), // socketId -> { socketId, username, color, joinedAt }
    typingUsers: new Set(), // usernames currently typing
    messages: [],
    timer: {
      mode: 'focus', // 'focus' | 'shortBreak' | 'longBreak' | 'custom'
      durationSeconds: TIMER_PRESETS.focus,
      remainingSeconds: TIMER_PRESETS.focus,
      isRunning: false,
      completedSessions: 0,
      updatedBy: 'System',
      lastUpdatedAt: Date.now(),
    },
    createdAt: Date.now(),
  };
}

class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketToRoom = new Map();
    this.tickInterval = null;
  }

  startTicker() {
    if (this.tickInterval) return;

    // Server-authoritative 1-second tick loop for all active room timers
    this.tickInterval = setInterval(() => {
      for (const [roomId, room] of this.rooms.entries()) {
        if (!room.timer.isRunning) continue;

        if (room.timer.remainingSeconds > 0) {
          room.timer.remainingSeconds -= 1;
          room.timer.lastUpdatedAt = Date.now();
          this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
        }

        if (room.timer.remainingSeconds <= 0) {
          this.handlePhaseComplete(roomId, room);
        }
      }
    }, 1000);
  }

  stopTicker() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  normalizeRoomId(rawRoomId) {
    return String(rawRoomId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 32);
  }

  getOrCreateRoom(rawRoomId) {
    const roomId = this.normalizeRoomId(rawRoomId) || 'general';
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, createRoomState(roomId));
    }
    return this.rooms.get(roomId);
  }

  serializeUsers(room) {
    return Array.from(room.users.values()).sort((a, b) => a.joinedAt - b.joinedAt);
  }

  serializeTimer(timer) {
    return {
      mode: timer.mode,
      durationSeconds: timer.durationSeconds,
      remainingSeconds: timer.remainingSeconds,
      isRunning: timer.isRunning,
      completedSessions: timer.completedSessions,
      updatedBy: timer.updatedBy,
      lastUpdatedAt: timer.lastUpdatedAt,
    };
  }

  addSystemMessage(room, text) {
    const msg = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'system',
      sender: 'System',
      text,
      timestamp: Date.now(),
    };
    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages.shift();
    }
    return msg;
  }

  joinRoom(socket, { roomId: rawRoomId, username: rawUsername }) {
    this.leaveRoom(socket);

    const room = this.getOrCreateRoom(rawRoomId);
    const username = String(rawUsername || 'Guest').trim().slice(0, 24) || 'Guest';

    const user = {
      socketId: socket.id,
      username,
      color: pickAvatarColor(username),
      joinedAt: Date.now(),
    };

    room.users.set(socket.id, user);
    this.socketToRoom.set(socket.id, room.id);
    socket.join(room.id);

    const joinMsg = this.addSystemMessage(room, `${username} joined the room.`);

    socket.emit('room:state', {
      roomId: room.id,
      currentUser: user,
      users: this.serializeUsers(room),
      messages: room.messages,
      timer: this.serializeTimer(room.timer),
      typingUsers: Array.from(room.typingUsers),
    });

    socket.to(room.id).emit('room:users', this.serializeUsers(room));
    socket.to(room.id).emit('chat:message', joinMsg);

    return { room, user };
  }

  leaveRoom(socket) {
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) return null;

    this.socketToRoom.delete(socket.id);
    socket.leave(roomId);

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const user = room.users.get(socket.id);
    room.users.delete(socket.id);

    if (user) {
      room.typingUsers.delete(user.username);
      const leaveMsg = this.addSystemMessage(room, `${user.username} left the room.`);
      this.io.to(roomId).emit('room:users', this.serializeUsers(room));
      this.io.to(roomId).emit('room:typing', Array.from(room.typingUsers));
      this.io.to(roomId).emit('chat:message', leaveMsg);
    }

    if (room.users.size === 0) {
      this.rooms.delete(roomId);
    }

    return { roomId, user };
  }

  sendMessage(socket, text) {
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!room || !user) return null;

    const trimmed = String(text || '').trim().slice(0, 1000);
    if (!trimmed) return null;

    room.typingUsers.delete(user.username);
    this.io.to(roomId).emit('room:typing', Array.from(room.typingUsers));

    const message = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'message',
      sender: user.username,
      senderSocketId: user.socketId,
      color: user.color,
      text: trimmed,
      timestamp: Date.now(),
    };

    room.messages.push(message);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages.shift();
    }

    this.io.to(roomId).emit('chat:message', message);
    return message;
  }

  setTyping(socket, isTyping) {
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) return;

    const room = this.rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!room || !user) return;

    if (isTyping) {
      room.typingUsers.add(user.username);
    } else {
      room.typingUsers.delete(user.username);
    }

    socket.to(roomId).emit('room:typing', Array.from(room.typingUsers));
  }

  startTimer(socket) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    if (room.timer.remainingSeconds <= 0) {
      room.timer.remainingSeconds = room.timer.durationSeconds;
    }

    if (!room.timer.isRunning) {
      room.timer.isRunning = true;
      room.timer.updatedBy = user.username;
      room.timer.lastUpdatedAt = Date.now();
      this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
    }
  }

  pauseTimer(socket) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    if (room.timer.isRunning) {
      room.timer.isRunning = false;
      room.timer.updatedBy = user.username;
      room.timer.lastUpdatedAt = Date.now();
      this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
    }
  }

  resetTimer(socket) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    room.timer.isRunning = false;
    room.timer.remainingSeconds = room.timer.durationSeconds;
    room.timer.updatedBy = user.username;
    room.timer.lastUpdatedAt = Date.now();
    this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
  }

  setTimerMode(socket, mode) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    if (!Object.prototype.hasOwnProperty.call(TIMER_PRESETS, mode)) return;

    room.timer.mode = mode;
    room.timer.durationSeconds = TIMER_PRESETS[mode];
    room.timer.remainingSeconds = TIMER_PRESETS[mode];
    room.timer.isRunning = false;
    room.timer.updatedBy = user.username;
    room.timer.lastUpdatedAt = Date.now();

    this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
  }

  setCustomDuration(socket, minutes) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    const parsed = Number(minutes);
    if (!Number.isFinite(parsed)) return;
    const clampedMinutes = Math.max(1, Math.min(180, Math.round(parsed)));
    const seconds = clampedMinutes * 60;

    room.timer.mode = 'custom';
    room.timer.durationSeconds = seconds;
    room.timer.remainingSeconds = seconds;
    room.timer.isRunning = false;
    room.timer.updatedBy = user.username;
    room.timer.lastUpdatedAt = Date.now();

    this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
  }

  skipPhase(socket) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    this.advancePhase(roomId, room, user.username);
  }

  handlePhaseComplete(roomId, room) {
    const completedMode = room.timer.mode;
    this.advancePhase(roomId, room, 'Timer');
    const label =
      completedMode === 'focus' || completedMode === 'custom'
        ? 'Focus session complete! Time for a break.'
        : 'Break finished! Ready for the next focus session.';
    const sysMsg = this.addSystemMessage(room, label);
    this.io.to(roomId).emit('chat:message', sysMsg);
    this.io.to(roomId).emit('timer:completed', { completedMode });
  }

  advancePhase(roomId, room, updatedBy) {
    let nextMode = 'focus';
    if (room.timer.mode === 'focus' || room.timer.mode === 'custom') {
      room.timer.completedSessions += 1;
      nextMode = room.timer.completedSessions % 4 === 0 ? 'longBreak' : 'shortBreak';
    }

    room.timer.mode = nextMode;
    room.timer.durationSeconds = TIMER_PRESETS[nextMode];
    room.timer.remainingSeconds = TIMER_PRESETS[nextMode];
    room.timer.isRunning = false;
    room.timer.updatedBy = updatedBy;
    room.timer.lastUpdatedAt = Date.now();

    this.io.to(roomId).emit('timer:state', this.serializeTimer(room.timer));
  }

  getSocketContext(socket) {
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!room || !user) return null;
    return { roomId, room, user };
  }

  getPublicRoomList() {
    const list = [];
    for (const room of this.rooms.values()) {
      list.push({
        roomId: room.id,
        userCount: room.users.size,
        mode: room.timer.mode,
        isRunning: room.timer.isRunning,
      });
    }
    return list.sort((a, b) => b.userCount - a.userCount);
  }
}

module.exports = {
  RoomManager,
  TIMER_PRESETS,
};
