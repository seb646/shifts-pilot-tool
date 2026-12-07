import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { RichText } from '@/components/survey/RichText'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { sectionHref, visibleSectionKeys } from '@/lib/survey/navigation'
import { loadParticipantSurvey } from '@/lib/survey/responses'
import { getPublishedVersionId, loadSurveyTree } from '@/lib/survey/versions'
import { startSurveyAction } from './actions'

export const metadata = { title: 'Survey · SHIFTS Tool' }

/**
 * The survey's front door:
 *  - not started: preamble, data notice and a Start button;
 *  - in progress: straight back to the section they were on (or the intro with ?about=1);
 *  - submitted: on to the results page.
 */
export default async function SurveyHome({
  searchParams,
}: {
  searchParams: Promise<{ about?: string; go?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const payload = await getPayloadClient()
  const { about } = await searchParams
  const { response, tree, answers } = await loadParticipantSurvey(payload, user)

  if (response?.status === 'submitted') redirect('/results')

  if (response && tree && !about) {
    const visible = visibleSectionKeys(tree, answers)
    const resume =
      response.lastSectionKey &&
      (visible.includes(response.lastSectionKey) || response.lastSectionKey === 'review')
        ? response.lastSectionKey
        : visible[0]
    redirect(sectionHref(resume))
  }

  const versionId = response ? null : await getPublishedVersionId(payload)
  const intro = tree ?? (versionId != null ? await loadSurveyTree(payload, versionId) : null)

  if (!intro) {
    return (
      <div className="page-narrow">
        <h1>About the SHIFTS Tool</h1>
        <p className="notice">The survey isn’t open yet. Check back soon.</p>
      </div>
    )
  }

  return (
    <div className="page-narrow intro">
      <div>
        <p className="kicker">Before you begin</p>
        <h1>About the SHIFTS Tool</h1>
      </div>
      <section className="card prose" aria-label="About the tool">
        <RichText text={intro.preamble} />
      </section>
      {intro.dataNotice && (
        <section className="card card--accent" aria-labelledby="data-notice">
          <h2 id="data-notice">Data and privacy</h2>
          <RichText text={intro.dataNotice} />
        </section>
      )}
      <h2 className="visually-hidden">How it works</h2>
      <ul className="tiles">
        <li>
          <strong>Up to {intro.sections.length} sections</strong>
          Some questions only appear if they apply to your research.
        </li>
        <li>
          <strong>Saves as you go</strong>
          Sign out any time and pick up where you left off. There’s no time limit.
        </li>
        <li>
          <strong>One submission</strong>
          You can review every answer first. After you submit, answers can’t be changed.
        </li>
      </ul>
      <div className="intro__actions">
        <Link href="/withdraw">Withdraw from the study</Link>
        {response ? (
          <Link
            className="button"
            href={sectionHref(response.lastSectionKey || intro.sections[0].key)}
          >
            Continue the survey
          </Link>
        ) : (
          <form action={startSurveyAction}>
            <button type="submit">Start the survey</button>
          </form>
        )}
      </div>
    </div>
  )
}
