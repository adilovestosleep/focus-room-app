import React, { useEffect, useRef, useState } from 'react';

const QUICK_EMOJIS = ['👏', '🔥', '☕', '❤️'];
const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+)/g;

function triggerHaptic(duration = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(duration);
    } catch {
      // Ignore if blocked by browser
    }
  }
  // Subtle tactile pop sound for devices without web vibration (e.g. iPhone Safari)
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.035);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
    setTimeout(() => ctx.close().catch(() => {}), 100);
  } catch {
    // Ignore
  }
}

function formatClock(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderMessageText(text) {
  const parts = String(text || '').split(URL_SPLIT_REGEX);
  return parts.map((part, idx) => {
    if (part.startsWith('http://') || part.startsWith('https://')) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="chat-link"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function ChatPanel({
  messages,
  typingUsers,
  isConnected = true,
  chatSoundEnabled = true,
  onToggleChatSound,
  currentSocketId,
  currentUsername,
  onSendMessage,
  onDeleteMessage,
  onToggleReaction,
  onTypingChange,
  className = '',
}) {
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [activeReactMsgId, setActiveReactMsgId] = useState(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const listRef = useRef(null);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const nearBottomRef = useRef(true);
  const longPressTimerRef = useRef(null);
  const pointerStartRef = useRef({ x: 0, y: 0 });

  const scrollToBottom = (behavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior });
    setShowScrollBtn(false);
    nearBottomRef.current = true;
  };

  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    const isMine =
      lastMsg &&
      (lastMsg.senderSocketId === currentSocketId || lastMsg.sender === currentUsername);

    if (nearBottomRef.current || isMine) {
      scrollToBottom('smooth');
    } else if (messages.length > 0) {
      setShowScrollBtn(true);
    }
  }, [messages.length, currentSocketId, currentUsername]);

  useEffect(() => {
    if (!activeReactMsgId) return undefined;
    const handleOutside = (e) => {
      if (
        e.target.closest('.emoji-picker-inline') ||
        e.target.closest('.react-trigger-btn')
      ) {
        return;
      }
      setActiveReactMsgId(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [activeReactMsgId]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleBubblePointerDown = (e, msg) => {
    if (msg.status) return;
    cancelLongPress();
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = setTimeout(() => {
      triggerHaptic(14);
      setActiveReactMsgId((prev) => (prev === msg.id ? null : msg.id));
    }, 420);
  };

  const handleBubblePointerMove = (e) => {
    if (!longPressTimerRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > 10 || dy > 10) {
      cancelLongPress();
    }
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNear = distFromBottom < 90;
    nearBottomRef.current = isNear;
    if (isNear && showScrollBtn) {
      setShowScrollBtn(false);
    }
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    setDraft(value);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(96, textareaRef.current.scrollHeight)}px`;
    }

    onTypingChange(Boolean(value.trim()));
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = setTimeout(() => {
        onTypingChange(false);
      }, 1800);
    }
  };

  const submitMessage = () => {
    if (!draft.trim()) return;
    onSendMessage(draft, replyingTo);
    setDraft('');
    setReplyingTo(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onTypingChange(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitMessage();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleStartReply = (msg) => {
    setReplyingTo({
      id: msg.id,
      sender: msg.sender,
      text: msg.text.slice(0, 120),
    });
    setActiveReactMsgId(null);
    textareaRef.current?.focus();
  };

  const scrollToMessage = (messageId) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('highlight-flash');
      setTimeout(() => el.classList.remove('highlight-flash'), 1100);
    }
  };

  const othersTyping = typingUsers.filter((name) => name !== currentUsername);

  return (
    <section className={`panel chat-panel ${className}`}>
      <div className="panel-header">
        <div className="chat-header-title">
          <h2>Live Chat</h2>
          {!isConnected && <span className="chat-offline-pill">Reconnecting…</span>}
        </div>
        <div className="chat-header-actions">
          {onToggleChatSound && (
            <button
              type="button"
              className="chat-sound-btn"
              onClick={onToggleChatSound}
              title={chatSoundEnabled ? 'Mute chat ping' : 'Unmute chat ping'}
              aria-label={chatSoundEnabled ? 'Mute chat ping' : 'Unmute chat ping'}
            >
              {chatSoundEnabled ? '🔔' : '🔕'}
            </button>
          )}
          <span className="room-chip-count">{messages.length}</span>
        </div>
      </div>

      <div className="chat-messages-wrap">
        <div className="chat-messages" ref={listRef} onScroll={handleScroll}>
          {messages.length === 0 && (
            <div className="chat-empty-state">
              No messages yet — say hello or share what you&apos;re working on.
            </div>
          )}

          {messages.map((msg, idx) => {
            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="system-msg">
                  {msg.text}
                </div>
              );
            }

            const prev = messages[idx - 1];
            const isGrouped =
              prev &&
              prev.type === 'message' &&
              prev.sender === msg.sender &&
              msg.timestamp - prev.timestamp < 2 * 60 * 1000;

            const isMine =
              msg.senderSocketId === currentSocketId || msg.sender === currentUsername;
            const reactionEntries = Object.entries(msg.reactions || {}).filter(
              ([, usersList]) => Array.isArray(usersList) && usersList.length > 0
            );
            const pickerOpen = activeReactMsgId === msg.id;

            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={`chat-bubble-row ${isMine ? 'mine' : ''} ${
                  isGrouped ? 'grouped' : ''
                } ${msg.status ? 'pending' : ''}`}
              >
                {!isGrouped ? (
                  <div
                    className="avatar"
                    style={{ backgroundColor: msg.color || '#8B5A2B' }}
                  >
                    {msg.sender.charAt(0).toUpperCase()}
                  </div>
                ) : (
                  <div className="avatar-spacer" />
                )}

                <div className="chat-bubble-wrap">
                  <div
                    className="chat-bubble"
                    onPointerDown={(e) => handleBubblePointerDown(e, msg)}
                    onPointerMove={handleBubblePointerMove}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onContextMenu={(e) => {
                      if (msg.status) return;
                      e.preventDefault();
                      setActiveReactMsgId((p) => (p === msg.id ? null : msg.id));
                    }}
                  >
                    {!isGrouped && (
                      <div className="chat-meta">
                        <span className="chat-sender">{msg.sender}</span>
                        <div className="chat-meta-right">
                          <span className="chat-time">{formatClock(msg.timestamp)}</span>
                          {!msg.status && (
                            <button
                              type="button"
                              className="react-trigger-btn"
                              onClick={() =>
                                setActiveReactMsgId((p) => (p === msg.id ? null : msg.id))
                              }
                              title="Reply or react"
                              aria-label="Reply or react"
                            >
                              +
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {msg.replyTo && (
                      <button
                        type="button"
                        className="reply-quote-box"
                        onClick={() => scrollToMessage(msg.replyTo.id)}
                      >
                        <span className="reply-quote-sender">{msg.replyTo.sender}</span>
                        <span className="reply-quote-text">{msg.replyTo.text}</span>
                      </button>
                    )}

                    <div className="chat-text">{renderMessageText(msg.text)}</div>
                    {msg.status && (
                      <div className="msg-status-label">
                        {msg.status === 'queued' ? 'Queued • offline' : 'Sending…'}
                      </div>
                    )}
                  </div>

                  {(pickerOpen || reactionEntries.length > 0) && (
                    <div className={`reactions-row ${isMine ? 'mine' : ''}`}>
                      {reactionEntries.map(([emoji, usersList]) => {
                        const reactedByMe = usersList.includes(currentUsername);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            className={`reaction-pill ${reactedByMe ? 'active' : ''}`}
                            onClick={() => {
                              triggerHaptic(10);
                              onToggleReaction(msg.id, emoji);
                            }}
                            title={usersList.join(', ')}
                          >
                            <span>{emoji}</span>
                            <span className="reaction-count">{usersList.length}</span>
                          </button>
                        );
                      })}

                      {pickerOpen && (
                        <div className="emoji-picker-inline">
                          {QUICK_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className="emoji-choice-btn"
                              onClick={() => {
                                triggerHaptic(10);
                                onToggleReaction(msg.id, emoji);
                                setActiveReactMsgId(null);
                              }}
                            >
                              {emoji}
                            </button>
                          ))}
                          <span className="picker-divider" />
                          <button
                            type="button"
                            className="picker-action-btn"
                            onClick={() => handleStartReply(msg)}
                          >
                            Reply
                          </button>
                          {isMine && onDeleteMessage && (
                            <button
                              type="button"
                              className="picker-action-btn danger"
                              onClick={() => {
                                triggerHaptic(12);
                                onDeleteMessage(msg.id);
                                setActiveReactMsgId(null);
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {showScrollBtn && (
          <button
            type="button"
            className="jump-latest-btn"
            onClick={() => scrollToBottom('smooth')}
          >
            ↓ New messages
          </button>
        )}
      </div>

      <div className="typing-bar">
        {othersTyping.length === 1 && `${othersTyping[0]} is typing...`}
        {othersTyping.length > 1 && `${othersTyping.join(', ')} are typing...`}
      </div>

      {replyingTo && (
        <div className="reply-compose-bar">
          <div className="reply-compose-meta">
            <span className="reply-compose-label">Replying to {replyingTo.sender}</span>
            <span className="reply-compose-snippet">{replyingTo.text}</span>
          </div>
          <button
            type="button"
            className="reply-cancel-btn"
            onClick={() => setReplyingTo(null)}
            aria-label="Cancel reply"
          >
            ×
          </button>
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <textarea
          ref={textareaRef}
          rows={1}
          className="text-input chat-textarea"
          placeholder={isConnected ? 'Message the room...' : 'Offline — messages will queue...'}
          maxLength={1000}
          value={draft}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" className="btn btn-secondary">
          Send
        </button>
      </form>
    </section>
  );
}
