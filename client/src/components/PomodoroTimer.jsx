import React, { useEffect, useRef, useState } from 'react';
import { AmbientAudioEngine } from '../utils/ambientAudio';

const MODE_CONFIG = {
  focus: { label: 'Focus', color: '#8B5A2B', glow: 'rgba(139, 90, 43, 0.28)' },
  shortBreak: { label: 'Short Break', color: '#6B7F5E', glow: 'rgba(107, 127, 94, 0.28)' },
  longBreak: { label: 'Long Break', color: '#B4694E', glow: 'rgba(180, 105, 78, 0.28)' },
  custom: { label: 'Custom', color: '#5C3D2E', glow: 'rgba(92, 61, 46, 0.28)' },
};

const SOUND_OPTIONS = [
  { id: 'off', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'thunder', label: 'Thunder' },
  { id: 'brown', label: 'Brown Noise' },
];

function formatTime(totalSeconds) {
  const safe = Math.max(0, totalSeconds);
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function PomodoroTimer({
  timer,
  onStart,
  onPause,
  onReset,
  onSetMode,
  onSetCustom,
  onSkip,
  className = '',
}) {
  const [customMinutes, setCustomMinutes] = useState('45');
  const [soundMode, setSoundMode] = useState('off');
  const [volume, setVolume] = useState(0.55);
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

  const handleSelectSound = (nextMode) => {
    setSoundMode(nextMode);
    engineRef.current?.start(nextMode, volume);
  };

  const handleVolumeChange = (e) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    engineRef.current?.setVolume(nextVol);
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

      <div className="sound-bar" aria-label="Ambient study sounds">
        <div className="sound-pills">
          {SOUND_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`sound-pill ${soundMode === opt.id ? 'active' : ''}`}
              onClick={() => handleSelectSound(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {soundMode !== 'off' && (
          <div className="volume-row">
            <span className="volume-label">Vol</span>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={volume}
              onChange={handleVolumeChange}
              className="volume-slider"
              aria-label="Ambient sound volume"
            />
          </div>
        )}
      </div>

      <div className="timer-footer">
        <span className="session-pill">
          Sessions completed: <strong>{timer.completedSessions}</strong>
        </span>
        <span className="updated-by">Synced • Last updated by {timer.updatedBy}</span>
      </div>
    </section>
  );
}
