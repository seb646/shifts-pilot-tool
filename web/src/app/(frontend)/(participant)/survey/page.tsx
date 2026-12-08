import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { RichText } from '@/components/survey/RichText'
import { getCurrentUser, getPayloadClient } from '@/lib/session'
import { REVIEW, sectionHref, visibleSectionKeys } from '@/lib/survey/navigation'
import { JOIN_STEP, REVIEW_STEP, sectionLabel } from '@/lib/survey/steps'
import type { SurveyTree } from '@/lib/survey/types'
import type { User } from '@/payload-types'
import { loadParticipantSurvey } from '@/lib/survey/responses'
import { getPublishedVersionId, loadSurveyTree } from '@/lib/survey/versions'
import { startSurveyAction } from './actions'

export const metadata = { title: 'Survey · SHIFTS Tool' }

/**
 * The survey's front door:
 *  - not started: preamble, data notice and a Start button;
 *  - in progress: straight back to the section they were on (or the intro with ?about=1;
 *    after signing in, ?welcome=1 shows where they left off first);
 *  - submitted: on to the results page.
 */
export default async function SurveyHome({
  searchParams,
}: {
  searchParams: Promise<{ about?: string; go?: string; welcome?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const payload = await getPayloadClient()
  const { about, welcome } = await searchParams
  const { response, tree, answers } = await loadParticipantSurvey(payload, user)

  if (response?.status === 'submitted') redirect('/results')

  if (response && tree && !about) {
    const visible = visibleSectionKeys(tree, answers)
    const resume =
      response.lastSectionKey &&
      (visible.includes(response.lastSectionKey) || response.lastSectionKey === 'review')
        ? response.lastSectionKey
        : visible[0]
    if (welcome) return <ResumeCard user={user} tree={tree} visible={visible} resume={resume} />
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

/** After sign-in: where the participant left off, with a button straight back in. */
function ResumeCard({
  user,
  tree,
  visible,
  resume,
}: {
  user: User
  tree: SurveyTree
  visible: string[]
  resume: string
}) {
  const titles = Object.fromEntries(tree.sections.map((s) => [s.key, sectionLabel(s)]))
  const steps = [
    { key: 'join', label: JOIN_STEP },
    ...visible.map((key) => ({ key, label: titles[key] })),
    { key: REVIEW, label: REVIEW_STEP },
  ]
  const current = steps.findIndex((s) => s.key === resume)
  // Counted the same way as the survey's progress strip: every step, review included.
  const total = steps.length
  const position = current + 1
  return (
    <div className="page-narrow intro">
      <div>
        <p className="kicker">Welcome back, {user.username}</p>
        <h1>You’re partway through the survey</h1>
        <p className="lead">
          Your answers so far are saved. Next up is <strong>{steps[current].label}</strong>.
        </p>
      </div>
      <section className="card resume" aria-labelledby="resume-progress">
        <h2 id="resume-progress" className="resume__count">
          Step {position} of {total}
        </h2>
        <div className="progress-bar" aria-hidden="true">
          <span style={{ width: `${Math.round((position / total) * 100)}%` }} />
        </div>
        <ol className="resume__steps">
          {steps.map((step, i) => (
            <li
              key={step.key}
              className={i === current ? 'is-current' : i < current ? 'is-done' : undefined}
              aria-current={i === current ? 'step' : undefined}
            >
              {step.label}
              {i < current && <span className="visually-hidden"> (done)</span>}
            </li>
          ))}
        </ol>
        <div className="intro__actions">
          <Link className="button button--accent button--large" href={sectionHref(resume)}>
            Resume survey
          </Link>
          {current > 1 && (
            <Link className="button button--secondary" href={sectionHref(visible[0])}>
              Review earlier answers
            </Link>
          )}
        </div>
      </section>
      <p className="hint">
        <Link href="/survey?about=1">About this survey</Link> ·{' '}
        <Link href="/withdraw">Withdraw from the study</Link>
      </p>
    </div>
  )
}
