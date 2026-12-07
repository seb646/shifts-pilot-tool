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
| 4 | Literature library | — |
| 5 | AI feedback | — |
| 6 | Admin extras | — |
| 7 | Hardening and test deployment | — |
| 8 | Migration to U of T | — |

## Stack

- **web/**: Next.js 16 (App Router) with Payload 3.94 embedded. Payload provides the admin panel,
  username/password auth, access control and (later) the jobs queue. Participant pages are custom
  Next.js routes in `src/app/(frontend)`.
- **Postgres 17 + pgvector**, through Payload's Postgres adapter. Schema changes are committed
  migrations in `web/src/migrations` (dev "push" mode is off).
- **Object storage**: any S3-compatible service. Locally that's [RustFS](https://rustfs.com),
  because MinIO stopped publishing community Docker images in October 2025.
- **ingest/**: a small Python FastAPI service for text extraction (a stub with a health check until
  Phase 4).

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
| **Researcher** | Read-only: users, signup codes and withdrawal requests (later responses, scores, reports and exports). No audit log. |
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

- **Versions** (`Survey content` in the admin panel): one version is published at a time. Published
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
- **Scoring settings** (admin panel → Survey content → Scoring settings): `scaleMode` *spec*
  (default) or *rescaled* (1 = 0%), and `matrixScoring` *mean* (default: a matrix is one question,
  the mean of its rows) or *perRow*. After saving, click **Recompute all scores**; the
  recompute is recorded in the audit log.
- **Scores** (Survey data → Scores) are written in the same transaction as the submission, one
  document per response, with each section's raw percent, band, the strongest/growth/share
  flags and the item-level detail Phase 5 will use. The list shows a one-line summary such as
  `Team 63.33% Leading · Design 65.71% Leading · …`. Staff only.
- **Results page** (`/results`): after submitting, and on every later sign-in, participants see
  the overview sentences, an "At a glance" table of bands with a decorative five-step meter,
  each area's band, institution resources (from I.1) and Share Your Successes with the TIDE call
  to action when any area is above 60%. Dashed boxes mark where AI feedback goes in Phase 5. It
  renders on the server from stored scores; no percentage reaches the browser.
- **Results page content** (Survey content → Results page content): the U of T / York resource
  blocks per area and the Share Your Successes text, with version history. Seeded from
  `content/results-content.yaml`.

## Layout

```
docker-compose.yml   web, postgres (pgvector), storage (RustFS), ingest
.env.example         every variable, documented
web/                 Next.js + Payload
  src/access/        role helpers used by every collection
  src/collections/   Users, SignupCodes, WithdrawalRequests, AuditLog, Media
    survey/          SurveyVersions, SurveySections, SurveyQuestions, Responses, Answers, Scores
  src/components/    survey renderer (participant) and admin buttons
  src/lib/survey/    scales, condition evaluator, visibility, versions, autosave/submit
  src/lib/scoring/   scoreResponse (pure), summary sentences, storing and recomputing scores
  src/lib/results/   the participant results view (bands and text only)
  src/globals/       Scoring settings, Results page content
  src/hooks/         audit log hooks
  src/lib/           signup and withdrawal logic, rate limiting, session helpers
  src/app/(frontend) participant pages: /, /signup, /login, /survey, /survey/[section], /survey/review, /results, /withdraw
  src/app/(payload)  Payload admin and API (generated; don't edit)
  src/migrations/    committed schema migrations
  src/seed/          first admin, bucket creation, survey loader
  tests/             unit, integration (Vitest) and end-to-end (Playwright)
ingest/              Python text-extraction service (stub until Phase 4)
content/             survey-draft-3.yaml, results-content.yaml (later: prompts)
docs/                notes and runbooks
```
