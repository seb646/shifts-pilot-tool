import Link from 'next/link'
import { redirect } from 'next/navigation'
import React from 'react'

import { SurveyFrame } from '@/components/survey/SurveyFrame'
import { getCurrentUser, getPayloadClient, homeFor } from '@/lib/session'
import { journeySteps } from '@/lib/survey/steps'
import { publishedSurvey } from '@/lib/survey/versions'
import { SignupForm } from './SignupForm'

export const metadata = { title: 'Join the study · SHIFTS Tool' }

/** Step 1 of the survey: joining the study creates the account the answers are saved to. */
export default async function SignupPage() {
  const user = await getCurrentUser()
  if (user) redirect(homeFor(user))
  const tree = await publishedSurvey(await getPayloadClient())
  const steps = journeySteps(tree)

  return (
    <SurveyFrame
      steps={steps.map((label, i) => ({
        key: `step-${i}`,
        label,
        state: i === 0 ? 'current' : 'todo',
      }))}
    >
      <section className="survey-card" aria-labelledby="signup-heading">
        <p className="kicker">Step 1</p>
        <h1 id="signup-heading">Get started</h1>
        <p className="section-intro">
          Your progress saves as you go, so you can stop and finish later. We don’t ask for your
          name or email: just a username and password you’ll remember.
        </p>
        <SignupForm />
      </section>
      <p className="survey-footer">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </SurveyFrame>
  )
}
