'use client'

import { useNav } from '@payloadcms/ui'
import { useEffect } from 'react'

/** Above this width the sidebar sits beside the page and always stays open. */
const DESKTOP_MIN = 1025

/**
 * Keeps the sidebar open on desktop (1025px and up), as in the mockups. Payload starts it
 * closed up to 1440px, so it's opened on load and whenever the window grows past 1024px; the
 * collapse buttons are hidden there (custom.scss). Narrower, it's Payload's collapsible menu.
 */
export function NavEnhancer() {
  const { hydrated, navOpen, setNavOpen } = useNav()

  useEffect(() => {
    if (!hydrated) return
    const keepOpen = () => {
      if (navOpen || window.innerWidth < DESKTOP_MIN) return
      // Open without Payload's slide, so the page doesn't visibly shift after it loads.
      const root = document.documentElement
      root.classList.add('shifts-nav-instant')
      setNavOpen(true)
      window.setTimeout(() => root.classList.remove('shifts-nav-instant'), 400)
    }
    keepOpen()
    window.addEventListener('resize', keepOpen)
    return () => window.removeEventListener('resize', keepOpen)
  }, [hydrated, navOpen, setNavOpen])

  return null
}
