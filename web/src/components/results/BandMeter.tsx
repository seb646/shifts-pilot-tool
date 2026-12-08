import React from 'react'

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
 * their own band is highlighted and named, bands above stay empty. Decorative like BandMeter:
 * the band name is the cell's text.
 */
export function ProfileCells({ level, bandLabel }: { level: number; bandLabel: string | null }) {
  if (level === 0) {
    return (
      <td colSpan={5} className="profile__cell profile__cell--none">
        Not assessed
      </td>
    )
  }
  return (
    <>
      {[1, 2, 3, 4, 5].map((n) => (
        <td key={n} className="profile__cell">
          {n < level && <span className="profile__bar profile__bar--before" aria-hidden="true" />}
          {n === level && (
            <span className="profile__current">
              <span className="profile__bar profile__bar--current" aria-hidden="true" />
              <span className="profile__label">{bandLabel}</span>
            </span>
          )}
          {n > level && <span className="profile__bar profile__bar--after" aria-hidden="true" />}
        </td>
      ))}
    </>
  )
}
