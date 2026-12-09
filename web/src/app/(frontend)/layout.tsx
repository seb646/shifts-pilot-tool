import '@fontsource-variable/montserrat'
import '@fontsource-variable/nunito-sans'
import React from 'react'

import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { getCurrentUser } from '@/lib/session'
import './styles.css'

// Every page here depends on who is signed in and reads the database, so render on each
// request. Without this, `next build` tries to prerender some pages and fails when there's no
// database to reach (as in the Docker build).
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'SHIFTS Tool',
  description: 'A self-assessment of inclusive research practices, from the SHIFTS Project.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  return (
    <html lang="en-CA">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <SiteHeader username={user?.username} />
        <main id="main" className="page" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter participant={user?.role === 'participant'} />
      </body>
    </html>
  )
}
