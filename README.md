# SHIFTS Tool

A self-assessment survey for researchers on equity, diversity, inclusion and accessibility (EDIA)
in their research practice, built for the SHIFTS Project (University of Toronto, TIDE). Participants
take the survey and get a results page with section bands and AI-generated feedback grounded in a
curated literature library.

The full build plan lives in the **SHIFTS Tool — Build Plan** doc. This repo follows its phases.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: stack, accounts, roles, signup codes, withdrawal requests, audit log | **Done** |
| 2 | Survey engine: versioned Draft 3 survey, display logic, autosave, review and submit | **Done** |
| 3 | Scoring and results: tested scoring module, stored scores, results page, Institutional design | **Done** |
| 4 | Literature library: extraction service, import, chunking, embeddings, search | **Done** (stand-in embeddings until the Cohere key is added) |
| 5 | AI feedback: retrieval, rerank, cited goals and summaries, stored reports, admin inspector | **Done** (stand-in generation until the Cohere key is added; model choice after the team's review) |
| 6 | Admin extras | — |
| 7 | Hardening and test deployment | — |
| 8 | Migration to U of T | — |

## Stack

- **web/**: Next.js 16 (App Router) with Payload 3.94 embedded. Payload provides the admin panel,
  username/password auth, access control and the jobs queue that processes library documents. Participant pages are custom
  Next.js routes in `src/app/(frontend)`.
- **Postgres 17 + pgvector**, through Payload's Postgres adapter. Schema changes are committed
  migrations in `web/src/migrations` (dev "push" mode is off).
- **Object storage**: any S3-compatible service. Locally that's [RustFS](https://rustfs.com),
  because MinIO stopped publishing community Docker images in October 2025.
- **ingest/**: a small Python FastAPI service that extracts clean text from PDFs and web pages
  (pdfminer.six, Tesseract OCR for scanned pages, trafilatura for web pages).
- **Cohere** for embeddings, reranking and generation, called only from `web/src/lib/ai/`.
  Without a key, stand-ins keep everything working for development and tests.

Everything is configured through environment variables, so the same containers run on the test
server and on U of T infrastructure.

## Quick start (Docker)

You need Docker Desktop or OrbStack.

```sh
cp .env.example .env
# Fill in PAYLOAD_SECRET, SEED_ADMIN_PASSWORD, POSTGRES_PASSWORD, STORAGE_SECRET_KEY, INGEST_TOKEN.
# openssl rand -hex 32 makes a good secret.
docker compose up
```

The first start installs dependencies, runs migrations, creates the storage bucket and the first
admin, then starts the dev server:

- Participant site: <http://localhost:3000>
- Admin panel: <http://localhost:3000/admin> (sign in with `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`)
- Storage console: <http://localhost:9001>

To reset everything: `docker compose down -v`.

## Developing on your machine

Running the app outside Docker is faster for day-to-day work and needed for the test suites. Start
just the services, then run the app with pnpm (Node 22+, pnpm 10):

```sh
docker compose up -d postgres storage
cd web
cp ../.env.example .env   # then set DATABASE_URL, S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY to localhost values
pnpm install
pnpm run bootstrap        # migrate + bucket + seed admin
pnpm dev
```

### Scripts (in `web/`)

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server on port 3000 |
| `pnpm run bootstrap` | `migrate`, `bucket`, `seed`, `seed:survey` and `seed:results` in one go |
| `pnpm migrate` | Apply pending migrations |
| `pnpm migrate:create <name>` | Generate a migration after changing collections |
| `pnpm seed` | Create the first admin from `SEED_ADMIN_*` (skips if it exists) |
| `pnpm seed:survey [file.yaml]` | Load survey content from `content/` as a new version (skips if the label exists; publishes if none is published) |
| `pnpm seed:results [--force]` | Load `content/results-content.yaml` into the Results page content global (skips if already set) |
| `pnpm library:import --sheet <xlsx> [--sheet …] --files <folder> [--dry-run]` | Import the literature library from the spreadsheet(s) and a folder of PDFs; writes `docs/library-import.md` |
| `pnpm library:work [--concurrency 2] [--retry-failed]` | Process queued library documents until none are left |
| `pnpm library:embed` | Embed every chunk not yet embedded with the current model (run after adding the Cohere key) |
| `pnpm library:report` | Write `docs/library-status.md`: counts, failures with reasons, exclusions, OCR'd documents |
| `pnpm library:export [--out library-export]` | Export the processed library (documents, chunks with vectors, PDFs) to a folder |
| `pnpm library:restore --from <folder> [--skip-existing] [--allow-model-change]` | Restore an export into another installation, with no parsing or embedding |
| `pnpm library:retrieval-test` | Check retrieval against Draft 3's citations; writes `docs/retrieval-test.md` |
| `pnpm feedback:regenerate [--response <id>] [--keep]` | Regenerate one report now (default: the latest submitted response) and write it with every passage it was given to `docs/report-<id>.md` (not committed) |
| `pnpm feedback:review-set [--models a,b] [--profiles x,y]` | Generate reports for six made-up profiles with each model (default Command A and Command R) for the team's review; writes `docs/review-set.md` |
| `pnpm generate:types` | Regenerate `src/payload-types.ts` after changing collections |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm test:unit` | Pure unit tests (no database) |
| `pnpm test:int` | Integration tests against the Postgres in `DATABASE_URL` |
| `pnpm test:e2e` | Playwright tests, including axe accessibility checks (starts `pnpm dev`) |

After changing a collection: `pnpm generate:types`, then `pnpm migrate:create <name>`, then commit
both the migration and the types.

## Roles and accounts

| Role | Can do |
| --- | --- |
| **Admin** | Everything in the admin panel. |
| **Researcher** | Read-only: users, signup codes, withdrawal requests, responses, scores, feedback reports and the literature library (later exports). No audit log. |
| **Participant** | Sign up with a code, sign in, take the survey, withdraw. Can read only their own account and can't open `/admin`. |

- **Signup codes** are case-insensitive, with an optional cohort, expiry and use limit, and an
  on/off switch. Claiming a code and creating the account happen in one transaction; the limit
  holds even when a whole room signs up at once.
- **Usernames** are stored in lower case. No email is collected, so a forgotten password is reset by
  an admin.
- **Rate limits**: per IP and per username for sign-in, and per IP and per code for signup, plus
  Payload's lockout after 5 failed sign-ins (15 minutes; admins can unlock). The limiter is in
  memory, which is fine for one app container.
- **Withdrawal** files a request for admins, marks the account `withdrawal_requested` and locks the
  survey. Removing the data is built in Phase 6.
- **Audit log**: every create, update and delete on users, signup codes and withdrawal requests is
  recorded with who did it and which fields changed (never values of password fields).

## The survey

Survey content is data, not code. Draft 3 lives in `content/survey-draft-3.yaml` (questions, matrix
rows, scales, display conditions and citations) and is loaded into a **survey version**.

- **Versions** (**Survey → Survey versions** in the admin panel): one version is published at a time. Published
  and archived versions are locked. To change the survey, open a version, click **Duplicate as
  draft**, edit the draft's sections and questions, then click **Publish**. Publishing checks the
  draft (unknown keys, conditions pointing at later questions, missing scales) and archives the old
  version. Participants who already started keep the version they started on.
- **Archive, don't delete**: questions and matrix rows that have answers can't be deleted; tick
  *Archived* to hide them.
- **Display conditions** are JSON rules: `{"question":"I.3","in":["yes","unsure"]}`,
  `{"question":"I.2","includes":"medicine"}`, or `{"any":[…]}` / `{"all":[…]}`. One evaluator
  (`src/lib/survey/conditions.ts`) runs in the browser and on the server. "Display if Yes" in Draft 3
  means Yes **or Unsure**.
- **Participants** see the preamble and data notice, then one section per page with a progress
  list, Back/Next, autosave (about half a second after each answer) and a review page. Signing back
  in resumes on the section they were on. Submit checks every visible question is answered, deletes
  answers to questions that are now hidden, locks the response and copies I.1 to the account's
  institution.
- **Reset response** (on a response in the admin panel) deletes its answers so the participant
  starts again on the current published version. It's recorded in the audit log.

## Scoring and results

Scoring is plain, tested code in `src/lib/scoring/` (`scoreResponse(survey, answers, settings)`);
the AI never computes scores.

- **Rules**: ratings score 1–5, Unsure and Not applicable are left out, section percent =
  sum ÷ (5 × scored questions). Bands: ≤20 Beginning, ≤40 Emerging, ≤60 Progressing, ≤80 Leading,
  above 80 Transforming. Only likert and matrix questions the participant could see, in sections
  marked *scored*, count. A section with nothing to score is **Not assessed**.
- **Scoring settings** (admin panel → Survey → Scoring settings): `scaleMode` *spec*
  (default) or *rescaled* (1 = 0%), and `matrixScoring` *mean* (default: a matrix is one question,
  the mean of its rows) or *perRow*. After saving, click **Recompute all scores**; the
  recompute is recorded in the audit log.
- **Scores** (Records → Scores) are written in the same transaction as the submission, one
  document per response, with each section's raw percent, band, the strongest/growth/share
  flags and the item-level detail Phase 5 will use. The list shows a one-line summary such as
  `Team 63.33% Leading · Design 65.71% Leading · …`. Staff only.
- **Results page** (`/results`): after submitting, and on every later sign-in, participants see
  the overview sentences, an "At a glance" table of bands with a decorative five-step meter,
  each area's band, institution resources (from I.1) and Share Your Successes with the TIDE call
  to action when any area is above 60%, with the AI feedback (see below) once it's ready. It
  renders on the server from stored scores; no percentage reaches the browser.
- **Results page content** (Survey → Results page content): the U of T / York resource
  blocks per area and the Share Your Successes text, with version history. Seeded from
  `content/results-content.yaml`.

## Admin panel

Payload's admin, themed to the Institutional design (the *SHIFTS Tool — Design Directions*
canvas, Admin page): navy sidebar with the SHIFTS mark, TIDE colours, Montserrat and Nunito
Sans (self-hosted), status pills in lists, light theme only.

- **Dashboard** (`/admin`): participants and cohorts, submitted and in-progress responses, open
  withdrawal requests, a "Needs attention" list (open withdrawals, failed library documents,
  signup codes expiring within 7 days), recent activity from the audit log (admins only) and the
  library's processing status.
- **Sidebar groups**: Pilot (responses, signup codes, accounts, withdrawal requests), Survey
  (versions, sections, questions, scoring settings, results page content), Literature library,
  Records (scores, answers, audit log, media). Open withdrawal requests show as a magenta count
  next to Withdrawal requests, and the bottom of the sidebar says who is signed in, with Log out.
- **Sidebar on laptops**: Payload starts its sidebar closed on screens 1440 px wide or narrower.
  The admin opens it on load on anything wider than 1024 px, as in the mockups; if you close it
  (the button at its top right), it stays closed in that browser tab. While it's open Payload's
  top bar is hidden; it comes back when the sidebar is closed, with the button to reopen it.
- **Page heads** follow the mockups: 28 px title, description under it, buttons on the right
  (Create New in navy). Lists have 15 px rows, a dash for empty values and short dates.
  Signup codes show *Active*, *Expires soon* (within 7 days), *Expired*, *Used up* or *Off*.
- The theme is `src/app/(payload)/custom.scss` and `src/components/admin/` (Dashboard, Brand,
  StatusPill, Cells, NavDashboardLink, NavFooter, NavEnhancer, AdminFonts). Response viewer, exports and withdrawal processing
  screens from the canvas come in Phase 6.

## Literature library

About 350 documents (articles as PDFs, plus Tri-Agency and U of T pages saved as PDFs) that AI
feedback retrieves from and cites. Admin panel → **Literature library**.

- **Documents** have a status: *pending* → *parsed* (text extracted and chunked) → *embedded*,
  or *failed* with a reason. The list header shows counts that filter the list. On a document,
  **Retry processing** runs it again; **Re-fetch page** downloads a web page again. Deleting a
  document deletes its chunks. Uploading a file that's already in the library is refused, and a
  different file with the same text fails as a duplicate.
- **Processing** runs in the app server's job queue (every 10 seconds, two documents at a time):
  the PDF goes to the ingest service, which returns cleaned text blocks with page numbers and
  section headings. It reads multi-column pages in column order, removes running headers and
  footers, page numbers, reference lists (with or without a heading), acknowledgements, funding
  and competing-interest statements, and journal boilerplate, and OCRs pages without a text layer.
  The app splits the text into section-aware chunks of about 400–800 tokens with ~15% overlap and
  embeds each chunk (with its document title and heading) into a `vector(1024)` column with an
  HNSW index.
- **Import** (first load and bulk updates): `pnpm library:import` (below), or the **Import from
  spreadsheet** page in the admin panel for smaller batches (spreadsheet plus a zip of PDFs, up to
  300 MB, with a preview). Rows are matched to PDFs by the File Name column, a "listed as …" note,
  the file name in the URL, author and year ("Bauer and Scheim 2019", also with the year one
  off), or title words for saved web pages; weaker matches are listed for checking. The
  spreadsheet rules from the build plan are applied: Removed, DUPLICATE, "Removed due to
  publisher restrictions" and *Tool background* rows are skipped; "Not open access?" rows are
  imported but **excluded** from feedback until someone checks them; area tags are normalized to
  the five areas; notes correcting a year or first author are applied. Documents from the **U of
  T** sheet are marked as U of T policy, retrieved only for U of T participants. Importing again
  updates documents instead of duplicating them.
- **Search** (`src/lib/rag/search.ts`, for Phase 5): `search(payload, query, { sectionKey,
  questionKey, institution, limit })` searches documents tagged to the area first and widens to
  the whole library when fewer than `limit` passages pass the relevance threshold
  (`RAG_MIN_SIMILARITY`). It never returns excluded documents or another institution's policy.
- **Embeddings**: `COHERE_API_KEY` empty → stand-in embeddings (`stand-in-hash-v1`, word matching
  only), so everything runs before the key arrives. Each chunk records its model; after adding
  the key, `pnpm library:embed` re-embeds whatever isn't on the current model, and search only
  uses chunks embedded with the current model.

### First full load

With the stack running (`docker compose up`; the library folder is mounted at `/library`):

```sh
docker compose exec web pnpm library:import \
  --sheet "/library/2026-11-05 RAG Library.xlsx" --sheet "/library/Document Library for RAG.xlsx" \
  --files /library
docker compose exec web pnpm library:work          # or let the app's queue work through it
docker compose exec web pnpm library:report        # docs/library-status.md: failures for the team
```

Once the Cohere key is in `.env` (restart the web container to pick it up):

```sh
docker compose exec web pnpm library:embed           # re-embeds every chunk with embed-v4.0
docker compose exec web pnpm library:retrieval-test  # docs/retrieval-test.md
```

A trial key works for spot checks; the full embed is ~6,000 chunks in batches of 96, so a
production key avoids waiting on rate limits.

### Moving the library to another server

Parsing and embedding happen once. To set up the test server or U of T, move the processed
library instead of loading it again:

```sh
# On the machine that has it (in Docker, this lands in web/library-export on the host):
docker compose exec web pnpm library:export --out library-export
# Copy web/library-export to the new server (about 425 MB, mostly PDFs), then there,
# after the stack is up and migrated, with it in web/library-export:
docker compose exec web pnpm library:restore --from library-export
```

The restore puts the PDFs in the new server's own storage and the chunks and vectors straight
into its database; nothing is queued. The whole library restores in about a minute. It refuses
a library that already has documents (`--skip-existing` adds only what's missing) and an export
embedded with a different model than the server uses (set the same `COHERE_EMBED_MODEL` and a
Cohere key; `--allow-model-change` restores anyway, then run `pnpm library:embed`). Test users
and responses aren't part of the export. The folder holds the copyrighted PDFs: don't commit
it or share it beyond the servers.

## AI feedback

Each submitted response gets one feedback report, generated in the background and stored, so
the results page never waits on Cohere and shows the same report at every sign-in.

- **What it writes** (Scoring and Feedback Format): for each assessed area, a short strengths
  paragraph and a growth paragraph (opening with the format's wording) that explains what the
  literature says about the practices that matter most, naming its sources ("Evans et al.
  (2024) describe…"), and a goal for the next six months and a longer-term goal, each with a
  rationale from the cited sources; and two or three extra strategies for each area chosen in VII.1, including
  an area that wasn't assessed. Bands, rankings, resources and Share Your Successes stay
  code-rendered.
- **How**: the stored scores pick each area's practices (growth items rated 1–3, lowest first,
  or "stretch" toward leading when everything is 4+; strength items rated 3+). The library is
  searched per practice (area first, then the whole library), Draft 3's own sources for those
  practices are added, and Cohere Rerank orders the candidates. Each call gets up to 8 passages:
  above a minimum rerank score, at most 2 per document, with a small penalty for documents
  another area already uses. One generation call per area (3 at a time), then one per priority
  area. Each returns JSON text in which every sentence that draws on a passage ends with its id
  ("…heterogeneity [P2]."); the app stores those as chunk references and shows the reference
  number at that point in the sentence.
- **Checks**: every citation must be a supplied passage; every goal and strategy needs one, goals
  need a rationale, the growth paragraph must cite when there are passages, and a sentence that
  names a source must cite it in that same sentence.
  A failing reply is retried once with the problems listed; after that, invalid items are
  dropped (and recorded), never shown uncited. A goal with no passage above the threshold isn't
  written.
- **What Cohere receives**: practice texts and labels, the answer chosen, bands, area names and
  library passages. No usernames, account or response ids.
- **Results page**: the goals table near the top gives each area's two goals, each with its
  reasoning; each area section has the strengths and growth paragraphs. Code-rendered parts appear at once; "preparing your written feedback" shows
  while the job runs and the page updates itself when it's ready (usually under a minute).
  Citations are numbered across the page and link to a reference list (DOI or URL; PDFs are
  never served). If generation fails, the participant sees their results and a **Try again**
  button (three tries); the report is also retryable from the admin panel.
- **Admin panel** → **Records → Reports**: each report as the participant sees it, then every
  call with the passages it was given (rerank score, how it was found), retries and drops.
  **Regenerate** (admins) writes it again with the current prompt, model and library.
- **Prompts** are files: `content/prompts/area.v4.md` and `priority.v4.md` (v3 kept so its
  reports can be regenerated as they were; v1 and v2 for reference only: they ask for an older
  output format). From v4, the strengths and growth paragraphs each cite 2–5 different works
  and each goal at least 2 (fewer only when fewer relevant works were found). To change one,
  copy it to `.v5.md`, edit, and set `FEEDBACK_PROMPT_VERSION=v5`;
  each report records its version. `pnpm feedback:regenerate` shows the result with its passages.
- **Models** come from environment variables (`COHERE_CHAT_MODEL`, default Command A;
  `COHERE_RERANK_MODEL`, default `rerank-v5.0-fast`). `pnpm feedback:review-set` generates the
  same profiles with Command A and Command R for the team to compare.
- **Without a Cohere key**, stand-in rerank and generation produce clearly labelled placeholder
  text with valid citations, so everything runs in development and CI.

## Layout

```
docker-compose.yml   web, postgres (pgvector), storage (RustFS), ingest
.env.example         every variable, documented
web/                 Next.js + Payload
  src/access/        role helpers used by every collection
  src/collections/   Users, SignupCodes, WithdrawalRequests, AuditLog, Media
    survey/          SurveyVersions, SurveySections, SurveyQuestions, Responses, Answers, Scores, Reports
    library/         Documents (uploads + metadata + status), Chunks
  src/components/    survey renderer (participant) and admin buttons
  src/lib/survey/    scales, condition evaluator, visibility, versions, autosave/submit
  src/lib/scoring/   scoreResponse (pure), summary sentences, storing and recomputing scores
  src/lib/results/   the participant results view (bands and text only)
  src/lib/ai/        the only Cohere client (embed, rerank, generate) and stand-ins for all three
  src/lib/feedback/  report generation: retrieval, selection, prompts, validation, storage, rendering
  src/lib/library/   spreadsheet rules, file matching, chunking, import, ingestion pipeline
  src/lib/rag/       chunk storage (pgvector), search, retrieval test
  src/jobs/          job queue tasks (ingestDocument, generateReport)
  src/scripts/       library and feedback review-set CLI scripts
  src/globals/       Scoring settings, Results page content
  src/hooks/         audit log hooks
  src/lib/           signup and withdrawal logic, rate limiting, session helpers
  src/app/(frontend) participant pages: /, /signup, /login, /survey, /survey/[section], /survey/review, /results, /withdraw
  src/app/(payload)  Payload admin and API (generated; don't edit)
  src/migrations/    committed schema migrations
  src/seed/          first admin, bucket creation, survey loader
  tests/             unit, integration (Vitest) and end-to-end (Playwright)
ingest/              Python text-extraction service: POST /extract/pdf, POST /extract/url
  documents/         the library spreadsheets and PDFs (not committed; copyrighted)
content/             survey-draft-3.yaml, results-content.yaml, prompts/ (feedback prompts, versioned)
docs/                decisions, library import and status reports, retrieval test, review set
```
