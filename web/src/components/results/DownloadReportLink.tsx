import React from 'react'

/**
 * Downloads the results as a PDF, built on the server for each click and not stored. A plain
 * link (no JavaScript); the route sends it as an attachment, so the page stays put.
 */
export function DownloadReportLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <a href={href} className={className} download>
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3v12" />
        <path d="M7 10l5 5 5-5" />
        <path d="M5 21h14" />
      </svg>
      {children}
    </a>
  )
}
