import React from 'react';

export default function FocusTree({ mode, durationSeconds, remainingSeconds, isRunning, treeStatus }) {
  const isFocusMode = mode === 'focus' || mode === 'custom';
  const elapsed = Math.max(0, durationSeconds - remainingSeconds);
  const progress = durationSeconds > 0 ? Math.min(1, elapsed / durationSeconds) : 0;

  let stage = 'seed';
  if (treeStatus === 'dead') {
    stage = 'dead';
  } else if (treeStatus === 'bloomed') {
    stage = 'bloomed';
  } else if (!isFocusMode) {
    stage = 'rest';
  } else if (progress >= 0.65) {
    stage = 'young';
  } else if (progress >= 0.3) {
    stage = 'sapling';
  } else if (progress > 0 || isRunning) {
    stage = 'sprout';
  }

  return (
    <div className={`focus-tree-wrap stage-${stage}`} aria-hidden="true">
      <svg
        className="focus-tree-svg"
        width="64"
        height="56"
        viewBox="0 0 64 56"
        fill="none"
      >
        {/* Warm soil mound */}
        <ellipse cx="32" cy="51" rx="18" ry="3.5" fill="rgba(107, 79, 59, 0.25)" />

        {stage === 'seed' && (
          <g className="tree-anim-pop">
            <ellipse cx="32" cy="48" rx="4.5" ry="3" fill="#8B5A2B" />
            <path
              d="M32 45 C32 41, 35 39, 37 40"
              stroke="#6B7F5E"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}

        {stage === 'sprout' && (
          <g className="tree-anim-pop">
            <path
              d="M32 50 Q32 40 32 34"
              stroke="#6B7F5E"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M32 37 C26 36, 23 31, 26 28 C29 28, 32 33, 32 37 Z"
              fill="#7A9468"
            />
            <path
              d="M32 35 C38 34, 41 29, 38 26 C35 26, 32 31, 32 35 Z"
              fill="#8AA577"
            />
          </g>
        )}

        {stage === 'sapling' && (
          <g className="tree-anim-pop">
            <path
              d="M32 50 L32 27"
              stroke="#7A4F2B"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M32 38 L25 32"
              stroke="#7A4F2B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M32 34 L39 28"
              stroke="#7A4F2B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="32" cy="23" r="9.5" fill="#6B7F5E" />
            <circle cx="24" cy="29" r="6.5" fill="#7A9468" />
            <circle cx="40" cy="27" r="6.5" fill="#7A9468" />
          </g>
        )}

        {(stage === 'young' || stage === 'rest') && (
          <g className="tree-anim-pop">
            <path
              d="M32 50 L32 24"
              stroke="#6B4223"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M32 38 L23 30"
              stroke="#6B4223"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M32 35 L41 28"
              stroke="#6B4223"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <circle cx="32" cy="18" r="12" fill="#6B7F5E" />
            <circle cx="21" cy="26" r="8.5" fill="#7A9468" />
            <circle cx="43" cy="25" r="8.5" fill="#5D7250" />
            <circle cx="32" cy="24" r="9" fill="#829B72" />
          </g>
        )}

        {stage === 'bloomed' && (
          <g className="tree-anim-bloom">
            <path
              d="M32 50 L32 23"
              stroke="#5C3D2E"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="M32 38 L22 29"
              stroke="#5C3D2E"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M32 34 L42 26"
              stroke="#5C3D2E"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <circle cx="32" cy="17" r="13.5" fill="#5E7A4E" />
            <circle cx="20" cy="25" r="9.5" fill="#6B8A59" />
            <circle cx="44" cy="24" r="9.5" fill="#526C44" />
            <circle cx="32" cy="23" r="10.5" fill="#7A9A67" />
            {/* Warm blossoms */}
            <circle cx="26" cy="15" r="2.3" fill="#F2C17D" />
            <circle cx="38" cy="14" r="2.1" fill="#E8998D" />
            <circle cx="21" cy="24" r="2" fill="#F2C17D" />
            <circle cx="43" cy="22" r="2.2" fill="#E8998D" />
            <circle cx="33" cy="22" r="2.2" fill="#F6D5A1" />
          </g>
        )}

        {stage === 'dead' && (
          <g className="tree-anim-wither">
            <path
              d="M32 50 Q31 38 33 25"
              stroke="#7A6558"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M32 36 Q25 35 21 40"
              stroke="#7A6558"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M32 31 Q39 30 43 35"
              stroke="#7A6558"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M33 26 Q28 21 26 24"
              stroke="#7A6558"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {/* Fallen dry leaves */}
            <ellipse cx="21" cy="50" rx="2.4" ry="1.2" transform="rotate(-15 21 50)" fill="#9E6B52" />
            <ellipse cx="42" cy="50.5" rx="2.2" ry="1.1" transform="rotate(18 42 50.5)" fill="#8B5A2B" />
          </g>
        )}
      </svg>
    </div>
  );
}
