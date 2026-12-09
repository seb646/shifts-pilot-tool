/**
 * The parts every SHIFTS PDF shares: palette and type, the first-page header band, the footer
 * with page numbers, the contents box and the closing "Your account and your rights" page.
 * Used by the results report (ResultsDocument) and the answers copy (AnswersDocument).
 */
import { Image, Link, StyleSheet, Text, View } from '@react-pdf/renderer'
import React from 'react'

import { FOOTER } from '@/lib/site/footer'

export type ReportImages = { shiftsLogo: Buffer; tideLogo: Buffer }

/** Same palette as the participant site (styles.css). */
export const C = {
  ink: '#1a1a2e',
  text: '#2a2a3e',
  body: '#3b3b4f',
  muted: '#4e4e63',
  onDarkMuted: '#c8c8d6',
  accent: '#bb016a',
  accentTint: '#fbeaf3',
  page: '#f6f6f9',
  line: '#e2e2ea',
  lineStrong: '#b9b9c8',
  chip: '#ececf2',
}

export const HEADING = 'Montserrat'
export const BODY = 'Nunito Sans'
export const MARGIN = 54

export const base = StyleSheet.create({
  // Line height is set per text style, never on the page: inherited from the page, it stops
  // the fixed footer (and its page numbers) from rendering.
  page: {
    fontFamily: BODY,
    fontSize: 9.5,
    color: C.ink,
    paddingTop: 48,
    paddingBottom: 64,
    paddingHorizontal: MARGIN,
  },
  // First-page header band, bled to the page edges.
  hero: {
    backgroundColor: C.ink,
    color: '#fff',
    marginTop: -48,
    marginHorizontal: -MARGIN,
    paddingHorizontal: MARGIN,
    paddingTop: 30,
    paddingBottom: 28,
    marginBottom: 22,
  },
  heroBrand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30,
  },
  shiftsLogo: { width: 104, height: 25 },
  tideLogo: { width: 108, height: 22.4 },
  heroMeta: { fontSize: 8.5, color: C.onDarkMuted, letterSpacing: 0.4, marginBottom: 6 },
  heroTitle: {
    fontFamily: HEADING,
    fontWeight: 800,
    fontSize: 26,
    lineHeight: 1.15,
    marginBottom: 10,
  },
  heroLead: { fontSize: 10.5, lineHeight: 1.55, color: '#fff', maxWidth: 440 },
  kicker: {
    fontFamily: HEADING,
    fontWeight: 700,
    fontSize: 7.5,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: C.accent,
    marginBottom: 4,
  },
  h2: { fontFamily: HEADING, fontWeight: 700, fontSize: 14, lineHeight: 1.3, marginBottom: 6 },
  h3: { fontFamily: HEADING, fontWeight: 700, fontSize: 12, lineHeight: 1.3, marginBottom: 4 },
  h4: { fontFamily: HEADING, fontWeight: 700, fontSize: 9, marginTop: 8, marginBottom: 2 },
  lead: { fontSize: 9.5, color: C.body, marginBottom: 10, lineHeight: 1.45 },
  p: { fontSize: 9.5, color: C.text, marginBottom: 5, lineHeight: 1.45 },
  small: { fontSize: 8, color: C.muted, lineHeight: 1.45 },
  section: { marginBottom: 20 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 6, padding: 14 },
  // Participation page
  records: { backgroundColor: C.ink, borderRadius: 6, padding: 16, marginBottom: 20 },
  recordsLabel: {
    fontFamily: HEADING,
    fontWeight: 700,
    fontSize: 7.5,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: C.onDarkMuted,
    marginBottom: 4,
  },
  recordsValue: {
    fontFamily: HEADING,
    fontWeight: 800,
    fontSize: 18,
    color: '#fff',
    marginBottom: 8,
  },
  recordsNote: { fontSize: 8.5, color: C.onDarkMuted, lineHeight: 1.45 },
  infoBlock: {
    flexDirection: 'row',
    borderTopWidth: 0.75,
    borderColor: C.line,
    paddingTop: 12,
    marginBottom: 12,
  },
  infoHead: { width: '30%', paddingRight: 16 },
  infoBody: { width: '70%' },
  infoTitle: { fontFamily: HEADING, fontWeight: 700, fontSize: 10.5, lineHeight: 1.3 },
  bullet: { flexDirection: 'row', marginBottom: 2 },
  bulletDot: { width: 10, fontSize: 9.5, color: C.accent, lineHeight: 1.45 },
  bulletText: { flex: 1, fontSize: 9.5, color: C.text, lineHeight: 1.45 },
  contactLine: { fontSize: 9.5, lineHeight: 1.45, marginBottom: 2 },
  link: { color: C.accent, textDecoration: 'none', fontWeight: 700 },
  factRow: { flexDirection: 'row', marginTop: 4 },
  pill: {
    fontFamily: HEADING,
    fontWeight: 700,
    fontSize: 6.5,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 7,
    marginRight: 3,
    marginTop: 1,
    backgroundColor: C.chip,
    color: C.ink,
  },
  pillAccent: { backgroundColor: C.accentTint, color: C.accent },
  pillInk: { backgroundColor: C.ink, color: '#fff' },
  contents: { backgroundColor: C.page, borderRadius: 6, padding: 12 },
  contentsList: { flexDirection: 'row' },
  contentsColumn: { width: '50%' },
  contentsItem: {
    fontSize: 8.5,
    color: C.ink,
    textDecoration: 'none',
    marginBottom: 3,
    lineHeight: 1.45,
  },
  factLabel: { width: 78, fontWeight: 700, fontSize: 8, color: C.muted },
  factValue: { flex: 1, fontSize: 8, color: C.text, lineHeight: 1.45 },
  arrow: { fontFamily: HEADING, fontWeight: 700 },
  footer: {
    position: 'absolute',
    left: MARGIN,
    right: MARGIN,
    bottom: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 0.75,
    borderColor: C.line,
    paddingTop: 7,
    fontSize: 7.5,
    color: C.muted,
  },
})

export const dateFormat = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'long',
  timeZone: 'America/Toronto',
})
export const formatDate = (iso: string | null | undefined) =>
  iso ? dateFormat.format(new Date(iso)) : null

/** On every page: what the document is and whose, and page numbers. */
export function ReportFooter({ label }: { label: string }) {
  return (
    <View style={base.footer} fixed>
      <Text>SHIFTS Tool · {label}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  )
}

/** The dark band at the top of page 1: logos, dates, title and an optional lead paragraph. */
export function ReportHero({
  images,
  title,
  submitted,
  generatedAt,
  children,
}: {
  images: ReportImages
  title: string
  submitted: string | null
  generatedAt: Date
  children?: React.ReactNode
}) {
  return (
    <View style={base.hero}>
      <View style={base.heroBrand}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt; logos are decorative */}
        <Image style={base.shiftsLogo} src={{ data: images.shiftsLogo, format: 'png' }} />
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt; logos are decorative */}
        <Image style={base.tideLogo} src={{ data: images.tideLogo, format: 'png' }} />
      </View>
      <Text style={base.heroMeta}>
        {[
          submitted && `SUBMITTED ${submitted.toUpperCase()}`,
          `DOWNLOADED ${dateFormat.format(generatedAt).toUpperCase()}`,
        ]
          .filter(Boolean)
          .join('   ·   ')}
      </Text>
      <Text style={base.heroTitle}>{title}</Text>
      {children && <Text style={base.heroLead}>{children}</Text>}
    </View>
  )
}

/** "In this report": links to each part, in two columns read top to bottom. */
export function ReportContents({ items }: { items: { id: string; label: string }[] }) {
  const half = Math.ceil(items.length / 2)
  return (
    <View style={base.contents} wrap={false}>
      <Text style={[base.kicker, { color: C.ink, marginBottom: 6 }]}>In this report</Text>
      <View style={base.contentsList}>
        {[items.slice(0, half), items.slice(half)].map((column, i) => (
          <View key={i} style={base.contentsColumn}>
            {column.map((item) => (
              <Link key={item.id} src={`#${item.id}`} style={base.contentsItem}>
                {item.label}
              </Link>
            ))}
          </View>
        ))}
      </View>
    </View>
  )
}

export function Bullets({ items }: { items: string[] }) {
  return (
    <View style={{ marginBottom: 5 }}>
      {items.map((item) => (
        <View key={item} style={base.bullet}>
          <Text style={base.bulletDot}>•</Text>
          <Text style={base.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
  )
}

/**
 * The last page: the account details to keep with the report, how to reach the research team
 * or withdraw, and the study's ethics approval and participant rights. Contact and ethics
 * details come from lib/site/footer, the same source as the site footer and consent form.
 */
export function Participation({
  username,
  participantId,
  appUrl,
}: {
  username?: string
  participantId?: string
  appUrl: string | null
}) {
  const { contact, rights, ethics, consentFormUrl } = FOOTER
  const site = appUrl?.replace(/\/+$/, '') ?? null
  const siteName = site ? site.replace(/^https?:\/\//, '') : null
  return (
    <View break id="participation">
      <Text style={base.kicker}>Your participation</Text>
      <Text style={[base.h2, { fontSize: 18, marginBottom: 12 }]}>
        Your account and your rights
      </Text>

      <View style={base.records} wrap={false}>
        {participantId ? (
          <>
            <Text style={base.recordsLabel}>Participant ID</Text>
            <Text style={base.recordsValue}>{participantId}</Text>
            <Text style={base.recordsNote}>
              Research team copy. Usernames are never included in the research team’s copies of a
              participant’s results or answers.
            </Text>
          </>
        ) : (
          <>
            <Text style={base.recordsLabel}>Your username</Text>
            <Text style={base.recordsValue}>{username}</Text>
            <Text style={base.recordsNote}>
              Keep this with your report. You need your username and password to sign in
              {siteName ? ` at ${siteName}` : ''} and see your results again. If you contact the
              research team about your data, include your username so they can find your account.
              Never send your password: the research team will never ask for it.
            </Text>
          </>
        )}
      </View>

      <View>
        <View style={base.infoBlock} wrap={false}>
          <View style={base.infoHead}>
            <Text style={base.infoTitle}>Contact the research team</Text>
          </View>
          <View style={base.infoBody}>
            <Text style={base.p}>{contact.intro}</Text>
            <Text style={base.contactLine}>
              <Link src={`mailto:${contact.email}`} style={base.link}>
                {contact.email}
              </Link>
            </Text>
          </View>
        </View>

        <View style={base.infoBlock} wrap={false}>
          <View style={base.infoHead}>
            <Text style={base.infoTitle}>Withdraw from the study</Text>
          </View>
          <View style={base.infoBody}>
            <Text style={base.p}>
              You can withdraw at any time, for any reason. You don’t need to explain why. To
              withdraw, sign in{siteName ? ` at ${siteName}` : ''} and choose “Withdraw from the
              study” on your results page{site ? '' : '.'}
              {site && (
                <>
                  {', or go straight to '}
                  <Link src={`${site}/withdraw`} style={base.link}>
                    {`${siteName}/withdraw`}
                  </Link>
                  .
                </>
              )}{' '}
              If you withdraw:
            </Text>
            <Bullets
              items={[
                'the research team removes your survey responses, results and account',
                'the survey and your results are no longer available on your account',
              ]}
            />
            <Text style={base.p}>
              If you can’t sign in, email {contact.email} with your username and ask to withdraw.
            </Text>
          </View>
        </View>

        {ethics.protocol && (
          <View style={base.infoBlock} wrap={false}>
            <View style={base.infoHead}>
              <Text style={base.infoTitle}>Ethics approval</Text>
            </View>
            <View style={base.infoBody}>
              <Text style={base.p}>
                This study has been reviewed and approved by the University of Toronto Research
                Ethics Board.
              </Text>
              <View style={base.factRow}>
                <Text style={base.factLabel}>Protocol</Text>
                <Text style={base.factValue}>{ethics.protocol}</Text>
              </View>
              {ethics.approved && (
                <View style={base.factRow}>
                  <Text style={base.factLabel}>Approved</Text>
                  <Text style={base.factValue}>{ethics.approved}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={base.infoBlock} wrap={false}>
          <View style={base.infoHead}>
            <Text style={base.infoTitle}>Your rights as a participant</Text>
          </View>
          <View style={base.infoBody}>
            <Bullets
              items={[
                'Taking part is your choice. You can stop at any time and withdraw without giving a reason.',
                'We don’t ask for your name or email. Your answers are linked to a participant ID rather than to you.',
              ]}
            />
            <Text style={base.p}>
              If you have questions about your rights as a research participant, contact the
              University of Toronto Human Research Ethics Program:
            </Text>
            <Text style={base.contactLine}>
              <Link src={`mailto:${rights.email}`} style={base.link}>
                {rights.email}
              </Link>
              {'  ·  '}
              <Link src={`tel:${rights.tel}`} style={base.link}>
                {rights.phone}
              </Link>
            </Text>
            {consentFormUrl && site && (
              <Text style={[base.contactLine, { marginTop: 6 }]}>
                Read the study consent form again:{' '}
                <Link src={`${site}${consentFormUrl}`} style={base.link}>
                  {`${siteName}${consentFormUrl}`}
                </Link>
              </Text>
            )}
          </View>
        </View>
      </View>
    </View>
  )
}
