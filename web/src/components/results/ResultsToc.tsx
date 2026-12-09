'use client'

import React, { useEffect, useState } from 'react'

export type TocItem = {
  /** The id of the section on the page. */
  id: string
  label: string
  /** Section number, shown in its own column ("1"–"6"). */
  number?: string
}

/** A section counts as the one being read once its top passes this share of the viewport. */
const READING_LINE = 0.3

/**
 * "On this page" for the results page. A sticky sidebar on wide screens and a compact bar on
 * narrow ones, which names the section being read and opens to the full list. The section
 * being read is marked with aria-current, so screen readers hear it too.
 */
export function ResultsToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const line = window.innerHeight * READING_LINE
      let current: string | null = null
      for (const item of items) {
        const el = document.getElementById(item.id)
        if (el && el.getBoundingClientRect().top <= line) current = item.id
      }
      // At the very bottom, the last section is the one being read even if it's short.
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      if (atEnd && items.length) current = items[items.length - 1]!.id
      setActive(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [items])

  // Escape closes the list on narrow screens.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const current = items.find((i) => i.id === active)

  return (
    <nav aria-label="On this page" className={`toc${open ? ' toc--open' : ''}`}>
      <p className="toc__title eyebrow">On this page</p>
      {/* Narrow screens: the bar shows where you are and opens the list. */}
      <button
        type="button"
        className="toc__toggle"
        aria-expanded={open}
        aria-controls="toc-list"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="toc__toggle-label">On this page</span>
        <span className="toc__toggle-current">{current ? current.label : 'Jump to a section'}</span>
        <svg
          className="toc__chevron"
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <ol id="toc-list" className="toc__list">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={item.id === active ? 'location' : undefined}
              onClick={() => setOpen(false)}
            >
              {item.number && <span className="toc__number">{item.number}</span>}
              <span className="toc__label" data-label={item.label}>
                {item.label}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
