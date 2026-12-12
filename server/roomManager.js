const crypto = require('crypto');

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

const ALLOWED_REACTIONS = new Set(['👏', '🔥', '☕', '❤️']);
const MAX_MESSAGES_PER_ROOM = 1000;
const MAX_TASKS_PER_USER = 5;

function hashPassword(rawPassword) {
  const clean = String(rawPassword || '').trim();
  if (!clean) return null;
  return crypto.createHash('sha256').update(clean).digest('hex');
}

function pickAvatarColor(seedText) {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = seedText.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function createRoomState(roomId, passwordHash = null) {
  return {
    id: roomId,
    passwordHash,
    users: new Map(),
    typingUsers: new Set(),
    messages: [],
    timer: {
      mode: 'focus',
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

  joinRoom(socket, { roomId: rawRoomId, username: rawUsername, password: rawPassword }) {
    const roomId = this.normalizeRoomId(rawRoomId) || 'general';
    const incomingHash = hashPassword(rawPassword);

    const existingRoom = this.rooms.get(roomId);
    if (existingRoom && existingRoom.passwordHash) {
      if (!incomingHash || existingRoom.passwordHash !== incomingHash) {
        socket.emit('room:error', {
          message: incomingHash
            ? 'Incorrect room password. Please try again.'
            : 'This room is password-protected. Enter the room password to join.',
        });
        return null;
      }
    }

    // If this socket is already in the target room (e.g. tab visibility resync),
    // re-send room:state without spamming leave/join system messages.
    if (this.socketToRoom.get(socket.id) === roomId && existingRoom) {
      const existingUser = existingRoom.users.get(socket.id);
      if (existingUser) {
        socket.emit('room:state', {
          roomId: existingRoom.id,
          hasPassword: Boolean(existingRoom.passwordHash),
          currentUser: existingUser,
          users: this.serializeUsers(existingRoom),
          messages: existingRoom.messages,
          timer: this.serializeTimer(existingRoom.timer),
          typingUsers: Array.from(existingRoom.typingUsers),
        });
        return { room: existingRoom, user: existingUser };
      }
    }

    this.leaveRoom(socket);

    let room = this.rooms.get(roomId);
    if (!room) {
      room = createRoomState(roomId, incomingHash);
      this.rooms.set(roomId, room);
    }

    const username = String(rawUsername || 'Guest').trim().slice(0, 24) || 'Guest';

    const user = {
      socketId: socket.id,
      username,
      color: pickAvatarColor(username),
      goal: '',
      goalDone: false,
      tasks: [],
      focusMinutes: 0,
      joinedAt: Date.now(),
    };

    room.users.set(socket.id, user);
    this.socketToRoom.set(socket.id, room.id);
    socket.join(room.id);

    const joinMsg = this.addSystemMessage(room, `${username} joined the room.`);

    socket.emit('room:state', {
      roomId: room.id,
      hasPassword: Boolean(room.passwordHash),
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

  setUserGoal(socket, { goal, goalDone } = {}) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    if (typeof goal === 'string') {
      user.goal = goal.trim().slice(0, 80);
    }
    if (typeof goalDone === 'boolean') {
      user.goalDone = goalDone;
    }

    this.io.to(roomId).emit('room:users', this.serializeUsers(room));
  }

  addUserTask(socket, text) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    const clean = String(text || '').trim().slice(0, 60);
    if (!clean || user.tasks.length >= MAX_TASKS_PER_USER) return;

    user.tasks.push({
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      done: false,
    });

    this.io.to(roomId).emit('room:users', this.serializeUsers(room));
  }

  toggleUserTask(socket, taskId) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    const task = user.tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.done = !task.done;

    this.io.to(roomId).emit('room:users', this.serializeUsers(room));
  }

  deleteUserTask(socket, taskId) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    user.tasks = user.tasks.filter((t) => t.id !== taskId);
    this.io.to(roomId).emit('room:users', this.serializeUsers(room));
  }

  cheerUser(socket, targetSocketId) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    const target = room.users.get(targetSocketId);
    if (!target || target.socketId === user.socketId) return;

    const cheerMsg = this.addSystemMessage(
      room,
      `✨ ${user.username} cheered ${target.username} on!`
    );
    this.io.to(roomId).emit('chat:message', cheerMsg);
    this.io.to(roomId).emit('room:cheer', {
      fromUsername: user.username,
      toUsername: target.username,
      toSocketId: target.socketId,
    });
  }

  sendMessage(socket, payload) {
    const roomId = this.socketToRoom.get(socket.id);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    const user = room?.users.get(socket.id);
    if (!room || !user) return null;

    const rawText = typeof payload === 'string' ? payload : payload?.text;
    const clientId = typeof payload === 'object' && payload?.clientId ? String(payload.clientId) : null;
    const rawReply = typeof payload === 'object' ? payload?.replyTo : null;

    const trimmed = String(rawText || '').trim().slice(0, 1000);
    if (!trimmed) return null;

    let replyTo = null;
    if (rawReply && rawReply.id && rawReply.text) {
      replyTo = {
        id: String(rawReply.id).slice(0, 64),
        sender: String(rawReply.sender || 'User').trim().slice(0, 24),
        text: String(rawReply.text).trim().slice(0, 120),
      };
    }

    room.typingUsers.delete(user.username);
    this.io.to(roomId).emit('room:typing', Array.from(room.typingUsers));

    const message = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      clientId,
      type: 'message',
      sender: user.username,
      senderSocketId: user.socketId,
      color: user.color,
      text: trimmed,
      replyTo,
      reactions: {},
      timestamp: Date.now(),
    };

    room.messages.push(message);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages.shift();
    }

    this.io.to(roomId).emit('chat:message', message);
    return message;
  }

  deleteMessage(socket, messageId) {
    const ctx = this.getSocketContext(socket);
    if (!ctx || !messageId) return;
    const { roomId, room, user } = ctx;

    const idx = room.messages.findIndex(
      (m) => m.id === messageId && m.type === 'message' && m.senderSocketId === user.socketId
    );
    if (idx === -1) return;

    room.messages.splice(idx, 1);
    this.io.to(roomId).emit('chat:deleted', { messageId });
  }

  toggleMessageReaction(socket, { messageId, emoji } = {}) {
    const ctx = this.getSocketContext(socket);
    if (!ctx) return;
    const { roomId, room, user } = ctx;

    if (!ALLOWED_REACTIONS.has(emoji)) return;
    const msg = room.messages.find((m) => m.id === messageId && m.type === 'message');
    if (!msg) return;

    if (!msg.reactions) msg.reactions = {};
    const currentList = Array.isArray(msg.reactions[emoji]) ? msg.reactions[emoji] : [];
    const exists = currentList.includes(user.username);

    if (exists) {
      const next = currentList.filter((name) => name !== user.username);
      if (next.length === 0) {
        delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = next;
      }
    } else {
      msg.reactions[emoji] = [...currentList, user.username];
    }

    this.io.to(roomId).emit('chat:reactionUpdate', {
      messageId: msg.id,
      reactions: msg.reactions,
    });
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
    const earnedMinutes = Math.max(1, Math.round(room.timer.durationSeconds / 60));

    if (completedMode === 'focus' || completedMode === 'custom') {
      for (const user of room.users.values()) {
        user.focusMinutes += earnedMinutes;
      }
      this.io.to(roomId).emit('room:users', this.serializeUsers(room));
    }

    this.advancePhase(roomId, room, 'Timer');
    const label =
      completedMode === 'focus' || completedMode === 'custom'
        ? 'Focus session complete! Time for a break.'
        : 'Break finished! Ready for the next focus session.';
    const sysMsg = this.addSystemMessage(room, label);
    this.io.to(roomId).emit('chat:message', sysMsg);
    this.io.to(roomId).emit('timer:completed', { completedMode, earnedMinutes });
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
        hasPassword: Boolean(room.passwordHash),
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
