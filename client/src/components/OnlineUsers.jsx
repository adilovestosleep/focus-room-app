import React, { useEffect, useState } from 'react';

export default function OnlineUsers({
  users,
  currentSocketId,
  onSetGoal,
  className = '',
}) {
  const me = users.find((u) => u.socketId === currentSocketId);
  const [goalDraft, setGoalDraft] = useState(me?.goal || '');

  useEffect(() => {
    setGoalDraft(me?.goal || '');
  }, [me?.goal]);

  const handleGoalSubmit = (e) => {
    e.preventDefault();
    onSetGoal({ goal: goalDraft, goalDone: false });
  };

  const handleToggleDone = () => {
    if (!me?.goal) return;
    onSetGoal({ goalDone: !me.goalDone });
  };

  return (
    <aside className={`panel ${className}`}>
      <div className="panel-header">
        <h2>Online & Goals</h2>
        <span className="room-chip-count">{users.length}</span>
      </div>

      <form className="goal-form" onSubmit={handleGoalSubmit}>
        <label htmlFor="my-study-goal" className="goal-form-label">
          Your Study Goal
        </label>
        <div className="goal-input-row">
          <input
            id="my-study-goal"
            className="goal-input"
            type="text"
            placeholder="e.g. Finish Ch. 4 notes"
            maxLength={80}
            value={goalDraft}
            onChange={(e) => setGoalDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary btn-compact">
            Set
          </button>
        </div>
        {me?.goal && (
          <button
            type="button"
            className={`goal-done-toggle ${me.goalDone ? 'done' : ''}`}
            onClick={handleToggleDone}
          >
            {me.goalDone ? 'Completed ✓ (tap to undo)' : 'Mark goal complete'}
          </button>
        )}
      </form>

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
                <div className="user-name-line">
                  <span className="user-name">
                    {user.username}
                    {isMe && <span className="you-tag">(You)</span>}
                  </span>
                  {user.focusMinutes > 0 && (
                    <span className="focus-mins-badge">{user.focusMinutes}m</span>
                  )}
                </div>
                {user.goal && (
                  <div className={`user-goal ${user.goalDone ? 'done' : ''}`}>
                    {user.goalDone ? `✓ ${user.goal}` : user.goal}
                  </div>
                )}
              </div>
              <span className="online-dot" title="Online" />
            </div>
          );
        })}
      </div>
    </aside>
  );
}
