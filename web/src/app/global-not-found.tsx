// Unmatched URLs anywhere in the app. The app has two root layouts (the participant site and
// the Payload admin), so Next renders this page on its own, without either layout: it brings
// the participant site's fonts, styles, header and footer itself.
import '@fontsource-variable/montserrat'
import '@fontsource-variable/nunito-sans'
import './(frontend)/styles.css'

import type { Metadata } from 'next'
import React from 'react'

import { NotFoundMessage } from '@/components/NotFoundMessage'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'

export const metadata: Metadata = {
  title: 'Page not found · SHIFTS Tool',
  description: 'The page you were looking for doesn’t exist.',
}

export default function GlobalNotFound() {
  return (
    <html lang="en-CA">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <SiteHeader />
        <main id="main" className="page" tabIndex={-1}>
          <NotFoundMessage />
        </main>
        <SiteFooter participant={false} />
      </body>
    </html>
  )
}
