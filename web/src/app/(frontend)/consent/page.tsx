import Link from 'next/link'
import React from 'react'

import { FOOTER } from '@/lib/site/footer'

export const metadata = { title: 'Study consent form · SHIFTS Tool' }

/**
 * The study consent form, linked from the sign-up checkbox and the footer. Open to everyone:
 * people read it before they join.
 *
 * PLACEHOLDER: the [bracketed] text stands in for the REB-approved consent form. Replace it,
 * and remove the draft notice, before launch. The contact details are real (lib/site/footer).
 */
export default function ConsentPage() {
  const { contact, rights, ethics } = FOOTER
  return (
    <div className="page-narrow consent">
      <p className="kicker">Research ethics</p>
      <h1>Study consent form</h1>
      <p className="lead">
        Please read this before you take part. It explains what the study is, what taking part
        involves and how your answers are used.
      </p>

      <div className="notice notice--warning" role="note">
        <h2>Draft</h2>
        <p>
          This page holds placeholder text until the approved consent form is added. Text in
          [square brackets] will be replaced.
        </p>
      </div>

      <section className="card" aria-labelledby="consent-study">
        <h2 id="consent-study">About the study</h2>
        <dl className="consent__facts">
          <dt>Study title</dt>
          <dd>
            Supporting Holistic Inclusive Frameworks in Tertiary STEMM &amp; Social Sciences (SHIFTS)
          </dd>
          <dt>Research team</dt>
          <dd>[Principal investigator, title and department; co-investigators]</dd>
          <dt>Ethics protocol</dt>
          <dd>{ethics.protocol ?? '[REB protocol number]'}</dd>
        </dl>
      </section>

      <section className="card" aria-labelledby="consent-purpose">
        <h2 id="consent-purpose">Why we’re doing this study</h2>
        <p>[The purpose of the study and the research questions, in plain language.]</p>
      </section>

      <section className="card" aria-labelledby="consent-involves">
        <h2 id="consent-involves">What taking part involves</h2>
        <p>
          [What participants do: a self-assessment survey about inclusive research practices, how
          long it takes, and that answers save as you go so you can stop and come back.]
        </p>
        <p>
          [What happens after you submit: your results and written feedback, including that the
          feedback is prepared with the help of an AI model using a library of published
          literature.]
        </p>
      </section>

      <section className="card" aria-labelledby="consent-risks">
        <h2 id="consent-risks">Risks and benefits</h2>
        <p>[Possible risks or discomforts, and how they are reduced.]</p>
        <p>[Possible benefits to you and to others.]</p>
      </section>

      <section className="card" aria-labelledby="consent-privacy">
        <h2 id="consent-privacy">Privacy and your data</h2>
        <p>
          We don’t ask for your name or email. You choose a username, and your answers are linked
          to a participant ID rather than to you.
        </p>
        <p>
          [Where data is stored, who can see it, how long it is kept, how results are reported, and
          any limits to confidentiality.]
        </p>
      </section>

      <section className="card" aria-labelledby="consent-withdraw">
        <h2 id="consent-withdraw">Taking part is your choice</h2>
        <p>
          You can stop at any time and withdraw from the study without giving a reason. If you withdraw, the research team removes your survey
          responses, results and account.
        </p>
        <p>[Any time limit on withdrawing, for example once results have been published.]</p>
        <p>[Compensation, if any.]</p>
      </section>

      <section className="card" aria-labelledby="consent-contact">
        <h2 id="consent-contact">Questions</h2>
        <p>
          {contact.intro} <a href={`mailto:${contact.email}`}>{contact.email}</a>
        </p>
        <p>
          If you have questions about your rights as a research participant, contact the University
          of Toronto Human Research Ethics Program at{' '}
          <a href={`mailto:${rights.email}`}>{rights.email}</a> or{' '}
          <a href={`tel:${rights.tel}`}>{rights.phone}</a>.
        </p>
      </section>

      <section className="card" aria-labelledby="consent-agree">
        <h2 id="consent-agree">Giving your consent</h2>
        <p>
          When you sign up, you’ll be asked to confirm that you’ve read this form and agree to take
          part. You can print or save this page for your records.
        </p>
        <div className="actions">
          <Link className="button button--accent" href="/signup">
            Begin the survey
          </Link>
        </div>
      </section>
    </div>
  )
}
