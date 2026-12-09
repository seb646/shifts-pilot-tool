import React from 'react'

import { segmentFills } from '@/lib/results/percents'

/**
 * Five segments, one per band, filled up to the participant's band. Decorative: the band name
 * is always printed beside it, so the meter is hidden from screen readers and never the only
 * way the level is shown. "Not assessed" draws five empty segments.
 */
export function BandMeter({ level, size = 'small' }: { level: number; size?: 'small' }) {
  return (
    <span className={`band-meter band-meter--${size}${level === 0 ? ' band-meter--none' : ''}`} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= level ? 'band-meter__on' : 'band-meter__off'} />
      ))}
    </span>
  )
}

/**
 * The level profile row: five cells, one per band. Bands below the participant's are filled,
 * their own band fills as far as their score reaches into it (the score itself is never shown)
 * and is named underneath, bands above stay empty. Every cell has the same track and label line,
 * so the bars sit on one line. Decorative like BandMeter: the band name is the cell's text.
 */
export function ProfileCells({
  level,
  bandLabel,
  percent,
}: {
  level: number
  bandLabel: string | null
  percent?: number
}) {
  if (level === 0) {
    return (
      <td colSpan={5} className="profile__cell profile__cell--none">
        Not assessed
      </td>
    )
  }
  return (
    <>
      {segmentFills(level, percent).map((fill, i) => (
        <td key={i} className="profile__cell">
          <span className="profile__bar" aria-hidden="true">
            {fill > 0 && <span className="profile__fill" style={{ width: `${fill * 100}%` }} />}
          </span>
          {i + 1 === level ? (
            <span className="profile__label">{bandLabel}</span>
          ) : (
            <span className="profile__label" aria-hidden="true" />
          )}
        </td>
      ))}
    </>
  )
}
