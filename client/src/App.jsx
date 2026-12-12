import React, { useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import JoinScreen from './components/JoinScreen';
import OnlineUsers from './components/OnlineUsers';
import PomodoroTimer from './components/PomodoroTimer';
import ChatPanel from './components/ChatPanel';

const SESSION_STORAGE_KEY = 'focusroom_session';
const THEME_STORAGE_KEY = 'focusroom_theme';
const DAILY_STATS_KEY = 'focusroom_daily_stats';
const CHAT_SOUND_KEY = 'focusroom_chat_sound';
const MOBILE_TAB_ORDER = ['timer', 'chat', 'users'];

const LOCAL_PRESETS = {
  focus: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
  custom: 45 * 60,
};

const INITIAL_TIMER = {
  mode: 'focus',
  durationSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  isRunning: false,
  completedSessions: 0,
  updatedBy: 'System',
};

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

function readDailyStats() {
  const today = getLocalDateKey();
  try {
    const raw = localStorage.getItem(DAILY_STATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.date === today) {
        return {
          date: today,
          sessions: Number(parsed.sessions) || 0,
          minutes: Number(parsed.minutes) || 0,
          dailyGoal: Number(parsed.dailyGoal) || 4,
          streak: Number(parsed.streak) || 0,
          forest: Array.isArray(parsed.forest) ? parsed.forest.slice(-24) : [],
          lastActiveDate: parsed.lastActiveDate || null,
        };
      }
      const yesterday = getYesterdayKey();
      const preservedStreak =
        parsed.lastActiveDate === yesterday || parsed.lastActiveDate === today
          ? Number(parsed.streak) || 0
          : 0;
      return {
        date: today,
        sessions: 0,
        minutes: 0,
        dailyGoal: Number(parsed.dailyGoal) || 4,
        streak: preservedStreak,
        forest: [],
        lastActiveDate: parsed.lastActiveDate || null,
      };
    }
  } catch {
    // Ignore invalid storage
  }
  return {
    date: today,
    sessions: 0,
    minutes: 0,
    dailyGoal: 4,
    streak: 0,
    forest: [],
    lastActiveDate: null,
  };
}

function saveDailyStats(stats) {
  try {
    localStorage.setItem(DAILY_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

function readSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.username && parsed.roomId) {
      return parsed;
    }
  } catch {
    // Ignore invalid storage
  }
  return null;
}

function saveSession(nextSession) {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

function readSavedTheme() {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    if (t === 'dark' || t === 'light') return t;
  } catch {
    // Ignore
  }
  return 'light';
}

function formatMiniTime(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function playChatPing() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
    setTimeout(() => ctx.close().catch(() => {}), 250);
  } catch {
    // Ignore
  }
}

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Warm singing-bowl chime with harmonic overtones
    [
      { freq: 432, peak: 0.14, dur: 1.5, delay: 0 },
      { freq: 648, peak: 0.08, dur: 1.2, delay: 0.05 },
      { freq: 864, peak: 0.05, dur: 1.0, delay: 0.18 },
    ].forEach(({ freq, peak, dur, delay }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(peak, now + delay + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.05);
    });
  } catch {
    // Audio playback may be blocked if user hasn't interacted yet
  }
}

export default function App() {
  const [theme, setTheme] = useState(() => readSavedTheme());
  const [dailyStats, setDailyStats] = useState(() => readDailyStats());
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [cheerToast, setCheerToast] = useState('');
  const [treeStatus, setTreeStatus] = useState('growing');
  const [chatSoundEnabled, setChatSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem(CHAT_SOUND_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const chatSoundRef = useRef(chatSoundEnabled);
  chatSoundRef.current = chatSoundEnabled;
  const swipeStartRef = useRef(null);

  const [session, setSession] = useState(() => readSavedSession());
  const [hasJoined, setHasJoined] = useState(false);
  const [isJoining, setIsJoining] = useState(() => Boolean(readSavedSession()));
  const [joinError, setJoinError] = useState('');
  const [activeRoomId, setActiveRoomId] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [isConnected, setIsConnected] = useState(socket.connected);
  const [currentUser, setCurrentUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [timer, setTimer] = useState(INITIAL_TIMER);
  const [copied, setCopied] = useState(false);
  const [mobileTab, setMobileTab] = useState('timer');
  const [unreadCount, setUnreadCount] = useState(0);

  const mobileTabRef = useRef(mobileTab);
  mobileTabRef.current = mobileTab;

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const pendingQueueRef = useRef([]);
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    let wakeLock = null;
    const acquireLock = async () => {
      if (!timer.isRunning || document.visibilityState !== 'visible') return;
      if ('wakeLock' in navigator) {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
        } catch {
          // Wake lock not permitted or unsupported
        }
      }
    };

    acquireLock();
    const onVis = () => {
      if (document.visibilityState === 'visible' && timer.isRunning) {
        acquireLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [timer.isRunning]);

  useEffect(() => {
    if (session && !socket.connected) {
      socket.connect();
    }
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && sessionRef.current) {
        if (!socket.connected) {
          socket.connect();
        } else {
          socket.emit('room:join', sessionRef.current);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const onConnect = () => {
      setIsConnected(true);
      if (sessionRef.current) {
        socket.emit('room:join', sessionRef.current);
      }
    };

    const onDisconnect = () => {
      setIsConnected(false);
    };

    const onRoomState = (payload) => {
      setActiveRoomId(payload.roomId || '');
      setHasPassword(Boolean(payload.hasPassword));
      setCurrentUser(payload.currentUser);
      setUsers(payload.users || []);
      const serverMsgs = payload.messages || [];
      setMessages((prev) => {
        const serverIds = new Set(serverMsgs.map((m) => m.id));
        const serverClientIds = new Set(serverMsgs.map((m) => m.clientId).filter(Boolean));
        const stillPending = prev.filter(
          (m) => m.status && !serverIds.has(m.id) && !serverClientIds.has(m.clientId)
        );
        return [...serverMsgs, ...stillPending];
      });
      setTimer(payload.timer || INITIAL_TIMER);
      setTypingUsers(payload.typingUsers || []);
      setHasJoined(true);
      setIsJoining(false);
      setJoinError('');
      if (sessionRef.current) {
        saveSession(sessionRef.current);
      }
      if (pendingQueueRef.current.length > 0) {
        const toFlush = [...pendingQueueRef.current];
        pendingQueueRef.current = [];
        toFlush.forEach((item) => sendWithAck(item));
      }
    };

    const onRoomError = (payload) => {
      clearSavedSession();
      setSession(null);
      setHasJoined(false);
      setIsJoining(false);
      setJoinError(payload?.message || 'Unable to join room.');
      socket.disconnect();
    };

    const onRoomUsers = (nextUsers) => {
      setUsers(nextUsers || []);
    };

    const onChatMessage = (msg) => {
      let wasNew = false;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) {
          return prev;
        }
        wasNew = true;
        if (msg.clientId) {
          const withoutPending = prev.filter((m) => m.clientId !== msg.clientId);
          return [...withoutPending, msg];
        }
        return [...prev, msg];
      });
      if (wasNew && msg.type === 'message') {
        const fromOther = msg.sender !== sessionRef.current?.username;
        if (mobileTabRef.current !== 'chat') {
          setUnreadCount((count) => count + 1);
          if (fromOther && chatSoundRef.current) {
            playChatPing();
          }
        } else if (document.visibilityState !== 'visible' && fromOther && chatSoundRef.current) {
          playChatPing();
        }
      }
    };

    const onChatDeleted = ({ messageId }) => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    };

    const onReactionUpdate = ({ messageId, reactions }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions } : m))
      );
    };

    const onCheer = ({ fromUsername, toUsername }) => {
      setCheerToast(`✨ ${fromUsername} cheered ${toUsername} on!`);
      setTimeout(() => {
        setCheerToast('');
      }, 3200);
    };

    const onTyping = (names) => {
      setTypingUsers(names || []);
    };

    const onTimerState = (nextTimer) => {
      setTimer(nextTimer);
      if (nextTimer?.isRunning) {
        setTreeStatus('growing');
      }
    };

    const onTimerCompleted = ({ completedMode, earnedMinutes } = {}) => {
      playCompletionChime();

      const isFocus = completedMode === 'focus' || completedMode === 'custom';
      if (isFocus) {
        setTreeStatus('bloomed');
        const mins = Number(earnedMinutes) || 25;
        setDailyStats((prev) => {
          const today = getLocalDateKey();
          const yesterday = getYesterdayKey();
          const baseSessions = prev.date === today ? prev.sessions : 0;
          const baseMins = prev.date === today ? prev.minutes : 0;
          let nextStreak = prev.streak || 0;
          if (prev.lastActiveDate !== today) {
            nextStreak = prev.lastActiveDate === yesterday ? nextStreak + 1 : 1;
          }
          const updated = {
            date: today,
            sessions: baseSessions + 1,
            minutes: baseMins + mins,
            dailyGoal: prev.dailyGoal || 4,
            streak: nextStreak,
            forest: [...(prev.date === today && Array.isArray(prev.forest) ? prev.forest : []), 'bloomed'].slice(-24),
            lastActiveDate: today,
          };
          saveDailyStats(updated);
          return updated;
        });
      }

      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.visibilityState !== 'visible'
      ) {
        new Notification('FocusRoom Timer', {
          body: isFocus
            ? 'Focus session complete! Time for a break.'
            : 'Break finished! Ready for your next focus session.',
        });
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('room:error', onRoomError);
    socket.on('room:users', onRoomUsers);
    socket.on('chat:message', onChatMessage);
    socket.on('chat:deleted', onChatDeleted);
    socket.on('chat:reactionUpdate', onReactionUpdate);
    socket.on('room:cheer', onCheer);
    socket.on('room:typing', onTyping);
    socket.on('timer:state', onTimerState);
    socket.on('timer:completed', onTimerCompleted);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('room:error', onRoomError);
      socket.off('room:users', onRoomUsers);
      socket.off('chat:message', onChatMessage);
      socket.off('chat:deleted', onChatDeleted);
      socket.off('chat:reactionUpdate', onReactionUpdate);
      socket.off('room:cheer', onCheer);
      socket.off('room:typing', onTyping);
      socket.off('timer:state', onTimerState);
      socket.off('timer:completed', onTimerCompleted);
    };
  }, []);

  const recordTreeOutcome = (outcome) => {
    setDailyStats((prev) => {
      const today = getLocalDateKey();
      const baseForest = prev.date === today && Array.isArray(prev.forest) ? prev.forest : [];
      const updated = {
        ...prev,
        date: today,
        forest: [...baseForest, outcome].slice(-24),
      };
      saveDailyStats(updated);
      return updated;
    });
  };

  const sendWithAck = (item) => {
    socket.emit('chat:send', item, (ack) => {
      if (ack?.ok && ack.message) {
        setMessages((prev) => {
          const filtered = prev.filter(
            (m) => m.id !== ack.message.id && m.clientId !== item.clientId
          );
          return [...filtered, ack.message];
        });
      }
    });
  };

  const handleSendMessage = (rawText, replyTo = null) => {
    const clean = String(rawText || '').trim().slice(0, 1000);
    if (!clean) return;
    const clientId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimistic = {
      id: clientId,
      clientId,
      type: 'message',
      sender: currentUserRef.current?.username || sessionRef.current?.username || 'You',
      senderSocketId: currentUserRef.current?.socketId || socket.id,
      color: currentUserRef.current?.color || '#8B5A2B',
      text: clean,
      replyTo,
      reactions: {},
      timestamp: Date.now(),
      status: socket.connected ? 'sending' : 'queued',
    };

    setMessages((prev) => [...prev, optimistic]);

    const payload = replyTo ? { text: clean, clientId, replyTo } : { text: clean, clientId };
    if (socket.connected) {
      sendWithAck(payload);
    } else {
      pendingQueueRef.current.push(payload);
    }
  };

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // Ignore
    }
  };

  const handleAdjustDailyGoal = (delta) => {
    setDailyStats((prev) => {
      const nextGoal = Math.max(1, Math.min(12, (prev.dailyGoal || 4) + delta));
      const updated = { ...prev, dailyGoal: nextGoal };
      saveDailyStats(updated);
      return updated;
    });
  };

  const handleToggleChatSound = () => {
    setChatSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHAT_SOUND_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleTouchStart = (e) => {
    if (e.target.closest('input, textarea, .volume-slider')) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!swipeStartRef.current) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeStartRef.current.x;
    const dy = touch.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;

    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const idx = MOBILE_TAB_ORDER.indexOf(mobileTabRef.current);
    if (dx < 0 && idx < MOBILE_TAB_ORDER.length - 1) {
      handleSelectMobileTab(MOBILE_TAB_ORDER[idx + 1]);
    } else if (dx > 0 && idx > 0) {
      handleSelectMobileTab(MOBILE_TAB_ORDER[idx - 1]);
    }
  };

  const handleSelectMobileTab = (tab) => {
    setMobileTab(tab);
    if (tab === 'chat') {
      setUnreadCount(0);
    }
  };

  const handleJoin = ({ username, roomId, password = '' }) => {
    const nextSession = { username, roomId, password };
    setSession(nextSession);
    setJoinError('');
    setIsJoining(true);
    setMobileTab('timer');
    setUnreadCount(0);
    if (!socket.connected) {
      socket.connect();
    } else {
      socket.emit('room:join', nextSession);
    }
  };

  const handleLeave = () => {
    clearSavedSession();
    socket.emit('room:leave');
    socket.disconnect();
    setSession(null);
    setHasJoined(false);
    setIsJoining(false);
    setJoinError('');
    setActiveRoomId('');
    setHasPassword(false);
    setCurrentUser(null);
    setUsers([]);
    setMessages([]);
    setTypingUsers([]);
    setTimer(INITIAL_TIMER);
    setUnreadCount(0);
  };

  const handleCopyRoom = async () => {
    const code = activeRoomId || session?.roomId;
    if (!code) return;
    const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (!hasJoined) {
    return (
      <JoinScreen
        onJoin={handleJoin}
        joinError={joinError}
        isJoining={isJoining}
      />
    );
  }

  return (
    <div className="workspace-shell" data-mode={timer.mode}>
      {cheerToast && <div className="cheer-toast">{cheerToast}</div>}

      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-badge">F</div>
          <span className="topbar-title">FocusRoom</span>
          <button
            type="button"
            className="room-pill"
            onClick={handleCopyRoom}
            title="Tap to copy room code"
          >
            <span className="room-label">Room</span>
            <strong className="room-code-text">
              {copied ? 'Copied!' : `#${activeRoomId || session?.roomId}`}
            </strong>
            {hasPassword && (
              <span className="lock-tag" aria-label="Password protected">
                🔒
              </span>
            )}
            <span className="copy-btn">{copied ? '✓' : 'Copy'}</span>
          </button>
        </div>

        <div className="topbar-right">
          {notifPermission !== 'unsupported' && notifPermission !== 'granted' && (
            <button
              type="button"
              className="icon-pill-btn"
              onClick={handleRequestNotifications}
              title="Enable session end alerts"
              aria-label="Enable session end alerts"
            >
              <span className="pill-icon">🔔</span>
              <span className="pill-label">Alerts</span>
            </button>
          )}
          <button
            type="button"
            className="icon-pill-btn"
            onClick={handleToggleTheme}
            title={theme === 'dark' ? 'Switch to Warm Parchment' : 'Switch to Midnight Espresso'}
            aria-label="Toggle color theme"
          >
            <span className="pill-icon">{theme === 'dark' ? '☀️' : '🌙'}</span>
            <span className="pill-label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <span className={`status-badge ${isConnected ? '' : 'offline'}`}>
            <span className="status-dot" />
            <span className="status-text">{isConnected ? 'Live' : 'Reconnecting'}</span>
          </span>
          <button type="button" className="btn btn-danger" onClick={handleLeave}>
            <span className="leave-full">Leave Room</span>
            <span className="leave-short">Leave</span>
          </button>
        </div>
      </header>

      <nav className="mobile-tabs" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-tab ${mobileTab === 'timer' ? 'active' : ''}`}
          onClick={() => handleSelectMobileTab('timer')}
        >
          Timer ({formatMiniTime(timer.remainingSeconds)})
        </button>
        <button
          type="button"
          className={`mobile-tab ${mobileTab === 'chat' ? 'active' : ''}`}
          onClick={() => handleSelectMobileTab('chat')}
        >
          Chat
          {unreadCount > 0 && <span className="mobile-badge">{unreadCount}</span>}
        </button>
        <button
          type="button"
          className={`mobile-tab ${mobileTab === 'users' ? 'active' : ''}`}
          onClick={() => handleSelectMobileTab('users')}
        >
          Online ({users.length})
        </button>
      </nav>

      <main className="workspace-grid" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        <OnlineUsers
          users={users}
          currentSocketId={currentUser?.socketId || socket.id}
          onSetGoal={(payload) => socket.emit('user:setGoal', payload)}
          onAddTask={(text) => socket.emit('user:addTask', { text })}
          onToggleTask={(taskId) => socket.emit('user:toggleTask', { taskId })}
          onDeleteTask={(taskId) => socket.emit('user:deleteTask', { taskId })}
          onCheerUser={(targetSocketId) => socket.emit('user:cheer', { targetSocketId })}
          className={mobileTab !== 'users' ? 'mobile-hidden' : ''}
        />

        <PomodoroTimer
          timer={timer}
          treeStatus={treeStatus}
          dailyStats={dailyStats}
          onAdjustDailyGoal={handleAdjustDailyGoal}
          onStart={() => {
            setTreeStatus('growing');
            setTimer((prev) => ({
              ...prev,
              isRunning: true,
              remainingSeconds: prev.remainingSeconds <= 0 ? prev.durationSeconds : prev.remainingSeconds,
              updatedBy: currentUser?.username || 'You',
            }));
            socket.emit('timer:start');
          }}
          onPause={() => {
            setTimer((prev) => ({
              ...prev,
              isRunning: false,
              updatedBy: currentUser?.username || 'You',
            }));
            socket.emit('timer:pause');
          }}
          onReset={() => {
            const isFocus = timer.mode === 'focus' || timer.mode === 'custom';
            if (isFocus && (timer.isRunning || timer.remainingSeconds < timer.durationSeconds)) {
              setTreeStatus('dead');
              if (treeStatus !== 'dead') recordTreeOutcome('dead');
            }
            setTimer((prev) => ({
              ...prev,
              isRunning: false,
              remainingSeconds: prev.durationSeconds,
              updatedBy: currentUser?.username || 'You',
            }));
            socket.emit('timer:reset');
          }}
          onSetMode={(mode) => {
            const isFocus = timer.mode === 'focus' || timer.mode === 'custom';
            if (isFocus && (timer.isRunning || timer.remainingSeconds < timer.durationSeconds)) {
              setTreeStatus('dead');
              if (treeStatus !== 'dead') recordTreeOutcome('dead');
            } else {
              setTreeStatus('growing');
            }
            const nextSecs = LOCAL_PRESETS[mode] || 25 * 60;
            setTimer((prev) => ({
              ...prev,
              mode,
              durationSeconds: nextSecs,
              remainingSeconds: nextSecs,
              isRunning: false,
              updatedBy: currentUser?.username || 'You',
            }));
            socket.emit('timer:setMode', { mode });
          }}
          onSetCustom={(minutes) => {
            setTreeStatus('growing');
            const clamped = Math.max(1, Math.min(180, Math.round(Number(minutes) || 45)));
            const nextSecs = clamped * 60;
            setTimer((prev) => ({
              ...prev,
              mode: 'custom',
              durationSeconds: nextSecs,
              remainingSeconds: nextSecs,
              isRunning: false,
              updatedBy: currentUser?.username || 'You',
            }));
            socket.emit('timer:setCustom', { minutes: clamped });
          }}
          onSkip={() => {
            const isFocus = timer.mode === 'focus' || timer.mode === 'custom';
            if (isFocus && (timer.isRunning || timer.remainingSeconds < timer.durationSeconds)) {
              setTreeStatus('dead');
              if (treeStatus !== 'dead') recordTreeOutcome('dead');
            }
            socket.emit('timer:skip');
          }}
          className={mobileTab !== 'timer' ? 'mobile-hidden' : ''}
        />

        <ChatPanel
          messages={messages}
          typingUsers={typingUsers}
          isConnected={isConnected}
          chatSoundEnabled={chatSoundEnabled}
          onToggleChatSound={handleToggleChatSound}
          currentSocketId={currentUser?.socketId || socket.id}
          currentUsername={currentUser?.username || session?.username}
          onSendMessage={handleSendMessage}
          onDeleteMessage={(messageId) => socket.emit('chat:delete', { messageId })}
          onToggleReaction={(messageId, emoji) =>
            socket.emit('chat:react', { messageId, emoji })
          }
          onTypingChange={(isTyping) => socket.emit('chat:typing', { isTyping })}
          className={mobileTab !== 'chat' ? 'mobile-hidden' : ''}
        />
      </main>
    </div>
  );
}
