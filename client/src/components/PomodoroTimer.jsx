import React, { useEffect, useRef, useState } from 'react';
import { AmbientAudioEngine } from '../utils/ambientAudio';

const MODE_CONFIG = {
  focus: { label: 'Focus', color: '#8B5A2B', glow: 'rgba(139, 90, 43, 0.28)' },
  shortBreak: { label: 'Short Break', color: '#6B7F5E', glow: 'rgba(107, 127, 94, 0.28)' },
  longBreak: { label: 'Long Break', color: '#B4694E', glow: 'rgba(180, 105, 78, 0.28)' },
  custom: { label: 'Custom', color: '#5C3D2E', glow: 'rgba(92, 61, 46, 0.28)' },
};

const SOUND_PRESETS = [
  { id: 'off', label: 'Off', levels: { rain: 0, thunder: 0, brown: 0, fire: 0 } },
  { id: 'rain', label: 'Rain', levels: { rain: 0.6, thunder: 0, brown: 0.12, fire: 0 } },
  { id: 'storm', label: 'Thunderstorm', levels: { rain: 0.72, thunder: 0.65, brown: 0.15, fire: 0 } },
  { id: 'fire', label: 'Cozy Fire', levels: { rain: 0.2, thunder: 0, brown: 0.1, fire: 0.65 } },
  { id: 'brown', label: 'Brown Noise', levels: { rain: 0, thunder: 0, brown: 0.65, fire: 0 } },
];

const MIXER_TRACKS = [
  { key: 'rain', label: 'Rain' },
  { key: 'thunder', label: 'Thunder' },
  { key: 'brown', label: 'Brown' },
  { key: 'fire', label: 'Fire' },
];

function formatTime(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function PomodoroTimer({
  timer,
  dailyStats,
  onAdjustDailyGoal,
  onStart,
  onPause,
  onReset,
  onSetMode,
  onSetCustom,
  onSkip,
  className = '',
}) {
  const [customMinutes, setCustomMinutes] = useState('45');
  const [levels, setLevels] = useState({ rain: 0, thunder: 0, brown: 0, fire: 0 });
  const [activePreset, setActivePreset] = useState('off');
  const [showMixer, setShowMixer] = useState(false);
  const engineRef = useRef(null);

  useEffect(() => {
    if (timer.mode === 'custom' && timer.durationSeconds > 0) {
      setCustomMinutes(String(Math.round(timer.durationSeconds / 60)));
    }
  }, [timer.mode, timer.durationSeconds]);

  useEffect(() => {
    engineRef.current = new AmbientAudioEngine();
    return () => {
      engineRef.current?.stop();
    };
  }, []);

  const applyLevels = (nextLevels, presetId = 'custom') => {
    setLevels(nextLevels);
    setActivePreset(presetId);
    engineRef.current?.setLevels(nextLevels);
  };

  const handleSelectPreset = (preset) => {
    applyLevels({ ...preset.levels }, preset.id);
  };

  const handleTrackChange = (key, value) => {
    const next = { ...levels, [key]: Number(value) };
    const anyOn = Object.values(next).some((v) => v > 0.01);
    applyLevels(next, anyOn ? 'custom' : 'off');
  };

  const config = MODE_CONFIG[timer.mode] || MODE_CONFIG.focus;
  const radius = 114;
  const circumference = 2 * Math.PI * radius;
  const progress =
    timer.durationSeconds > 0
      ? timer.remainingSeconds / timer.durationSeconds
      : 0;
  const strokeDashoffset = circumference * (1 - progress);

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const mins = Number(customMinutes);
    if (!Number.isFinite(mins) || mins < 1) return;
    onSetCustom(Math.min(180, Math.round(mins)));
  };

  const dailyPct = Math.min(
    100,
    Math.round(((dailyStats?.sessions || 0) / Math.max(1, dailyStats?.dailyGoal || 4)) * 100)
  );

  return (
    <section className={`panel timer-panel ${className}`}>
      <div className="mode-tabs" role="tablist" aria-label="Timer modes">
        {Object.entries(MODE_CONFIG).map(([key, item]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={timer.mode === key}
            className={`mode-tab ${timer.mode === key ? 'active' : ''}`}
            onClick={() => onSetMode(key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {timer.mode === 'custom' && (
        <form className="custom-timer-bar" onSubmit={handleCustomSubmit}>
          <label htmlFor="custom-minutes" className="custom-label">
            Minutes
          </label>
          <input
            id="custom-minutes"
            type="number"
            min="1"
            max="180"
            className="custom-minutes-input"
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary btn-compact">
            Set Timer
          </button>
        </form>
      )}

      <div className={`ring-wrapper ${timer.isRunning ? 'running' : ''}`}>
        <svg className="ring-svg" width="264" height="264" viewBox="0 0 264 264">
          <defs>
            <filter id="ring-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor={config.glow} />
            </filter>
          </defs>
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke="rgba(107, 79, 59, 0.14)"
            strokeWidth="10"
          />
          <circle
            cx="132"
            cy="132"
            r={radius}
            fill="none"
            stroke={config.color}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            filter="url(#ring-glow)"
            style={{ transition: 'stroke-dashoffset 0.35s linear, stroke 0.25s ease' }}
          />
        </svg>

        <div className="ring-center">
          <div className="timer-digits">{formatTime(timer.remainingSeconds)}</div>
          <div className="timer-label" style={{ color: config.color }}>
            {timer.isRunning ? `${config.label} • Running` : `${config.label} • Paused`}
          </div>
        </div>
      </div>

      <div className="timer-controls">
        {timer.isRunning ? (
          <button
            type="button"
            className="btn btn-timer-main"
            style={{ backgroundColor: config.color, boxShadow: `0 8px 22px ${config.glow}` }}
            onClick={onPause}
          >
            Pause
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-timer-main"
            style={{ backgroundColor: config.color, boxShadow: `0 8px 22px ${config.glow}` }}
            onClick={onStart}
          >
            Start
          </button>
        )}

        <button type="button" className="btn btn-secondary" onClick={onReset}>
          Reset
        </button>

        <button type="button" className="btn btn-secondary" onClick={onSkip}>
          Skip
        </button>
      </div>

      <div className="sound-bar" aria-label="Ambient study soundscape mixer">
        <div className="sound-pills">
          {SOUND_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`sound-pill ${activePreset === preset.id ? 'active' : ''}`}
              onClick={() => handleSelectPreset(preset)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className={`sound-pill ${showMixer ? 'active' : ''}`}
            onClick={() => setShowMixer((prev) => !prev)}
          >
            Mix
          </button>
        </div>

        {showMixer && (
          <div className="mixer-grid">
            {MIXER_TRACKS.map((track) => (
              <div key={track.key} className="mixer-row">
                <span className="mixer-label">{track.label}</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={levels[track.key]}
                  onChange={(e) => handleTrackChange(track.key, e.target.value)}
                  className="volume-slider"
                  aria-label={`${track.label} volume`}
                />
                <span className="mixer-pct">{Math.round(levels[track.key] * 100)}%</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="daily-tracker-card">
        <div className="daily-tracker-top">
          <span>
            Today: <strong>{dailyStats?.sessions || 0}/{dailyStats?.dailyGoal || 4}</strong> sessions
            {dailyStats?.minutes > 0 ? ` • ${dailyStats.minutes}m` : ''}
          </span>
          <div className="daily-goal-controls">
            {dailyStats?.streak > 0 && (
              <span className="streak-badge">🔥 {dailyStats.streak}d</span>
            )}
            <button
              type="button"
              className="goal-step-btn"
              onClick={() => onAdjustDailyGoal(-1)}
              title="Decrease daily goal"
            >
              −
            </button>
            <button
              type="button"
              className="goal-step-btn"
              onClick={() => onAdjustDailyGoal(1)}
              title="Increase daily goal"
            >
              +
            </button>
          </div>
        </div>
        <div className="daily-progress-track">
          <div className="daily-progress-fill" style={{ width: `${dailyPct}%` }} />
        </div>
      </div>

      <div className="timer-footer">
        <span className="session-pill">
          Room sessions: <strong>{timer.completedSessions}</strong>
        </span>
        <span className="updated-by">Synced • Last updated by {timer.updatedBy}</span>
      </div>
    </section>
  );
}
