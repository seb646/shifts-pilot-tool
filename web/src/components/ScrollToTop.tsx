'use client'

import { useEffect } from 'react'

/**
 * Starts the participant area at the top when someone arrives from signing up or in. The
 * form's redirect kept the sign-up page's scroll position, so the survey opened at the footer.
 * It runs once, when the participant layout mounts: moving between sections already starts at
 * the top, and Back keeps the browser's own scroll restoring. Pages opened with a #fragment
 * keep it.
 */
export function ScrollToTop() {
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [])
  return null
}
