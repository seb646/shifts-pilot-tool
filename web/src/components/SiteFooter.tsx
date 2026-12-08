import Link from 'next/link'
import React from 'react'

import shiftsLogo from '@/assets/brand/shifts-logo-white.png'
import tideLogo from '@/assets/brand/toronto-tide.svg'
import { FOOTER } from '@/lib/site/footer'

function SocialIcon({ network }: { network: string }) {
  const common = {
    'aria-hidden': true,
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  if (network === 'linkedin')
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <path d="M8 10.5V16" />
        <path d="M8 7.5v.01" />
        <path d="M12 16v-5.5" />
        <path d="M12 13a2.5 2.5 0 0 1 5 0v3" />
      </svg>
    )
  return (
    <svg {...common}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5v.01" />
    </svg>
  )
}

/** Site footer for every participant page: identity, links, research ethics, land acknowledgement. */
export function SiteFooter({ participant }: { participant: boolean }) {
  const { ethics, contact, rights } = FOOTER
  const showApproval = Boolean(ethics.protocol)
  return (
    <footer className="site-footer">
      <div className="site-footer__top">
        <div className="site-footer__identity">
          <a className="brand site-footer__brand" href="https://www.toronto-tide.ca" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand marks */}
            <img className="brand__shifts" src={shiftsLogo.src} alt="SHIFTS" width={150} height={36} />
            <span className="brand__rule" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="brand__tide"
              src={tideLogo.src}
              alt="Toronto TIDE: Toronto Initiative for Diversity and Excellence"
              width={194}
              height={40}
            />
          </a>
          <p className="site-footer__name">
            Supporting Holistic Inclusive Frameworks in Tertiary STEMM &amp; Social Sciences (SHIFTS)
          </p>
          <p className="site-footer__about">
            SHIFTS is a research project of the Toronto Initiative for Diversity and Excellence (TIDE)
            at the University of Toronto. It helps researchers reflect on how inclusive their research
            practices are.
          </p>
          {FOOTER.showSocial && (
            <ul className="site-footer__social" aria-label="Follow TIDE">
              {FOOTER.social.map((s) => (
                <li key={s.network}>
                  <a href={s.href} rel="noreferrer">
                    <span className="site-footer__social-icon">
                      <SocialIcon network={s.network} />
                    </span>
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-labelledby="footer-study" className="site-footer__links">
          <h2 id="footer-study">This study</h2>
          <ul>
            {participant ? (
              <li>
                <Link href="/survey?about=1" prefetch={false}>
                  About this study
                </Link>
              </li>
            ) : (
              <>
                <li>
                  <Link href="/signup" prefetch={false}>
                    Begin the survey
                  </Link>
                </li>
                <li>
                  <Link href="/login" prefetch={false}>
                    Sign in
                  </Link>
                </li>
              </>
            )}
            <li>
              <a href="#footer-ethics">Research ethics</a>
            </li>
            {FOOTER.consentFormUrl && (
              <li>
                <Link href={FOOTER.consentFormUrl} prefetch={false}>
                  Consent form
                </Link>
              </li>
            )}
            <li>
              <a href={`mailto:${contact.email}`}>Contact the research team</a>
            </li>
            {participant && (
              <li>
                <Link href="/withdraw" prefetch={false}>
                  Withdraw from the study
                </Link>
              </li>
            )}
          </ul>
        </nav>

        <nav aria-labelledby="footer-tide" className="site-footer__links">
          <h2 id="footer-tide">Toronto TIDE</h2>
          <ul>
            <li>
              <a href="https://www.toronto-tide.ca" rel="noreferrer">
                About TIDE
              </a>
            </li>
            <li>
              <a href="https://www.toronto-tide.ca/join/" rel="noreferrer">
                Join TIDE
              </a>
            </li>
            <li>
              <a href="https://www.utoronto.ca" rel="noreferrer">
                University of Toronto
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <section aria-labelledby="footer-ethics" className="site-footer__band">
        <div className="site-footer__band-inner">
          <h2 id="footer-ethics">Research ethics</h2>
          <div className="site-footer__ethics">
            {showApproval && (
              <div>
                <h3>Ethics approval</h3>
                <p>This study has been reviewed and approved by the University of Toronto Research Ethics Board.</p>
                <dl>
                  <dt>Protocol</dt>
                  <dd>{ethics.protocol}</dd>
                  {ethics.approved && (
                    <>
                      <dt>Approved</dt>
                      <dd>{ethics.approved}</dd>
                    </>
                  )}
                </dl>
              </div>
            )}
            <div>
              <h3>Questions about the study</h3>
              <p>{contact.intro}</p>
              <p>
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
            </div>
            <div>
              <h3>Your rights as a participant</h3>
              <p>
                If you have questions about your rights as a research participant, contact the
                University of Toronto Human Research Ethics Program:
              </p>
              <p>
                <a href={`mailto:${rights.email}`}>{rights.email}</a>
                <br />
                <a href={`tel:${rights.tel}`}>{rights.phone}</a>
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="footer-land" className="site-footer__band">
        <div className="site-footer__band-inner">
          <h2 id="footer-land">Land acknowledgement</h2>
          <p className="site-footer__land">
            We wish to acknowledge the land on which the University of Toronto operates. For thousands
            of years it has been the traditional land of the Huron-Wendat, the Seneca, and the
            Mississaugas of the Credit. Today, this meeting place is still the home to many Indigenous
            people from across Turtle Island, and we are grateful to have the opportunity to work on
            this land.
          </p>
        </div>
      </section>

      <div className="site-footer__bottom">
        <p>© {new Date().getFullYear()} University of Toronto</p>
        <a href="#top">
          Back to top
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5" />
            <path d="M6 11l6-6 6 6" />
          </svg>
        </a>
      </div>
    </footer>
  )
}
