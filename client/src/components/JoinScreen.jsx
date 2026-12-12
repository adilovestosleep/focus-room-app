import React, { useEffect, useState } from 'react';
import { API_BASE } from '../socket';

function generateRoomCode() {
  const adjectives = ['focus', 'deep', 'study', 'quiet', 'sprint', 'flow'];
  const nouns = ['lounge', 'pod', 'desk', 'hub', 'studio', 'room'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${adj}-${noun}-${num}`;
}

export default function JoinScreen({ onJoin, joinError, isJoining }) {
  const [username, setUsername] = useState('');
  const [roomId, setRoomId] = useState(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('room');
      return param ? param.trim().slice(0, 32) : 'study-lounge';
    } catch {
      return 'study-lounge';
    }
  });
  const [password, setPassword] = useState('');
  const [activeRooms, setActiveRooms] = useState([]);

  useEffect(() => {
    let isMounted = true;
    fetch(`${API_BASE}/api/rooms`)
      .then((res) => (res.ok ? res.json() : { rooms: [] }))
      .then((data) => {
        if (isMounted && Array.isArray(data.rooms)) {
          setActiveRooms(data.rooms);
        }
      })
      .catch(() => {
        // Server might still be waking up; ignore quietly
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!username.trim() || !roomId.trim() || isJoining) return;
    onJoin({
      username: username.trim(),
      roomId: roomId.trim(),
      password: password.trim(),
    });
  };

  return (
    <div className="join-shell">
      <div className="ambient-orb orb-1" />
      <div className="ambient-orb orb-2" />

      <div className="join-card">
        <div className="brand-row">
          <div className="brand-badge">F</div>
          <div>
            <h1>FocusRoom</h1>
            <span className="brand-tag">Real-time study & deep work</span>
          </div>
        </div>
        <p className="join-subtitle">
          Drop into a shared room to see who&apos;s online, message live, and stay locked in on a synchronized Pomodoro timer.
        </p>

        {joinError && (
          <div className="join-error" role="alert">
            {joinError}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field-group">
            <label htmlFor="username">Your Name</label>
            <input
              id="username"
              className="text-input"
              type="text"
              placeholder="e.g. Alex"
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="field-group">
            <label htmlFor="roomId">Room Code</label>
            <div className="input-row">
              <input
                id="roomId"
                className="text-input"
                type="text"
                placeholder="e.g. study-lounge"
                maxLength={32}
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setRoomId(generateRoomCode())}
              >
                Random
              </button>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="roomPassword">Room Password (Optional)</label>
            <input
              id="roomPassword"
              className="text-input"
              type="password"
              placeholder="Leave blank for open room"
              maxLength={48}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={isJoining}>
            {isJoining ? 'Joining...' : 'Enter Room'}
          </button>
        </form>

        {activeRooms.length > 0 && (
          <div className="active-rooms-box">
            <h2>Live Rooms</h2>
            <div className="room-chip-list">
              {activeRooms.map((room) => (
                <button
                  key={room.roomId}
                  type="button"
                  className="room-chip"
                  onClick={() => setRoomId(room.roomId)}
                >
                  <span className="room-chip-dot" />
                  <span>#{room.roomId}</span>
                  {room.hasPassword && <span className="lock-tag">Locked</span>}
                  <span className="room-chip-count">{room.userCount} online</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
