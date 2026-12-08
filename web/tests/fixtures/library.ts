/**
 * A small sample library for feedback tests: documents written straight to the database
 * with stand-in embeddings (no ingest service, no Cohere). Titles start with "Sample:".
 * Covers each area, one U of T-only document, one excluded document and one untagged one.
 */
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { execSql } from '@/lib/db'
import { embedChunks } from '@/lib/rag/store'

export type SampleDoc = {
  key: string
  title: string
  authors: string
  year: number
  doi?: string
  url?: string
  areas: string[]
  institution?: 'uoft' | 'york'
  excluded?: boolean
  paragraphs: string[]
}

export const SAMPLE_DOCS: SampleDoc[] = [
  {
    key: 'recruitment',
    title: 'Sample: Inclusive recruitment for research teams',
    authors: 'Thompson, A.',
    year: 2011,
    doi: '10.5555/sample.recruit',
    areas: ['team'],
    paragraphs: [
      'Post research opportunities broadly, beyond personal networks, so that students and staff from under-represented groups hear about them. Advertise positions through equity-focused student associations and job boards.',
      'Use a structured, holistic review of applications with criteria written before reading files. Recruitment panels that agree criteria in advance reduce bias in hiring and selection.',
      'Assessment of research contributions should look beyond journal impact factors, as the DORA principles recommend, and value mentorship, community engagement and diverse outputs.',
    ],
  },
  {
    key: 'mentorship',
    title: 'Sample: Mentoring trainees with individual development plans',
    authors: 'Bonaconsca, R.; Lee, K.; Park, J.',
    year: 2024,
    url: 'https://example.org/sample-mentorship',
    areas: ['team'],
    paragraphs: [
      'Individual development plans help trainees set goals with their supervisor and review progress each term. Mentorship that is regular and structured supports trainees from equity-deserving groups.',
      'Supervisors can build a team culture of belonging by setting shared expectations for respectful communication, sharing credit, and inviting feedback from every team member.',
    ],
  },
  {
    key: 'spaces',
    title: 'Sample: Accessible research spaces and accommodations',
    authors: 'Listman, J.; Kurz, K.; Smith, D.',
    year: 2024,
    areas: ['team'],
    paragraphs: [
      'Accessible research spaces include step-free access, adjustable lab benches and quiet rooms. Plan accommodations before a team member needs to ask for them.',
      'Accessible meetings provide materials in advance, captions for video calls and screen-reader friendly documents so every team member can take part.',
    ],
  },
  {
    key: 'uoft-fund',
    title: 'Sample: U of T accessibility fund for research teams',
    authors: 'University of Toronto',
    year: 2025,
    areas: ['team'],
    institution: 'uoft',
    paragraphs: [
      'The accessibility fund helps research teams pay for accommodations, accessible equipment and accessible spaces, so researchers do not bear these costs alone.',
    ],
  },
  {
    key: 'excluded',
    title: 'Sample: Withdrawn paper on recruitment and accessible spaces',
    authors: 'Nobody, N.',
    year: 2020,
    areas: ['team'],
    excluded: true,
    paragraphs: [
      'Post research opportunities broadly and use accessible spaces and accommodations for team members. Mentorship and individual development plans for trainees.',
    ],
  },
  {
    key: 'wording',
    title: 'Sample: Inclusive survey and interview wording',
    authors: 'Miller, S.',
    year: 2025,
    areas: ['design'],
    paragraphs: [
      'Survey and interview wording should use inclusive language for gender, sex and identity, offer self-described response options, and be tested with people from the communities studied.',
      'Make surveys accessible: compatible with screen readers, written in plain language, and available in alternate formats on request.',
    ],
  },
  {
    key: 'trauma',
    title: 'Sample: Trauma-informed research practice',
    authors: 'McCarthy, P.; Ortiz, L.',
    year: 2025,
    areas: ['design'],
    paragraphs: [
      'A trauma-informed approach to research gives participants choice and control, explains what to expect, and offers breaks and support resources during interviews.',
      'Participatory design involves community members in shaping research questions, methods and sampling, and compensates them for their time.',
    ],
  },
  {
    key: 'disaggregation',
    title: 'Sample: Disaggregating data by social identity',
    authors: 'Salami, B.; Parter, C.',
    year: 2025,
    areas: ['data'],
    paragraphs: [
      'Disaggregate data by social identity factors such as gender, race and disability where sample sizes allow, and report how categories were defined.',
      'Validate analyses with community partners and consider intersectionality when interpreting differences between groups.',
    ],
  },
  {
    key: 'dissemination',
    title: 'Sample: Open access and plain-language dissemination',
    authors: 'Ramos, E.',
    year: 2023,
    areas: ['dissemination'],
    paragraphs: [
      'Share findings through open access publication, plain-language summaries and community presentations so that the people affected by the research can use it.',
      'Credit community partners as co-authors or in acknowledgements, and return results to participants in accessible formats.',
    ],
  },
  {
    key: 'grants',
    title: 'Sample: EDI in grant applications',
    authors: 'Nguyen, T.',
    year: 2022,
    areas: ['grants'],
    paragraphs: [
      'Grant applications can describe concrete EDI practices in team composition, training and mentorship, with budget lines for accommodations and community compensation.',
      'Report on EDI commitments in progress and final reports, including what changed and what the team learned.',
    ],
  },
  {
    key: 'general',
    title: 'Sample: Equity in research, an overview',
    authors: 'Chen, M.',
    year: 2021,
    areas: [],
    paragraphs: [
      'Equity, diversity, inclusion and accessibility in research apply at every stage: forming the team, designing the study, analysing data, sharing results and writing grants.',
    ],
  },
]

/** Writes the sample library; returns document ids by key. */
export async function seedSampleLibrary(payload: Payload): Promise<Record<string, number>> {
  const ids: Record<string, number> = {}
  for (const doc of SAMPLE_DOCS) {
    const res = await execSql(
      payload,
      sql`INSERT INTO documents (title, type, status, authors, year, doi, source_url, institution, excluded, exclusion_reason, chunk_count, updated_at, created_at)
          VALUES (${doc.title}, 'pdf', 'embedded', ${doc.authors}, ${doc.year}, ${doc.doi ?? null}, ${doc.url ?? null},
                  ${doc.institution ?? null}, ${doc.excluded ?? false},
                  ${doc.excluded ? 'Sample exclusion' : null}, ${doc.paragraphs.length}, now(), now())
          RETURNING id`,
    )
    const id = Number(res.rows[0]!.id)
    ids[doc.key] = id
    for (const [i, area] of doc.areas.entries())
      await execSql(payload, sql`INSERT INTO documents_areas ("order", parent_id, value) VALUES (${i + 1}, ${id}, ${area})`)
    const chunkIds: number[] = []
    for (const [i, text] of doc.paragraphs.entries()) {
      const c = await execSql(
        payload,
        sql`INSERT INTO chunks (document_id, ordinal, page, heading, text, token_count, updated_at, created_at)
            VALUES (${id}, ${i}, ${i + 1}, ${'Section ' + (i + 1)}, ${text}, ${text.split(' ').length}, now(), now()) RETURNING id`,
      )
      chunkIds.push(Number(c.rows[0]!.id))
    }
    await embedChunks(
      payload,
      doc.title,
      doc.paragraphs.map((text, i) => ({ id: chunkIds[i]!, heading: `Section ${i + 1}`, text })),
    )
  }
  return ids
}

export async function removeSampleLibrary(payload: Payload) {
  await execSql(payload, sql`DELETE FROM documents WHERE title LIKE 'Sample: %'`)
}
