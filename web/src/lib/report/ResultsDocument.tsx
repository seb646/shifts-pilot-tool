/**
 * The results report as a PDF (react-pdf). Server only: rendered per request by
 * renderResultsPdf() and streamed to the browser, never stored. Mirrors the /results page:
 * same view data, same wording, laid out for paper in TIDE's branding.
 *
 * react-pdf has its own layout engine (flexbox, a subset of CSS), so this is a separate
 * component tree from ResultsReport rather than a print stylesheet of it.
 */
import { Document, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import React from 'react'

import { apaReference } from '@/lib/feedback/apa'
import type { FeedbackView, Part, ReferenceEntry, RenderedText } from '@/lib/feedback/render'
import type { FeedbackState } from '@/lib/feedback/view'
import { INSTITUTION_NAMES, type AreaView, type ResultsView } from '@/lib/results/view'
import { segmentFills } from '@/lib/results/percents'
import { BANDS, SECTION_NAMES } from '@/lib/scoring'

import {
  base,
  C,
  formatDate,
  HEADING,
  Participation,
  ReportContents,
  ReportFooter,
  ReportHero,
  type ReportImages,
} from './shared'

const s = {
  ...base,
  ...StyleSheet.create({
    // Level profile
    profileHead: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      borderBottomWidth: 1,
      borderColor: C.lineStrong,
      paddingBottom: 5,
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 0.75,
      borderColor: C.line,
      paddingVertical: 7,
      // Room for the band label, which hangs below the bar without moving it.
      minHeight: 38,
    },
    profileAreaCol: { width: '33%', paddingRight: 8 },
    profileBandCol: { width: '13.4%', paddingHorizontal: 1.5 },
    profileHeadText: { fontFamily: HEADING, fontWeight: 700, fontSize: 7, color: C.muted },
    profileBandNumber: { color: C.accent },
    profileArea: { fontFamily: HEADING, fontWeight: 700, fontSize: 8.5, lineHeight: 1.3 },
    bar: { height: 7, backgroundColor: C.chip, borderRadius: 1.5 },
    barFill: { height: 7, backgroundColor: C.accent, borderRadius: 1.5 },
    // Positioned out of the flow, so every bar in a row sits on the same centre line.
    barLabel: {
      position: 'absolute',
      top: 10,
      left: 1.5,
      fontFamily: HEADING,
      fontWeight: 700,
      fontSize: 7,
      color: C.accent,
    },
    notAssessed: { fontSize: 8, color: C.muted, fontStyle: 'italic' },
    tags: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 3 },
    meter: { flexDirection: 'row', marginRight: 6 },
    meterSeg: { width: 13, height: 6, borderRadius: 1.5, marginRight: 2 },
    // Notes
    note: { backgroundColor: C.page, borderRadius: 6, padding: 12, marginBottom: 20 },
    noteHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    noteTitle: { fontFamily: HEADING, fontWeight: 700, fontSize: 9.5, marginRight: 8 },
    facts: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 4,
      borderTopWidth: 0.75,
      borderColor: C.line,
      paddingTop: 6,
    },
    fact: { width: '50%', flexDirection: 'row', marginBottom: 2 },
    // Goals
    goalsHead: {
      flexDirection: 'row',
      backgroundColor: C.ink,
      borderTopLeftRadius: 5,
      borderTopRightRadius: 5,
    },
    goalsHeadCell: {
      fontFamily: HEADING,
      fontWeight: 700,
      fontSize: 7.5,
      color: '#fff',
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    goalsRow: {
      flexDirection: 'row',
      borderBottomWidth: 0.75,
      borderLeftWidth: 0.75,
      borderRightWidth: 0.75,
      borderColor: C.line,
    },
    goalsAreaCol: { width: '24%', padding: 8, backgroundColor: C.page },
    goalsCol: { width: '38%', padding: 8 },
    goalsNumber: {
      fontFamily: HEADING,
      fontWeight: 800,
      fontSize: 14,
      color: C.accent,
      lineHeight: 1,
    },
    goalsArea: {
      fontFamily: HEADING,
      fontWeight: 700,
      fontSize: 8.5,
      lineHeight: 1.3,
      marginTop: 3,
      marginBottom: 5,
    },
    goalText: { fontSize: 9, color: C.text, marginBottom: 4, lineHeight: 1.45 },
    goalWhy: { fontSize: 8, color: C.muted, lineHeight: 1.45 },
    goalNone: { fontSize: 8, color: C.muted, fontStyle: 'italic' },
    // Areas
    area: { marginBottom: 18 },
    areaHead: { borderTopWidth: 2, borderColor: C.ink, paddingTop: 10 },
    areaStatus: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 },
    areaStatusText: { fontSize: 9, color: C.text, lineHeight: 1.45 },
    placeholder: {
      fontSize: 9,
      color: C.muted,
      fontStyle: 'italic',
      marginTop: 4,
      lineHeight: 1.45,
    },
    resources: { marginTop: 10, backgroundColor: C.page, borderRadius: 5, padding: 10 },
    resourceLink: { color: C.accent, textDecoration: 'none', fontWeight: 600 },
    resourceItem: { flexDirection: 'row', marginBottom: 2 },
    // Strategies
    strategy: { flexDirection: 'row', marginBottom: 8 },
    strategyKey: { width: 28, fontFamily: HEADING, fontWeight: 800, fontSize: 9, color: C.accent },
    strategyTitle: {
      fontSize: 9.5,
      fontWeight: 700,
      color: C.ink,
      marginBottom: 1,
      lineHeight: 1.45,
    },
    // References
    reference: { flexDirection: 'row', marginBottom: 4 },
    referenceN: { width: 24, fontWeight: 700, fontSize: 8, color: C.accent },
    referenceText: { flex: 1, fontSize: 8, color: C.text, lineHeight: 1.45 },
    referenceLink: { color: C.accent, textDecoration: 'none' },
    cites: { fontSize: 7.5, color: C.accent, fontWeight: 700 },
    citeLink: { color: C.accent, textDecoration: 'none' },
  }),
}

const AREA_NAMES = Object.values(SECTION_NAMES)
const AREA_NAME_PATTERN = new RegExp(
  `(${AREA_NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
)

/** The overview sentences with each research area's name in bold, as on the page. */
function Emphasized({ text }: { text: string }) {
  return (
    <>
      {text.split(AREA_NAME_PATTERN).map((part, i) =>
        AREA_NAMES.includes(part) ? (
          <Text key={i} style={{ fontWeight: 700 }}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </>
  )
}

const refId = (n: number) => `ref-${n}`

/**
 * Numbered citations, "[1, 3]", linking to the first entry in the reference list. The brackets
 * are one run with non-breaking spaces, so a line never splits inside them.
 */
function Cites({ refs }: { refs: number[] }) {
  if (!refs.length) return null
  return (
    <Text style={s.cites}>
      {' '}
      <Link src={`#${refId(refs[0]!)}`} style={s.citeLink}>
        {`[${refs.join(',\u00A0')}]`}
      </Link>
    </Text>
  )
}

function Parts({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <React.Fragment key={i}>{p}</React.Fragment>
        ) : (
          <Cites key={i} refs={p.refs} />
        ),
      )}
    </>
  )
}

function BandMeter({ level }: { level: number }) {
  return (
    <View style={s.meter}>
      {[1, 2, 3, 4, 5].map((n) => (
        <View key={n} style={[s.meterSeg, { backgroundColor: n <= level ? C.accent : C.line }]} />
      ))}
    </View>
  )
}

function Tags({ area }: { area: AreaView }) {
  if (!area.strongest && !area.growth && !area.priority) return null
  return (
    <View style={s.tags}>
      {area.strongest && <Text style={[s.pill, s.pillAccent]}>Strongest</Text>}
      {area.growth && <Text style={s.pill}>Growth area</Text>}
      {area.priority && <Text style={[s.pill, s.pillInk]}>Your priority</Text>}
    </View>
  )
}

/**
 * The level profile. Each area's bar is filled to its score, so it shows where the participant
 * sits within their band; the score itself is never printed, as on the results page.
 */
function Profile({ areas, percents }: { areas: AreaView[]; percents: Record<string, number> }) {
  return (
    <View style={s.section}>
      <Text style={[s.h2, { marginBottom: 10 }]}>Your progress in each research area</Text>
      <View style={s.profileHead}>
        <View style={s.profileAreaCol}>
          <Text style={s.profileHeadText}>Research area</Text>
        </View>
        {BANDS.map((b, i) => (
          <View key={b.key} style={s.profileBandCol}>
            <Text style={s.profileHeadText}>
              <Text style={s.profileBandNumber}>{i + 1} </Text>
              {b.label}
            </Text>
          </View>
        ))}
      </View>
      {areas.map((area) => (
        <View key={area.key} style={s.profileRow} wrap={false}>
          <View style={s.profileAreaCol}>
            <Text style={s.profileArea}>{area.name}</Text>
            <Tags area={area} />
          </View>
          {area.level === 0 ? (
            <View style={{ width: '67%', paddingHorizontal: 1.5 }}>
              <Text style={s.notAssessed}>Not assessed</Text>
            </View>
          ) : (
            segmentFills(area.level, percents[area.key]).map((fill, i) => {
              const n = i + 1
              return (
                <View key={n} style={s.profileBandCol}>
                  <View style={s.bar}>
                    {fill > 0 && <View style={[s.barFill, { width: `${fill * 100}%` }]} />}
                  </View>
                  {n === area.level && <Text style={s.barLabel}>{area.bandLabel}</Text>}
                </View>
              )
            })
          )}
        </View>
      ))}
      <Text style={[s.small, { marginTop: 8 }]}>
        How your levels are calculated: each rated question scores from 1 to 5; answers of “Unsure”
        or “Not applicable” aren’t counted. A grid question counts as one question, scored as the
        average of its rows. Your total in each area, as a share of the highest possible total,
        places you in one of five equal bands, from {BANDS[0]!.label} (the lowest fifth) to{' '}
        {BANDS[BANDS.length - 1]!.label} (the highest). Levels come directly from your answers: no
        AI is used to calculate them.
      </Text>
    </View>
  )
}

function AiNote({ feedback }: { feedback: FeedbackState }) {
  const about = feedback.about
  const facts: [string, string][] = []
  if (about?.generationModel) facts.push(['Language model', `Cohere ${about.generationModel}`])
  if (about && (about.embeddingModel || about.rerankModel))
    facts.push([
      'Search',
      `Cohere ${[about.embeddingModel, about.rerankModel].filter(Boolean).join(' and ')}`,
    ])
  if (about?.libraryCount != null) facts.push(['Library', `${about.libraryCount} documents`])
  if (about?.promptVersion)
    facts.push(['Instructions', `Prompt version ${about.promptVersion.replace(/^v/, '')}`])
  if (about?.generatedAt) facts.push(['Written', formatDate(about.generatedAt)!])

  return (
    <View style={s.note} wrap={false}>
      <View style={s.noteHead}>
        <Text style={s.noteTitle}>About the written feedback in this report</Text>
        <Text style={[s.pill, s.pillAccent]}>Written with AI</Text>
      </View>
      {feedback.state === 'ready' ? (
        <>
          <Text style={[s.p, { fontSize: 8.5 }]}>
            Your goals, the strengths and opportunities for growth in each area, and any further
            strategies were written by an AI language model. Your levels were not: they come
            straight from your answers. For each research area, the tool searched a library of
            research articles, guidelines and reports chosen by the SHIFTS team, selected the
            passages most relevant to your answers, and asked the model to write feedback using only
            those passages. Each sentence that draws on a source ends with a number linking to it in
            the references.
          </Text>
          <Text style={[s.p, { fontSize: 8.5, marginBottom: 2 }]}>
            AI can misread a source or overstate what it says. Check the references before relying
            on a point, and treat this feedback as a starting point for reflection rather than an
            assessment.
          </Text>
          {facts.length > 0 && (
            <View style={s.facts}>
              {facts.map(([label, value]) => (
                <View key={label} style={s.fact}>
                  <Text style={s.factLabel}>{label}</Text>
                  <Text style={s.factValue}>{value}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      ) : (
        <Text style={[s.p, { fontSize: 8.5, marginBottom: 0 }]}>
          {feedback.state === 'pending'
            ? 'Your written feedback was still being prepared when this report was made, so it isn’t included. Your levels and resources below are complete. Download the report again from your results page once the feedback is ready.'
            : 'Your written feedback couldn’t be prepared, so it isn’t included. Your levels and resources below are complete.'}
        </Text>
      )}
    </View>
  )
}

function Goal({ value }: { value: RenderedText }) {
  return (
    <>
      <Text style={s.goalText}>
        <Parts parts={value.parts} />
      </Text>
      {value.rationaleParts && (
        <Text style={s.goalWhy}>
          <Parts parts={value.rationaleParts} />
        </Text>
      )}
    </>
  )
}

function Goals({ goals, areas }: { goals: FeedbackView['goals']; areas: AreaView[] }) {
  if (!goals.length) return null
  const byKey = new Map(areas.map((a) => [a.key, a]))
  return (
    <View style={s.section} id="goals">
      <Text style={s.h2}>Your goals</Text>
      <Text style={s.lead}>
        For each research area, one goal you can work on in the next six months and one for the
        longer term. Numbers in brackets refer to the references at the end of this report.
      </Text>
      <View style={s.goalsHead}>
        <Text style={[s.goalsHeadCell, { width: '24%' }]}>Research area</Text>
        <Text style={[s.goalsHeadCell, { width: '38%' }]}>Next six months</Text>
        <Text style={[s.goalsHeadCell, { width: '38%' }]}>Longer term</Text>
      </View>
      {goals.map((g) => {
        const area = byKey.get(g.key)
        return (
          <View key={g.key} style={s.goalsRow} wrap={false}>
            <View style={s.goalsAreaCol}>
              {area && <Text style={s.goalsNumber}>{area.number}</Text>}
              <Text style={s.goalsArea}>{g.name}</Text>
              {area?.bandLabel && (
                <>
                  <BandMeter level={area.level} />
                  <Text style={[s.small, { marginTop: 3 }]}>{area.bandLabel}</Text>
                </>
              )}
            </View>
            <View style={s.goalsCol}>
              {g.shortTerm ? (
                <Goal value={g.shortTerm} />
              ) : (
                <Text style={s.goalNone}>No goal this time</Text>
              )}
            </View>
            <View style={s.goalsCol}>
              {g.longerTerm ? (
                <Goal value={g.longerTerm} />
              ) : (
                <Text style={s.goalNone}>No goal this time</Text>
              )}
            </View>
          </View>
        )
      })}
    </View>
  )
}

type AreaFeedback = NonNullable<FeedbackView['areas'][keyof FeedbackView['areas']]>

function Area({
  area,
  feedback,
  state,
  institution,
}: {
  area: AreaView
  feedback: AreaFeedback | null
  state: FeedbackState['state']
  institution: ResultsView['institution']
}) {
  const written = feedback && (feedback.strengths || feedback.growth)
  return (
    <View style={s.area} id={`area-${area.key}`}>
      <View style={s.areaHead} wrap={false} minPresenceAhead={120}>
        <Text style={s.kicker}>Section {area.number}</Text>
        <Text style={s.h3}>{area.name}</Text>
        <View style={s.areaStatus}>
          {area.assessed ? (
            <>
              <BandMeter level={area.level} />
              <Text style={s.areaStatusText}>
                You are <Text style={{ fontWeight: 700 }}>{area.bandLabel}</Text> in this area
                {area.priority ? ' · You chose this as a priority' : ''}
              </Text>
            </>
          ) : (
            <Text style={[s.areaStatusText, { fontWeight: 700 }]}>
              Not assessed{area.priority ? ' · You chose this as a priority' : ''}
            </Text>
          )}
        </View>
      </View>

      {area.assessed ? (
        written ? (
          <>
            {feedback.strengths && (
              <>
                <Text style={s.h4} minPresenceAhead={30}>
                  Strengths
                </Text>
                <Text style={s.p}>
                  <Parts parts={feedback.strengths.parts} />
                </Text>
              </>
            )}
            {feedback.growth && (
              <>
                <Text style={s.h4} minPresenceAhead={30}>
                  Opportunities for growth
                </Text>
                <Text style={s.p}>
                  <Parts parts={feedback.growth.parts} />
                </Text>
              </>
            )}
          </>
        ) : (
          <Text style={s.placeholder}>
            {state === 'pending'
              ? 'Your written feedback for this area was still being prepared when this report was made.'
              : 'Written feedback for this area isn’t available right now.'}
          </Text>
        )
      ) : (
        <Text style={s.p}>
          {area.notAssessedReason === 'not_shown'
            ? 'Based on your answers to the intake questions, the questions in this area didn’t apply to your research.'
            : 'You answered “Unsure” or “Not applicable” to every question in this area, so it has no level.'}
        </Text>
      )}

      {institution && area.resources.length > 0 && (
        <View style={s.resources} wrap={false}>
          <Text style={[s.kicker, { color: C.ink }]}>
            {INSTITUTION_NAMES[institution].full} resources
          </Text>
          {area.resources.map((block, i) => (
            <View key={i} style={{ marginTop: i > 0 ? 6 : 0 }}>
              {block.intro && <Text style={[s.p, { fontSize: 8.5 }]}>{block.intro}</Text>}
              {block.links.map((link) => (
                <View key={link.label} style={s.resourceItem}>
                  <Text style={{ fontSize: 8.5 }}>
                    {link.url ? (
                      <Link src={link.url} style={s.resourceLink}>
                        {link.label} <Text style={s.arrow}>→</Text>
                      </Link>
                    ) : (
                      link.label
                    )}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/** Splits a strategy into its first sentence (shown as a title) and the rest, as on the page. */
function splitTitle(parts: Part[]): { title: Part[]; rest: Part[] } {
  const first = parts[0]
  if (typeof first !== 'string') return { title: [], rest: parts }
  const m = first.match(/^(.+?[.!?])\s+([\s\S]*)$/)
  if (!m) return { title: [], rest: parts }
  return { title: [m[1]!], rest: [m[2]!, ...parts.slice(1)] }
}

function Priorities({
  priorities,
  sentence,
}: {
  priorities: FeedbackView['priorities']
  sentence: string | null
}) {
  if (!priorities.length) return null
  const single = priorities.length === 1
  const offsets = priorities.map((_, i) =>
    priorities.slice(0, i).reduce((sum, p) => sum + p.strategies.length, 0),
  )
  return (
    <View style={s.section} id="priorities">
      <View minPresenceAhead={100}>
        <Text style={s.kicker}>Section 6 · {single ? 'Your priority' : 'Your priorities'}</Text>
        <Text style={s.h2}>
          {single
            ? `Further strategies for ${priorities[0]!.name}`
            : 'Further strategies for your priority areas'}
        </Text>
        {sentence && (
          <Text style={s.lead}>
            {sentence} In addition to your goals above, the literature suggests these approaches.
          </Text>
        )}
      </View>
      {priorities.map((p, pi) => (
        <View key={p.key}>
          {!single && (
            <Text style={[s.h3, { marginTop: 6 }]} minPresenceAhead={60}>
              {p.name}
            </Text>
          )}
          {p.strategies.map((st, i) => {
            const { title, rest } = splitTitle(st.parts)
            return (
              <View key={i} style={s.strategy} wrap={false}>
                <Text style={s.strategyKey}>6.{offsets[pi]! + i + 1}</Text>
                <View style={{ flex: 1 }}>
                  {title.length > 0 && (
                    <Text style={s.strategyTitle}>
                      <Parts parts={title} />
                    </Text>
                  )}
                  <Text style={[s.p, { marginBottom: 0 }]}>
                    <Parts parts={rest} />
                  </Text>
                </View>
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}

function References({ references }: { references: ReferenceEntry[] }) {
  if (!references.length) return null
  return (
    <View style={s.section} id="references">
      <Text style={s.h2} minPresenceAhead={60}>
        References
      </Text>
      {references.map((r) => (
        <View key={r.n} id={refId(r.n)} style={s.reference} wrap={false}>
          <Text style={s.referenceN}>[{r.n}]</Text>
          <Text style={s.referenceText}>
            {apaReference(r).map((seg, i) => (
              <Text key={i} style={seg.italic ? { fontStyle: 'italic' } : undefined}>
                {seg.text}
              </Text>
            ))}
            {r.href && (
              <>
                {' '}
                <Link src={r.href} style={s.referenceLink}>
                  {r.href}
                </Link>
              </>
            )}
          </Text>
        </View>
      ))}
    </View>
  )
}

export function ResultsDocument({
  view,
  feedback,
  images,
  participantId,
  username,
  appUrl = null,
  percents = {},
  generatedAt = new Date(),
}: {
  view: ResultsView
  feedback: FeedbackState
  images: ReportImages
  /** Set in the research team's copy; the participant's own copy says "Your results". */
  participantId?: string
  /** The participant's own username, for their records. Never set in the research team's copy. */
  username?: string
  /** The site's public address (APP_URL), for the sign-in and withdraw links. */
  appUrl?: string | null
  /** Each area's score as a percentage, to fill the bars. Drawn, never printed. */
  percents?: Record<string, number>
  generatedAt?: Date
}) {
  const ai = feedback.state === 'ready' ? feedback.view : null
  const lead = [...view.overview, view.priority].filter(Boolean).join(' ')
  const title = participantId ? `Results for ${participantId}` : 'Your results'
  const submitted = formatDate(view.submittedAt)

  return (
    <Document
      title={`SHIFTS Tool · ${title}`}
      author="SHIFTS Project, University of Toronto"
      subject="Inclusive research practices: results and feedback"
      creator="SHIFTS Tool"
      producer="SHIFTS Tool"
      language="en-CA"
    >
      <Page size="LETTER" style={s.page}>
        <ReportFooter label={`${title}${submitted ? ` · Submitted ${submitted}` : ''}`} />
        <ReportHero images={images} title={title} submitted={submitted} generatedAt={generatedAt}>
          {lead && <Emphasized text={lead} />}
        </ReportHero>

        <Profile areas={view.areas} percents={percents} />
        <ReportContents
          items={[
            ...(ai?.goals.length ? [{ id: 'goals', label: 'Your goals' }] : []),
            ...view.areas.map((a) => ({ id: `area-${a.key}`, label: `${a.number}. ${a.name}` })),
            ...(ai?.priorities.length
              ? [{ id: 'priorities', label: '6. Further strategies for your priority' }]
              : []),
            ...(ai?.references.length ? [{ id: 'references', label: 'References' }] : []),
            { id: 'participation', label: 'Your participation and rights' },
          ]}
        />

        <View break>
          <AiNote feedback={feedback} />
          {ai && <Goals goals={ai.goals} areas={view.areas} />}
        </View>

        <View>
          <Text style={[s.h2, { marginBottom: 12 }]} minPresenceAhead={120}>
            Feedback by research area
          </Text>
          {view.areas.map((area) => (
            <Area
              key={area.key}
              area={area}
              institution={view.institution}
              state={feedback.state}
              feedback={ai?.areas[area.key as keyof typeof ai.areas] ?? null}
            />
          ))}
        </View>

        {ai && <Priorities priorities={ai.priorities} sentence={view.priority} />}
        {ai && <References references={ai.references} />}
        <Participation username={username} participantId={participantId} appUrl={appUrl} />
      </Page>
    </Document>
  )
}
