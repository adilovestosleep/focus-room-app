import React from 'react';

export default function OnlineUsers({ users, currentSocketId, className = '' }) {
  return (
    <aside className={`panel ${className}`}>
      <div className="panel-header">
        <h2>Online</h2>
        <span className="room-chip-count">{users.length}</span>
      </div>

      <div className="users-list">
        {users.map((user) => {
          const isMe = user.socketId === currentSocketId;
          const initial = user.username.charAt(0).toUpperCase();

          return (
            <div key={user.socketId} className="user-row">
              <div className="avatar" style={{ backgroundColor: user.color }}>
                {initial}
              </div>
              <div className="user-meta">
                <div className="user-name">
                  {user.username}
                  {isMe && <span className="you-tag">(You)</span>}
                </div>
              </div>
              <span className="online-dot" title="Online" />
            </div>
          );
        })}
      </div>
    </aside>
  );
}
