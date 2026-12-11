import React, { useEffect, useRef, useState } from 'react';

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
  onTypingChange,
  className = '',
}) {
  const [draft, setDraft] = useState('');
  const bottomRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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
              <div className="chat-bubble">
                <div className="chat-meta">
                  <span className="chat-sender">{msg.sender}</span>
                  <span className="chat-time">{formatClock(msg.timestamp)}</span>
                </div>
                <div className="chat-text">{msg.text}</div>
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
