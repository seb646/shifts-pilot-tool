import React from 'react'

/**
 * Five segments, one per band, filled up to the participant's band. Decorative: the band name
 * is always printed beside it, so the meter is hidden from screen readers and never the only
 * way the level is shown. "Not assessed" draws five outlined, empty segments.
 */
export function BandMeter({ level }: { level: number }) {
  const width = 40
  const gap = 4
  return (
    <svg
      className={`band-meter${level === 0 ? ' band-meter--none' : ''}`}
      viewBox={`0 0 ${5 * width + 4 * gap} 8`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <rect
          key={n}
          x={(n - 1) * (width + gap)}
          y={0}
          width={width}
          height={8}
          rx={1}
          className={n <= level ? 'band-meter__on' : 'band-meter__off'}
        />
      ))}
    </svg>
  )
}
