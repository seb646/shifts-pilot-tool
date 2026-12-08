import React from 'react'

import { NotFoundMessage } from '@/components/NotFoundMessage'

export const metadata = { title: 'Page not found · SHIFTS Tool' }

/** Shown inside the site layout when a page calls notFound(). */
export default function NotFound() {
  return <NotFoundMessage />
}
