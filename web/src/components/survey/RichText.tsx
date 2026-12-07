import React from 'react'

/**
 * Renders admin-entered text safely: blank lines separate paragraphs, [text](https://…) makes
 * a link and *text* is emphasis. Nothing else is interpreted, and no HTML is ever injected.
 */
const INLINE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*([^*\n]+)\*/g

function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) out.push(text.slice(last, match.index))
    if (match[1]) {
      out.push(
        <a key={match.index} href={match[2]} target="_blank" rel="noreferrer">
          {match[1]}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>,
      )
    } else {
      out.push(<em key={match.index}>{match[3]}</em>)
    }
    last = match.index + match[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function RichText({ text, className }: { text?: string | null; className?: string }) {
  if (!text?.trim()) return null
  const paragraphs = text.trim().split(/\n\s*\n/)
  return (
    <div className={className}>
      {paragraphs.map((p, i) => (
        <p key={i}>{inline(p.replace(/\s*\n\s*/g, ' '))}</p>
      ))}
    </div>
  )
}

/** Inline version for short strings (no paragraphs). */
export const InlineText = ({ text }: { text: string }) => <>{inline(text)}</>
