import React, { useEffect, useRef, useState } from 'react';

const QUICK_EMOJIS = ['👏', '🔥', '☕', '❤️'];

function formatClock(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ChatPanel({
  messages,
  typingUsers,
  currentSocketId,
  currentUsername,
  onSendMessage,
  onToggleReaction,
  onTypingChange,
  className = '',
}) {
  const [draft, setDraft] = useState('');
  const [activeReactMsgId, setActiveReactMsgId] = useState(null);
  const bottomRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const handleInputChange = (e) => {
    const value = e.target.value;
    setDraft(value);

    onTypingChange(Boolean(value.trim()));
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = setTimeout(() => {
        onTypingChange(false);
      }, 1800);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendMessage(draft);
    setDraft('');
    onTypingChange(false);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  };

  const othersTyping = typingUsers.filter((name) => name !== currentUsername);

  return (
    <section className={`panel chat-panel ${className}`}>
      <div className="panel-header">
        <h2>Live Chat</h2>
        <span className="room-chip-count">{messages.length}</span>
      </div>

      <div className="chat-messages">
        {messages.map((msg) => {
          if (msg.type === 'system') {
            return (
              <div key={msg.id} className="system-msg">
                {msg.text}
              </div>
            );
          }

          const isMine = msg.senderSocketId === currentSocketId;
          const reactionEntries = Object.entries(msg.reactions || {}).filter(
            ([, usersList]) => Array.isArray(usersList) && usersList.length > 0
          );
          const pickerOpen = activeReactMsgId === msg.id;

          return (
            <div
              key={msg.id}
              className={`chat-bubble-row ${isMine ? 'mine' : ''}`}
            >
              <div
                className="avatar"
                style={{ backgroundColor: msg.color || '#8B5A2B' }}
              >
                {msg.sender.charAt(0).toUpperCase()}
              </div>
              <div className="chat-bubble-wrap">
                <div className="chat-bubble">
                  <div className="chat-meta">
                    <span className="chat-sender">{msg.sender}</span>
                    <div className="chat-meta-right">
                      <span className="chat-time">{formatClock(msg.timestamp)}</span>
                      <button
                        type="button"
                        className="react-trigger-btn"
                        onClick={() =>
                          setActiveReactMsgId((prev) => (prev === msg.id ? null : msg.id))
                        }
                        title="Add reaction"
                        aria-label="Add reaction"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="chat-text">{msg.text}</div>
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
                          onClick={() => onToggleReaction(msg.id, emoji)}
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
                              onToggleReaction(msg.id, emoji);
                              setActiveReactMsgId(null);
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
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

      <div className="typing-bar">
        {othersTyping.length === 1 && `${othersTyping[0]} is typing...`}
        {othersTyping.length > 1 && `${othersTyping.join(', ')} are typing...`}
      </div>

      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          className="text-input"
          type="text"
          placeholder="Message the room..."
          maxLength={1000}
          value={draft}
          onChange={handleInputChange}
        />
        <button type="submit" className="btn btn-secondary">
          Send
        </button>
      </form>
    </section>
  );
}
