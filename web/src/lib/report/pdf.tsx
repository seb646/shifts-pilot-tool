/**
 * Builds the results PDF in memory for one request. Nothing is written to disk or storage:
 * the route handlers stream the bytes straight back as a download.
 *
 * Fonts and logos are read from src/assets at run time, so next.config.ts lists them in
 * outputFileTracingIncludes for the standalone (Docker) build.
 */
import { Font, renderToBuffer } from '@react-pdf/renderer'
import { readFileSync } from 'fs'
import path from 'path'
import React from 'react'

import type { FeedbackState } from '@/lib/feedback/view'
import type { ResultsView } from '@/lib/results/view'
import type { AnswerMap, SurveyTree } from '@/lib/survey/types'

import { AnswersDocument } from './AnswersDocument'
import { ResultsDocument } from './ResultsDocument'
import type { ReportImages } from './shared'

const ASSETS = path.join(process.cwd(), 'src/assets')
const font = (file: string) => path.join(ASSETS, 'fonts/pdf', file)

let ready: ReportImages | null = null

/** Registers fonts once per server process and loads the logos. */
function setup(): ReportImages {
  if (ready) return ready
  Font.register({
    family: 'Montserrat',
    fonts: [
      { src: font('Montserrat_700Bold.ttf'), fontWeight: 700 },
      { src: font('Montserrat_800ExtraBold.ttf'), fontWeight: 800 },
    ],
  })
  Font.register({
    family: 'Nunito Sans',
    fonts: [
      { src: font('NunitoSans_400Regular.ttf'), fontWeight: 400 },
      { src: font('NunitoSans_400Regular_Italic.ttf'), fontWeight: 400, fontStyle: 'italic' },
      { src: font('NunitoSans_600SemiBold.ttf'), fontWeight: 600 },
      { src: font('NunitoSans_700Bold.ttf'), fontWeight: 700 },
    ],
  })
  // No automatic hyphenation (it splits words oddly in short columns). Long links in the
  // references may still break after / . - _ ? & = so they wrap instead of overflowing.
  Font.registerHyphenationCallback((word) =>
    word.length > 24 && /^https?:/.test(word) ? word.split(/(?<=[/._?&=-])/) : [word],
  )
  ready = {
    shiftsLogo: readFileSync(path.join(ASSETS, 'brand/shifts-logo-white.png')),
    tideLogo: readFileSync(path.join(ASSETS, 'brand/toronto-tide-white.png')),
  }
  return ready
}

export async function renderResultsPdf(input: {
  view: ResultsView
  feedback: FeedbackState
  percents?: Record<string, number>
  participantId?: string
  username?: string
}): Promise<Buffer> {
  const images = setup()
  return renderToBuffer(
    <ResultsDocument {...input} appUrl={process.env.APP_URL || null} images={images} />,
  )
}

export async function renderAnswersPdf(input: {
  tree: SurveyTree
  answers: AnswerMap
  submittedAt: string | null
  participantId?: string
  username?: string
}): Promise<Buffer> {
  const images = setup()
  return renderToBuffer(
    <AnswersDocument {...input} appUrl={process.env.APP_URL || null} images={images} />,
  )
}

/** "SHIFTS-results-2026-12-09.pdf", with the participant ID in the research team's copies. */
export function reportFilename(
  participantId?: string,
  kind: 'results' | 'answers' = 'results',
  date = new Date(),
) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(date)
  const who = participantId ? `-${participantId.replace(/[^A-Za-z0-9-]/g, '')}` : ''
  return `SHIFTS-${kind}${who}-${day}.pdf`
}

/** The response headers for a download that browsers and proxies must not keep. */
export function pdfResponse(bytes: Buffer, filename: string) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
