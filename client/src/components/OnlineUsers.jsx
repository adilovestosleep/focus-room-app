import React, { useEffect, useState } from 'react';

export default function OnlineUsers({
  users,
  currentSocketId,
  onSetGoal,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onCheerUser,
  className = '',
}) {
  const me = users.find((u) => u.socketId === currentSocketId);
  const [goalDraft, setGoalDraft] = useState(me?.goal || '');
  const [taskDraft, setTaskDraft] = useState('');
  const [cheeredId, setCheeredId] = useState(null);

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

  const handleAddTask = (e) => {
    e.preventDefault();
    const clean = taskDraft.trim();
    if (!clean) return;
    onAddTask(clean);
    setTaskDraft('');
  };

  const handleCheer = (targetSocketId) => {
    onCheerUser(targetSocketId);
    setCheeredId(targetSocketId);
    setTimeout(() => {
      setCheeredId((prev) => (prev === targetSocketId ? null : prev));
    }, 1200);
  };

  const myTasks = me?.tasks || [];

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

      <div className="mini-tasks-box">
        <form className="goal-input-row" onSubmit={handleAddTask}>
          <input
            className="goal-input"
            type="text"
            placeholder={
              myTasks.length >= 5 ? 'Max 5 mini-tasks' : 'Add mini-task (e.g. 10 MCQs)...'
            }
            maxLength={60}
            disabled={myTasks.length >= 5}
            value={taskDraft}
            onChange={(e) => setTaskDraft(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary btn-compact"
            disabled={myTasks.length >= 5}
          >
            +
          </button>
        </form>

        {myTasks.length > 0 && (
          <div className="my-tasks-list">
            {myTasks.map((task) => (
              <div key={task.id} className="my-task-item">
                <button
                  type="button"
                  className={`task-check-btn ${task.done ? 'done' : ''}`}
                  onClick={() => onToggleTask(task.id)}
                  aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}
                >
                  {task.done ? '✓' : ''}
                </button>
                <span className={`task-text ${task.done ? 'done' : ''}`}>{task.text}</span>
                <button
                  type="button"
                  className="task-del-btn"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label="Remove task"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="users-list">
        {users.map((user) => {
          const isMe = user.socketId === currentSocketId;
          const initial = user.username.charAt(0).toUpperCase();
          const userTasks = user.tasks || [];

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
                {userTasks.length > 0 && (
                  <div className="user-mini-tasks">
                    {userTasks.map((t) => (
                      <div key={t.id} className={`user-mini-task ${t.done ? 'done' : ''}`}>
                        <span>{t.done ? '☑' : '☐'}</span>
                        <span>{t.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {!isMe ? (
                <button
                  type="button"
                  className={`cheer-btn ${cheeredId === user.socketId ? 'cheered' : ''}`}
                  onClick={() => handleCheer(user.socketId)}
                  title={`Cheer ${user.username} on`}
                  aria-label={`Cheer ${user.username} on`}
                >
                  {cheeredId === user.socketId ? '✨' : '👏'}
                </button>
              ) : (
                <span className="online-dot" title="Online" />
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
