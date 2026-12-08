'use client'

import { useNav } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

const CLOSED_KEY = 'shifts-nav-closed'

/**
 * Two small sidebar behaviours Payload doesn't offer:
 *
 * - Payload starts the sidebar closed on screens up to 1440px wide, which is most laptops.
 *   The mockups always show it, so it opens on load above 1024px (where it sits beside the
 *   page rather than over it). If someone closes it, it stays closed for that browser tab.
 * - The counts next to "Withdrawals" (open requests) and "Documents" (failed to process). The
 *   links are Payload's, so each count is set as an attribute and drawn by CSS (see
 *   .nav__link[data-count] in custom.scss).
 */
export function NavEnhancer({
  openWithdrawals,
  failedDocuments,
}: {
  openWithdrawals: number
  failedDocuments: number
}) {
  const { hydrated, navOpen, setNavOpen } = useNav()
  const pathname = usePathname()
  // Set once someone uses the sidebar's open/close button; from then on it's their call.
  const toggledByUser = useRef(false)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.nav-toggler')) {
        toggledByUser.current = true
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (toggledByUser.current) {
        sessionStorage.setItem(CLOSED_KEY, navOpen ? '0' : '1')
        return
      }
      // Payload may close the sidebar more than once while the page settles, so this
      // re-opens it each time until the person uses the button themselves.
      if (!navOpen && window.innerWidth > 1024 && sessionStorage.getItem(CLOSED_KEY) !== '1') {
        // Open without Payload's slide, so the page doesn't visibly shift after it loads.
        const root = document.documentElement
        root.classList.add('shifts-nav-instant')
        setNavOpen(true)
        window.setTimeout(() => root.classList.remove('shifts-nav-instant'), 400)
      }
    } catch {
      // sessionStorage can throw in private modes; the sidebar then keeps Payload's default.
    }
  }, [hydrated, navOpen, setNavOpen])

  useEffect(() => {
    const badges: [string, number, string, string][] = [
      ['nav-withdrawal-requests', openWithdrawals, 'Withdrawals', 'open'],
      ['nav-documents', failedDocuments, 'Documents', 'failed'],
    ]
    for (const [id, n, label, what] of badges) {
      const link = document.getElementById(id)
      if (!link) continue
      if (n > 0) {
        link.setAttribute('data-count', String(n))
        link.setAttribute('aria-label', `${label}, ${n} ${what}`)
      } else {
        link.removeAttribute('data-count')
        link.removeAttribute('aria-label')
      }
    }
  }, [openWithdrawals, failedDocuments, pathname])

  return null
}
