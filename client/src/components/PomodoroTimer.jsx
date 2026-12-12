import React, { useEffect, useRef, useState } from 'react';

const MODE_CONFIG = {
  focus: { label: 'Focus', color: '#8B5A2B', glow: 'rgba(139, 90, 43, 0.28)' },
  shortBreak: { label: 'Short Break', color: '#6B7F5E', glow: 'rgba(107, 127, 94, 0.28)' },
  longBreak: { label: 'Long Break', color: '#B4694E', glow: 'rgba(180, 105, 78, 0.28)' },
  custom: { label: 'Custom', color: '#5C3D2E', glow: 'rgba(92, 61, 46, 0.28)' },
};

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
  const [rainOn, setRainOn] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    if (timer.mode === 'custom' && timer.durationSeconds > 0) {
      setCustomMinutes(String(Math.round(timer.durationSeconds / 60)));
    }
  }, [timer.mode, timer.durationSeconds]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        try {
          audioRef.current.source.stop();
          audioRef.current.ctx.close();
        } catch {
          // Ignore cleanup errors
        }
        audioRef.current = null;
      }
    };
  }, []);

  const toggleAmbientRain = () => {
    if (rainOn) {
      if (audioRef.current) {
        try {
          audioRef.current.source.stop();
          audioRef.current.ctx.close();
        } catch {
          // Ignore
        }
        audioRef.current = null;
      }
      setRainOn(false);
      return;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);

      // Soft brown noise for warm rain-like study ambience
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= 2.5;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;

      const gain = ctx.createGain();
      gain.gain.value = 0.22;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      audioRef.current = { ctx, source };
      setRainOn(true);
    } catch {
      // Browser blocked audio
    }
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

      <div className="ring-wrapper">
        <svg className="ring-svg" width="264" height="264" viewBox="0 0 264 264">
          <defs>
            <filter id="ring-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={config.glow} />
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

      <div className="timer-footer">
        <div className="timer-footer-pills">
          <span className="session-pill">
            Sessions: <strong>{timer.completedSessions}</strong>
          </span>
          <button
            type="button"
            className={`sound-pill ${rainOn ? 'active' : ''}`}
            onClick={toggleAmbientRain}
          >
            {rainOn ? 'Rain Sound: On' : 'Rain Sound: Off'}
          </button>
        </div>
        <span className="updated-by">Synced • Last updated by {timer.updatedBy}</span>
      </div>
    </section>
  );
}
