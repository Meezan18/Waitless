// The queue W: a W drawn as a queue barrier lane. People (dots) thin out along it,
// and the final lane turns teal and ends in a tick.
export function Mark({ size = 40, tone = 'light', simple = false }) {
  const dark = tone === 'dark';
  const lane = dark ? 'var(--mark-lane-dark)' : 'var(--mark-lane)';
  const dot = dark ? '#FFFFFF' : 'var(--mark-ink)';
  const accent = dark ? 'var(--teal-bright)' : 'var(--mark-accent)';

  return (
    <svg width={size} height={(size * 140) / 200} viewBox="0 0 200 140" aria-hidden="true" focusable="false">
      <path
        d="M20,22 L55,116 L100,46 L145,116 L178,26"
        fill="none"
        stroke={simple ? dot : lane}
        strokeWidth={simple ? 24 : 20}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M145,116 L178,26" fill="none" stroke={accent} strokeWidth={simple ? 24 : 20} strokeLinecap="round" />
      {!simple && (
        <>
          <circle cx="28" cy="44" r="7" fill={dot} />
          <circle cx="37" cy="68" r="7" fill={dot} />
          <circle cx="46" cy="92" r="7" fill={dot} />
          <circle cx="70" cy="93" r="6" fill={dot} opacity="0.55" />
          <circle cx="86" cy="68" r="5" fill={dot} opacity="0.3" />
          <circle cx="178" cy="26" r="20" fill={dark ? accent : 'var(--mark-ink)'} />
          <polyline
            points="169,26 176,34 188,18"
            fill="none"
            stroke={dark ? '#0F1B2D' : 'var(--surface)'}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

export function Logo({ size = 34, tone = 'light' }) {
  // Below ~40px the dots blur together, so small logos use the simplified mark.
  return (
    <span className={`logo logo--${tone}`}>
      <Mark size={size * 1.35} tone={tone} simple={size < 30} />
      <span className="logo__word" style={{ fontSize: size * 0.82 }}>
        waitless
      </span>
    </span>
  );
}
