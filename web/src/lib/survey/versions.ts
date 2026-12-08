import type { Payload, PayloadRequest } from 'payload'

import { SURVEY_SYSTEM } from '@/collections/survey/locking'
import { inTransaction } from '@/lib/db'
import type {
  SurveyQuestion as QuestionDoc,
  SurveySection as SectionDoc,
  SurveyVersion as VersionDoc,
  User,
} from '@/payload-types'
import { surveyErrors } from './tree'
import type { Citation, Condition, SurveyQuestion, SurveySection, SurveyTree } from './types'

export class SurveyVersionError extends Error {
  constructor(
    message: string,
    public problems: string[] = [],
  ) {
    super(message)
  }
}

type Req = Partial<PayloadRequest>
const systemReq = (
  transactionID?: number | string,
  user?: User | null,
  extra: Record<string, unknown> = {},
): Req => ({
  transactionID,
  user: (user ?? null) as PayloadRequest['user'],
  context: { [SURVEY_SYSTEM]: true, ...extra },
})

const idOf = (v: unknown) => (v && typeof v === 'object' ? (v as { id: number }).id : (v as number))
const citations = (list?: { label: string; url?: string | null }[] | null): Citation[] =>
  (list ?? []).map((c) => ({ label: c.label, url: c.url || null }))

/** Published and archived versions never change, so their trees are cached for the process. */
const lockedTrees = new Map<number, SurveyTree>()

/** Loads a version with its sections and questions, in order, as a SurveyTree. */
export async function loadSurveyTree(
  payload: Payload,
  versionId: number,
  req?: Req,
): Promise<SurveyTree> {
  const cached = lockedTrees.get(versionId)
  if (cached) return cached

  const version = await payload.findByID({
    collection: 'survey-versions',
    id: versionId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const [sections, questions] = await Promise.all([
    payload.find({
      collection: 'survey-sections',
      where: { surveyVersion: { equals: versionId } },
      sort: 'order',
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    }),
    payload.find({
      collection: 'survey-questions',
      where: { surveyVersion: { equals: versionId } },
      sort: 'order',
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    }),
  ])

  const tree = toTree(version, sections.docs, questions.docs)
  if (version.status !== 'draft') lockedTrees.set(versionId, tree)
  return tree
}

export function toTree(
  version: VersionDoc,
  sections: SectionDoc[],
  questions: QuestionDoc[],
): SurveyTree {
  return {
    id: version.id,
    versionLabel: version.versionLabel,
    status: version.status,
    preamble: version.preamble ?? null,
    dataNotice: version.dataNotice ?? null,
    sections: sections.map((s): SurveySection => ({
      id: s.id,
      key: s.key,
      numeral: s.numeral ?? null,
      title: s.title,
      description: s.description ?? null,
      scored: Boolean(s.scored),
      displayCondition: (s.displayCondition as Condition | null) ?? null,
      subsections: (s.subsections ?? []).map((sub) => ({
        key: sub.key,
        title: sub.title,
        description: sub.description ?? null,
        displayCondition: (sub.displayCondition as Condition | null) ?? null,
      })),
      questions: questions
        .filter((q) => idOf(q.section) === s.id)
        .map((q): SurveyQuestion => ({
          id: q.id,
          key: q.key,
          type: q.type,
          label: q.label ?? null,
          prompt: q.prompt,
          helpText: q.helpText ?? null,
          scale: q.scale ?? null,
          options: (q.options ?? []).map((o) => ({ value: o.value, label: o.label })),
          optional: Boolean(q.optional),
          subsection: q.subsection || null,
          displayCondition: (q.displayCondition as Condition | null) ?? null,
          citations: citations(q.citations),
          archived: Boolean(q.archived),
          items: (q.items ?? []).map((i) => ({
            key: i.key,
            text: i.text,
            archived: Boolean(i.archived),
            displayCondition: (i.displayCondition as Condition | null) ?? null,
            citations: citations(i.citations),
          })),
        })),
    })),
  }
}

/** Creates a new draft version (sections, questions) from a tree, in one transaction. */
export async function createVersionFromTree(
  payload: Payload,
  tree: SurveyTree,
  opts: { user?: User | null; notes?: string } = {},
): Promise<{ id: number }> {
  return inTransaction(payload, async (transactionID) => {
    const req = systemReq(transactionID, opts.user)
    const version = await payload.create({
      collection: 'survey-versions',
      data: {
        versionLabel: tree.versionLabel,
        status: 'draft',
        preamble: tree.preamble ?? null,
        dataNotice: tree.dataNotice ?? null,
        notes: opts.notes ?? null,
      },
      overrideAccess: true,
      req,
    })

    for (const [s, section] of tree.sections.entries()) {
      const sectionDoc = await payload.create({
        collection: 'survey-sections',
        data: {
          surveyVersion: version.id,
          order: (s + 1) * 10,
          key: section.key,
          numeral: section.numeral ?? null,
          title: section.title,
          description: section.description ?? null,
          scored: section.scored,
          displayCondition: section.displayCondition ?? null,
          subsections: (section.subsections ?? []).map((sub) => ({
            key: sub.key,
            title: sub.title,
            description: sub.description ?? null,
            displayCondition: sub.displayCondition ?? null,
          })),
        },
        overrideAccess: true,
        req,
      })

      for (const [q, question] of section.questions.entries()) {
        await payload.create({
          collection: 'survey-questions',
          data: {
            section: sectionDoc.id,
            surveyVersion: version.id,
            order: (q + 1) * 10,
            key: question.key,
            type: question.type,
            scale: question.scale ?? null,
            label: question.label ?? null,
            prompt: question.prompt,
            helpText: question.helpText ?? null,
            optional: Boolean(question.optional),
            archived: Boolean(question.archived),
            subsection: question.subsection ?? null,
            displayCondition: question.displayCondition ?? null,
            options: (question.options ?? []).map((o) => ({ value: o.value, label: o.label })),
            citations: (question.citations ?? []).map((c) => ({
              label: c.label,
              url: c.url ?? null,
            })),
            items: (question.items ?? []).map((i) => ({
              key: i.key,
              text: i.text,
              archived: Boolean(i.archived),
              displayCondition: i.displayCondition ?? null,
              citations: (i.citations ?? []).map((c) => ({ label: c.label, url: c.url ?? null })),
            })),
          },
          overrideAccess: true,
          req,
        })
      }
    }
    return { id: version.id }
  })
}

async function uniqueLabel(payload: Payload, base: string) {
  for (let n = 1; ; n++) {
    const label = n === 1 ? `${base} (copy)` : `${base} (copy ${n})`
    const taken = await payload.count({
      collection: 'survey-versions',
      where: { versionLabel: { equals: label } },
      overrideAccess: true,
    })
    if (!taken.totalDocs) return label
  }
}

/** Copies any version into a new draft, including archived questions and rows. */
export async function duplicateVersion(payload: Payload, id: number, user: User | null) {
  const source = await loadSurveyTree(payload, id)
  const label = await uniqueLabel(payload, source.versionLabel)
  return createVersionFromTree(
    payload,
    { ...source, versionLabel: label },
    {
      user,
      notes: `Copied from “${source.versionLabel}”.`,
    },
  )
}

/**
 * Publishes a draft after checking it, and archives the previously published version.
 * Participants who already started keep the version they started on.
 */
export async function publishVersion(payload: Payload, id: number, user: User | null) {
  const version = await payload.findByID({
    collection: 'survey-versions',
    id,
    depth: 0,
    overrideAccess: true,
  })
  if (version.status !== 'draft') throw new SurveyVersionError('Only a draft can be published.')
  const problems = surveyErrors(await loadSurveyTree(payload, id))
  if (problems.length)
    throw new SurveyVersionError('Fix these problems before publishing.', problems)

  return inTransaction(payload, async (transactionID) => {
    const req = systemReq(transactionID, user)
    const current = await payload.find({
      collection: 'survey-versions',
      where: { status: { equals: 'published' } },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    for (const doc of current.docs) {
      await payload.update({
        collection: 'survey-versions',
        id: doc.id,
        data: { status: 'archived' },
        overrideAccess: true,
        req,
      })
    }
    await payload.update({
      collection: 'survey-versions',
      id,
      data: { status: 'published', publishedAt: new Date().toISOString() },
      overrideAccess: true,
      req,
    })
    return { id }
  })
}

export async function getPublishedVersionId(payload: Payload): Promise<number | null> {
  const found = await payload.find({
    collection: 'survey-versions',
    where: { status: { equals: 'published' } },
    sort: '-publishedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return found.docs[0]?.id ?? null
}

/** The published survey, for pages shown before a participant has a response (or null). */
export async function publishedSurvey(payload: Payload): Promise<SurveyTree | null> {
  const versionId = await getPublishedVersionId(payload)
  return versionId == null ? null : loadSurveyTree(payload, versionId)
}
