/**
 * "Your answers" as a PDF: every question the participant was shown, in survey order, with
 * what they chose. Same selection and numbering as the AnswerSheet component on the page, laid
 * out for paper. Server only; built per request by renderAnswersPdf() and never stored.
 */
import { Document, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import React from 'react'

import { answerLabels, computeVisibility, liveItems, liveQuestions } from '@/lib/survey/tree'
import {
  answerKeyFor,
  type AnswerMap,
  type AnswerValue,
  type SurveyQuestion,
  type SurveySection,
  type SurveyTree,
} from '@/lib/survey/types'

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
    sectionHead: {
      borderTopWidth: 2,
      borderColor: C.ink,
      paddingTop: 10,
      marginTop: 14,
      marginBottom: 6,
    },
    groupTitle: {
      fontFamily: HEADING,
      fontWeight: 700,
      fontSize: 10.5,
      lineHeight: 1.3,
      marginTop: 10,
      marginBottom: 3,
    },
    groupText: { fontSize: 8.5, color: C.muted, lineHeight: 1.45, marginBottom: 4 },

    question: {
      flexDirection: 'row',
      borderBottomWidth: 0.75,
      borderColor: C.line,
      paddingVertical: 8,
    },
    number: { width: 24, fontFamily: HEADING, fontWeight: 800, fontSize: 9, color: C.accent },
    questionBody: { flex: 1 },
    prompt: { fontSize: 9.5, color: C.ink, lineHeight: 1.45, marginBottom: 5 },
    promptLabel: { fontWeight: 700 },

    answer: {
      borderLeftWidth: 2.5,
      borderColor: C.accent,
      backgroundColor: C.page,
      paddingVertical: 5,
      paddingHorizontal: 8,
    },
    answerText: { fontSize: 9.5, fontWeight: 700, color: C.ink, lineHeight: 1.4 },
    none: { fontSize: 9, fontStyle: 'italic', color: C.muted, lineHeight: 1.4 },
    pick: { flexDirection: 'row', marginBottom: 1 },
    pickDot: { width: 9, fontSize: 9.5, color: C.accent, lineHeight: 1.4 },

    rows: { borderWidth: 0.75, borderColor: C.line, borderRadius: 4 },
    row: { flexDirection: 'row', borderTopWidth: 0.75, borderColor: C.line },
    rowFirst: { borderTopWidth: 0 },
    rowAlt: { backgroundColor: C.page },
    rowItem: { width: '58%', padding: 6, fontSize: 8.5, color: C.text, lineHeight: 1.4 },
    rowAnswer: {
      width: '42%',
      padding: 6,
      fontSize: 8.5,
      fontWeight: 700,
      color: C.ink,
      lineHeight: 1.4,
    },
    rowNone: { fontWeight: 400, fontStyle: 'italic', color: C.muted },
  }),
}

type Group = {
  key: string
  title?: string
  description?: string | null
  questions: SurveyQuestion[]
}

/** The section's shown questions under their subsection headings, as AnswerSheet groups them. */
function groupsFor(section: SurveySection, shown: Set<string>): Group[] {
  const groups: Group[] = []
  for (const question of liveQuestions(section)) {
    if (!shown.has(question.key)) continue
    const key = question.subsection ?? ''
    let group = groups[groups.length - 1]
    if (!group || group.key !== key) {
      const sub = section.subsections?.find((x) => x.key === key)
      group = { key, title: sub?.title, description: sub?.description, questions: [] }
      groups.push(group)
    }
    group.questions.push(question)
  }
  return groups
}

const INLINE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*([^*\n]+)\*/g

/** Admin-entered text, read the way RichText reads it: paragraphs, [links](https://…), *emphasis*. */
function RichText({ text }: { text?: string | null }) {
  if (!text?.trim()) return null
  return (
    <>
      {text
        .trim()
        .split(/\n\s*\n/)
        .map((para, i) => {
          const flat = para.replace(/\s*\n\s*/g, ' ')
          const out: React.ReactNode[] = []
          let last = 0
          for (const m of flat.matchAll(INLINE)) {
            if (m.index > last) out.push(flat.slice(last, m.index))
            out.push(
              m[1] ? (
                <Link key={m.index} src={m[2]!} style={s.link}>
                  {m[1]}
                </Link>
              ) : (
                <Text key={m.index} style={{ fontStyle: 'italic' }}>
                  {m[3]}
                </Text>
              ),
            )
            last = m.index + m[0].length
          }
          if (last < flat.length) out.push(flat.slice(last))
          return (
            <Text key={i} style={s.groupText}>
              {out}
            </Text>
          )
        })}
    </>
  )
}

function Answer({ question, value }: { question: SurveyQuestion; value: AnswerValue | undefined }) {
  const labels = answerLabels(question, value)
  return (
    <View style={s.answer}>
      {labels.length === 0 ? (
        <Text style={s.none}>Not answered</Text>
      ) : labels.length === 1 ? (
        <Text style={s.answerText}>{labels[0]}</Text>
      ) : (
        labels.map((label) => (
          <View key={label} style={s.pick}>
            <Text style={s.pickDot}>•</Text>
            <Text style={[s.answerText, { flex: 1 }]}>{label}</Text>
          </View>
        ))
      )}
    </View>
  )
}

function Question({
  number,
  question,
  answers,
  answerKeys,
}: {
  number: number
  question: SurveyQuestion
  answers: AnswerMap
  answerKeys: Set<string>
}) {
  const showLabel = question.label && question.label !== question.prompt
  const prompt = (
    <Text style={s.prompt}>
      {showLabel && <Text style={s.promptLabel}>{question.label}: </Text>}
      {question.prompt}
    </Text>
  )

  if (question.type !== 'matrix') {
    return (
      <View style={s.question} wrap={false}>
        <Text style={s.number}>{number}.</Text>
        <View style={s.questionBody}>
          {prompt}
          <Answer question={question} value={answers[question.key]} />
        </View>
      </View>
    )
  }

  // A grid stays on one page; only a very long one may break, and then only between rows.
  const rows = liveItems(question).filter((i) => answerKeys.has(answerKeyFor(question.key, i.key)))
  return (
    <View style={s.question} wrap={rows.length > 14}>
      <Text style={s.number}>{number}.</Text>
      <View style={s.questionBody}>
        <View minPresenceAhead={60}>{prompt}</View>
        <View style={s.rows}>
          {rows.map((item, i) => {
            const labels = answerLabels(question, answers[answerKeyFor(question.key, item.key)])
            return (
              <View
                key={item.key}
                style={[s.row, ...(i === 0 ? [s.rowFirst] : []), ...(i % 2 ? [s.rowAlt] : [])]}
                wrap={false}
              >
                <Text style={s.rowItem}>{item.text}</Text>
                <Text style={[s.rowAnswer, ...(labels.length ? [] : [s.rowNone])]}>
                  {labels.length ? labels.join(', ') : 'Not answered'}
                </Text>
              </View>
            )
          })}
        </View>
      </View>
    </View>
  )
}

const sectionId = (key: string) => `answers-${key}`

export function AnswersDocument({
  tree,
  answers,
  submittedAt,
  images,
  participantId,
  username,
  appUrl = null,
  generatedAt = new Date(),
}: {
  tree: SurveyTree
  answers: AnswerMap
  /** Null for a response still in progress (the research team's copy only). */
  submittedAt: string | null
  images: ReportImages
  /** Set in the research team's copy; the participant's own copy says "Your answers". */
  participantId?: string
  /** The participant's own username, for their records. Never set in the research team's copy. */
  username?: string
  /** The site's public address (APP_URL), for the sign-in and withdraw links. */
  appUrl?: string | null
  generatedAt?: Date
}) {
  const visibility = computeVisibility(tree, answers)
  const sections = tree.sections
    .filter((sec) => visibility.sections.has(sec.key))
    .map((section) => ({ section, groups: groupsFor(section, visibility.questions) }))
    .filter(({ groups }) => groups.length > 0)

  const title = participantId ? `Answers from ${participantId}` : 'Your answers'
  const submitted = formatDate(submittedAt)
  const lead = participantId
    ? submitted
      ? `The participant’s submitted answers, question by question, as they see them. Survey version: ${tree.versionLabel}.`
      : `This response hasn’t been submitted yet, so these are the answers saved so far. The participant can still change them. Survey version: ${tree.versionLabel}.`
    : 'These are the answers you submitted, question by question. Submitted answers are final and can’t be changed.'

  return (
    <Document
      title={`SHIFTS Tool · ${title}`}
      author="SHIFTS Project, University of Toronto"
      subject="Inclusive research practices: survey answers"
      creator="SHIFTS Tool"
      producer="SHIFTS Tool"
      language="en-CA"
    >
      <Page size="LETTER" style={s.page}>
        <ReportFooter
          label={`${title}${submitted ? ` · Submitted ${submitted}` : ' · Not submitted'}`}
        />
        <ReportHero images={images} title={title} submitted={submitted} generatedAt={generatedAt}>
          {lead}
        </ReportHero>

        <ReportContents
          items={[
            ...sections.map(({ section }) => ({
              id: sectionId(section.key),
              label: section.title,
            })),
            { id: 'participation', label: 'Your participation and rights' },
          ]}
        />

        {/*
          A flat list of blocks straight under the page: react-pdf's pagination misplaces
          unbreakable blocks nested inside wrapping section containers. Each section and
          subsection heading is one block with its first question, so a heading never sits
          alone at the bottom of a page.
        */}
        {sections.flatMap(({ section, groups }) => {
          // Numbered 1, 2, 3… within the section, as in the survey.
          let number = 0
          return groups.flatMap((group, gi) =>
            group.questions.map((q, qi) => {
              number += 1
              const question = (
                <Question
                  number={number}
                  question={q}
                  answers={answers}
                  answerKeys={visibility.answerKeys}
                />
              )
              if (qi > 0) return <React.Fragment key={q.key}>{question}</React.Fragment>
              return (
                <View
                  key={q.key}
                  wrap={false}
                  {...(gi === 0 ? { id: sectionId(section.key) } : {})}
                >
                  {gi === 0 && (
                    <View style={s.sectionHead}>
                      {section.numeral && <Text style={s.kicker}>Section {section.numeral}</Text>}
                      <Text style={[s.h2, { marginBottom: 0 }]}>{section.title}</Text>
                    </View>
                  )}
                  {group.title && <Text style={s.groupTitle}>{group.title}</Text>}
                  <RichText text={group.description} />
                  {question}
                </View>
              )
            }),
          )
        })}

        <Participation username={username} participantId={participantId} appUrl={appUrl} />
      </Page>
    </Document>
  )
}
