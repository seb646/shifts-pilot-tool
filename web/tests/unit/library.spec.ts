import { describe, expect, it, vi } from 'vitest'

import { AiError, cohereRequest, EMBED_DIMENSION, embed, embeddingModel, STANDIN_MODEL } from '@/lib/ai'
import { standinEmbed } from '@/lib/ai/standin'
import { CHUNK, chunkBlocks, countTokens, type ExtractedBlock } from '@/lib/library/chunk'
import { authorYearKeys, matchFiles, nameKey } from '@/lib/library/match'
import { classifyTag, type LibraryRow, rowsFromSheet, type Sheet, sourceIdFor } from '@/lib/library/rows'
import { resolveCitation } from '@/lib/rag/retrievalTest'
import { sectionForQuestion } from '@/lib/rag/search'

const MAIN_HEADER = [
  'Item Type', 'Publication Year', 'Author', 'Title', 'Publication Title', 'DOI', 'Url', 'Pages',
  'Num Pages', 'Issue', 'Volume', 'Tag 1', 'Tag 2', 'Tag 3', 'Tag 4', 'File Name', 'Student Name', 'Notes',
]
const mainRow = (o: Partial<Record<(typeof MAIN_HEADER)[number], string | number | null>>) =>
  MAIN_HEADER.map((h) => o[h] ?? null)
const sheet = (rows: (string | number | null)[][], name = 'Sheet1', header = MAIN_HEADER): Sheet => ({
  file: 'library.xlsx',
  sheet: name,
  data: [header, ...rows],
})

describe('spreadsheet rows', () => {
  it('normalizes the area tags written several ways', () => {
    expect(classifyTag(' Research Design & Methodology')).toEqual({ kind: 'area', value: 'design' })
    expect(classifyTag('Research design and methodolgy')).toEqual({ kind: 'area', value: 'design' })
    expect(classifyTag('research team and environment')).toEqual({ kind: 'area', value: 'team' })
    expect(classifyTag('Research Analysis')).toEqual({ kind: 'area', value: 'data' })
    expect(classifyTag('Research dissemination & knowledge translation')).toEqual({ kind: 'area', value: 'dissemination' })
    expect(classifyTag(' Research grant writing & reporting')).toEqual({ kind: 'area', value: 'grants' })
    expect(classifyTag(' TDM')).toEqual({ kind: 'licence', value: 'tdm' })
    expect(classifyTag(' CC-BY')).toEqual({ kind: 'licence', value: 'cc_by' })
    expect(classifyTag('Tool background ')).toEqual({ kind: 'toolBackground' })
    expect(classifyTag('N/A')).toBeNull()
  })

  it('applies the Citation selection rules', () => {
    const rows = rowsFromSheet(
      sheet([
        mainRow({ 'Item Type': 'journalArticle', Title: 'Kept', 'Publication Year': 2020, Author: 'A, B', DOI: '10.1/KEPT', 'Tag 1': 'Open Access', 'Tag 2': ' Research Analysis', 'Tag 3': 'Research team and environment' }),
        mainRow({ 'Item Type': 'journalArticle', Title: 'Removed one', Notes: 'Removed due to publisher restrictions' }),
        mainRow({ 'Item Type': 'journalArticle', Title: 'Removed two', Notes: 'Removed' }),
        mainRow({ 'Item Type': 'journalArticle', Title: 'Dup', Notes: 'DUPLICATE' }),
        mainRow({ 'Item Type': 'journalArticle', Title: 'Background', 'Tag 2': 'Tool background ' }),
        mainRow({ 'Item Type': 'journalArticle', Title: 'Unsure', Notes: 'Not open access?' }),
        mainRow({ 'Item Type': 'webpage', Title: 'A page', Url: 'https://example.org/p' }),
        mainRow({ Title: null }),
      ]),
    )
    expect(rows.map((r) => [r.title, r.decision.action])).toEqual([
      ['Kept', 'import'],
      ['Removed one', 'skip'],
      ['Removed two', 'skip'],
      ['Dup', 'skip'],
      ['Background', 'skip'],
      ['Unsure', 'hold'],
      ['A page', 'import'],
    ])
    expect(rows[0]).toMatchObject({ areas: ['team', 'data'], licence: 'open_access', type: 'pdf', doi: '10.1/kept', sourceId: 'doi:10.1/kept', institution: null })
    expect(rows[6]).toMatchObject({ type: 'web', expectsFile: false })
  })

  it('applies year and author corrections from Notes', () => {
    const [row] = rowsFromSheet(
      sheet([mainRow({ 'Item Type': 'journalArticle', Title: 'T', 'Publication Year': 2026, Author: 'Mi Dahlgaard‐Park, Su', Notes: 'Publishing year error: should be 2025 instead of 2026\nAuthor last name error: should be Dahlgaard‐Park instead of Mi Dahlgaard‐Park' })]),
    )
    expect(row!.year).toBe(2025)
    expect(row!.authors).toBe('Dahlgaard‐Park, Su')
    expect(row!.notes).toContain('Year corrected to 2025.')
  })

  it('reads the policy sheets: institution from the sheet name, saved PDFs expected', () => {
    const rows = [
      ...rowsFromSheet({ file: 'policy.xlsx', sheet: 'U of T', data: [['Page title', 'URL', 'Saved to PDF?', 'Notes'], ['Accommodation guide', 'https://people.utoronto.ca/x/', 'yes', null], ['CRIS Programs', 'https://cris.utoronto.ca/rdf/programs/', 'no', 'list']] }),
      ...rowsFromSheet({ file: 'policy.xlsx', sheet: 'Tri-agency', data: [['Agency', 'Title', 'URL', 'PDF?'], ['NSERC', 'Dimensions Charter', 'https://nserc-crsng.canada.ca/en/edi ', 'yes']] }),
    ]
    expect(rows.map((r) => [r.title, r.type, r.institution, r.expectsFile])).toEqual([
      ['Accommodation guide', 'web', 'uoft', true],
      ['CRIS Programs', 'web', 'uoft', false],
      ['Dimensions Charter', 'web', null, true],
    ])
    expect(rows[2]!.authors).toBe('NSERC')
    expect(rows[2]!.url).toBe('https://nserc-crsng.canada.ca/en/edi')
  })

  it('gives rows a stable source ID', () => {
    expect(sourceIdFor({ doi: '10.1/x', url: 'https://a.org', title: 'T', year: 2020 })).toBe('doi:10.1/x')
    expect(sourceIdFor({ doi: null, url: 'https://A.org/page/', title: 'T', year: 2020 })).toBe('url:a.org/page')
    expect(sourceIdFor({ doi: null, url: null, title: 'Équité & Inclusion!', year: 2020 })).toBe('title:equite-inclusion-2020')
  })
})

describe('matching rows to files', () => {
  const row = (o: Partial<LibraryRow>): LibraryRow => ({
    origin: o.title ?? 'row', sourceId: o.title ?? 'x', type: 'pdf', itemType: null, title: 'T', authors: null,
    year: null, publication: null, doi: null, url: null, fileName: null, expectsFile: true, areas: [],
    licence: null, institution: null, listedAs: null, notes: [], decision: { action: 'import' }, ...o,
  })

  it('builds author–year keys like the team’s file names', () => {
    expect(authorYearKeys({ authors: 'Bauer, Greta', year: 2014 })).toContain('bauer 2014')
    expect(authorYearKeys({ authors: 'Bauer, G; Scheim, A', year: 2019 })[0]).toBe('bauer and scheim 2019')
    expect(authorYearKeys({ authors: 'Abrams, J; Tabaac, A; Jung, S', year: 2020 })).toEqual(['abrams et al 2020'])
    expect(nameKey('Czabanowska & Rodriguez Feria 2024.pdf')).toBe('czabanowska and rodriguez feria 2024')
    expect(nameKey('Núñez et al 2020.pdf')).toBe('nunez et al 2020')
  })

  it('matches by file name, author and year, suffix, year one off and title, one file per row', () => {
    const files = [
      'Abrams et al 2020.pdf', 'Bauer and Scheim 2019.pdf', 'Mahendran et al 2022a.pdf',
      'Crosschild et al 2025.pdf', 'Smith et al 2025b.pdf', 'Webpages/U of T/Employee Accommodation.pdf',
      'Webpages/U of T/Accommodation Guidelines for Employees with Disabilities – University HR.pdf', 'Orphan 2001.pdf',
    ]
    const rows = [
      row({ title: 'A', authors: 'Abrams, J; Tabaac, A; Jung, S', year: 2020 }),
      row({ title: 'B', authors: 'Bauer, G; Scheim, A', year: 2019 }),
      row({ title: 'C', authors: 'Mahendran, M; Lizotte, D; Bauer, G', year: 2022 }),
      row({ title: 'D', authors: 'Crosschild, C; Varcoe, C; Brown, H', year: 2026, fileName: 'Crosschild et al 2026.pdf' }),
      row({ title: 'E', authors: 'Smith, E; Akroyd, C; Barnes, R', year: 2025, listedAs: 'Smith et al 2025b' }),
      row({ title: 'Accommodation guide for employees', type: 'web', url: 'https://people.utoronto.ca/inclusion/accommodation/accommodation-guidelines-for-employees-with-disabilities/' }),
      row({ title: 'Employment Related Accommodation', type: 'web', url: 'https://uthrprod.service-now.com/esc?id=kb' }),
      row({ title: 'F', authors: 'Missing, M', year: 2024 }),
      row({ title: 'G', authors: 'Abrams, J; Other, X; Third, Y', year: 2020, decision: { action: 'skip', reason: 'x' } }),
    ]
    const m = matchFiles(rows, files)
    const got = rows.map((r) => [r.title, m.get(r)!.file, m.get(r)!.how])
    expect(got).toEqual([
      ['A', 'Abrams et al 2020.pdf', 'authorYear'],
      ['B', 'Bauer and Scheim 2019.pdf', 'authorYear'],
      ['C', 'Mahendran et al 2022a.pdf', 'authorYear'],
      ['D', 'Crosschild et al 2025.pdf', 'nearYear'],
      ['E', 'Smith et al 2025b.pdf', 'listedAs'],
      ['Accommodation guide for employees', 'Webpages/U of T/Accommodation Guidelines for Employees with Disabilities – University HR.pdf', 'title'],
      ['Employment Related Accommodation', 'Webpages/U of T/Employee Accommodation.pdf', 'title'],
      ['F', null, null],
      ['G', null, null],
    ])
    expect(m.get(rows[7]!)!.problem).toBe('No matching PDF found.')
  })

  it('reports ambiguity instead of guessing', () => {
    const r = row({ title: 'X', authors: 'Lee, A; B, C; D, E', year: 2021 })
    const m = matchFiles([r], ['Lee et al 2021a.pdf', 'Lee et al 2021b.pdf'])
    expect(m.get(r)!.file).toBeNull()
    expect(m.get(r)!.problem).toMatch(/Several files fit/)
  })
})

describe('chunking', () => {
  const sentence = (i: number) => `Sentence ${i} describes how inclusive teams recruit and support trainees well. `
  const para = (from: number, n: number) => Array.from({ length: n }, (_, i) => sentence(from + i)).join('')

  it('keeps chunks inside sections, within the token range, with overlap', () => {
    const blocks: ExtractedBlock[] = [
      ...Array.from({ length: 12 }, (_, i) => ({ text: para(i * 10, 10), page: 1 + Math.floor(i / 4), heading: 'Methods' })),
      ...Array.from({ length: 6 }, (_, i) => ({ text: para(500 + i * 10, 10), page: 4, heading: 'Results' })),
    ]
    const chunks = chunkBlocks(blocks)
    expect(chunks.length).toBeGreaterThan(3)
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(CHUNK.max)
    for (const c of chunks.slice(0, -1)) expect(c.tokenCount).toBeGreaterThanOrEqual(CHUNK.min)
    expect(chunks.every((c) => c.heading === 'Methods' || c.heading === 'Results')).toBe(true)
    // No chunk mixes the two sections.
    expect(chunks.some((c) => c.text.includes('Sentence 119') && c.text.includes('Sentence 500'))).toBe(false)
    // Neighbouring chunks in a section share some text.
    const [a, b] = chunks
    const tail = a!.text.split('. ').slice(-2, -1)[0]!
    expect(b!.text).toContain(tail)
    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i))
    expect(chunks[0]!.page).toBe(1)
    expect(chunks.at(-1)!.pageEnd).toBe(4)
  })

  it('folds tiny sections into the next one and splits over-long blocks', () => {
    const chunks = chunkBlocks([
      { text: 'Short intro.', page: 1, heading: 'Abstract' },
      { text: para(0, 120), page: 2, heading: 'Body' },
    ])
    expect(chunks[0]!.text.startsWith('Abstract')).toBe(true)
    expect(chunks.every((c) => c.tokenCount <= CHUNK.max)).toBe(true)
    expect(chunks.length).toBeGreaterThan(1)
    const noStops = chunkBlocks([{ text: 'word '.repeat(2000), page: 1, heading: null }])
    expect(noStops.every((c) => c.tokenCount <= CHUNK.max)).toBe(true)
    expect(countTokens('one two three')).toBe(5)
  })
})

describe('embeddings', () => {
  it('uses stand-in embeddings without a key', async () => {
    vi.stubEnv('COHERE_API_KEY', '')
    expect(embeddingModel()).toBe(STANDIN_MODEL)
    const { vectors } = await embed(['inclusive hiring practices', 'inclusive hiring practice'], 'document')
    expect(vectors[0]).toHaveLength(EMBED_DIMENSION)
    expect(Math.hypot(...vectors[0]!)).toBeCloseTo(1, 5)
    const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0)
    const other = standinEmbed('ocean temperature measurements', EMBED_DIMENSION)
    expect(cos(vectors[0]!, vectors[1]!)).toBeGreaterThan(cos(vectors[0]!, other))
    vi.unstubAllEnvs()
  })

  it('calls Cohere in batches of 96 with the right input type and size', async () => {
    vi.stubEnv('COHERE_API_KEY', 'test-key')
    vi.stubEnv('COHERE_EMBED_MODEL', 'embed-v4.0')
    const bodies: { texts: string[]; input_type: string; output_dimension?: number; model: string }[] = []
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body))
      bodies.push(body)
      return Response.json({ embeddings: { float: body.texts.map(() => new Array(EMBED_DIMENSION).fill(0.01)) } })
    }) as unknown as typeof fetch
    const texts = Array.from({ length: 200 }, (_, i) => `text ${i}`)
    const { model, vectors } = await embed(texts, 'query', { fetchImpl })
    expect(model).toBe('embed-v4.0')
    expect(vectors).toHaveLength(200)
    expect(bodies.map((b) => b.texts.length)).toEqual([96, 96, 8])
    expect(bodies[0]).toMatchObject({ input_type: 'search_query', output_dimension: 1024, model: 'embed-v4.0' })
    vi.unstubAllEnvs()
  })

  it('retries rate limits and stops on a bad key', async () => {
    vi.stubEnv('COHERE_API_KEY', 'test-key')
    vi.useFakeTimers()
    let calls = 0
    const flaky = (async () => {
      calls++
      return calls < 3
        ? new Response('{}', { status: 429, headers: { 'retry-after': '1' } })
        : Response.json({ ok: true })
    }) as unknown as typeof fetch
    const pending = cohereRequest('/v2/embed', {}, { fetchImpl: flaky })
    await vi.runAllTimersAsync()
    await expect(pending).resolves.toEqual({ ok: true })
    expect(calls).toBe(3)
    vi.useRealTimers()

    const denied = (async () => new Response('{"message":"invalid api token"}', { status: 401 })) as unknown as typeof fetch
    await expect(cohereRequest('/v2/embed', {}, { fetchImpl: denied })).rejects.toBeInstanceOf(AiError)
    vi.unstubAllEnvs()
  })
})

describe('retrieval helpers', () => {
  const docs = [
    { id: 1, title: 'Accessibility, Disability, and Inclusive Instrument Design', authors: 'Miller, A.', year: 2025, filename: 'Miller 2025.pdf' },
    { id: 2, title: 'Hearing access in labs', authors: 'Listman, J; Kurz, K; Other, O', year: 2024, filename: null },
    { id: 3, title: 'Individual Development Plans', authors: 'CIHR', year: null, filename: 'IDP form.pdf' },
    { id: 4, title: 'Other', authors: 'Michalak, Russell; Satinover, Alice', year: 2026, filename: null },
  ]
  it('resolves Draft 3 citation labels to library documents', () => {
    expect(resolveCitation('Miller 2025', docs).map((d) => d.id)).toEqual([1])
    expect(resolveCitation('Listman et al. 2024', docs).map((d) => d.id)).toEqual([2])
    expect(resolveCitation('Michalak and Satinover 2026', docs).map((d) => d.id)).toEqual([4])
    expect(resolveCitation('CIHR IDP', docs).map((d) => d.id)).toEqual([3])
    expect(resolveCitation('CNIB', docs)).toEqual([])
  })

  it('maps question keys to their area', () => {
    expect(sectionForQuestion('II.3')).toBe('team')
    expect(sectionForQuestion('III.7')).toBe('design')
    expect(sectionForQuestion('vi.2')).toBe('grants')
    expect(sectionForQuestion('I.1')).toBeUndefined()
  })
})
