# Docs

- `development.md`: developer guide (stack, setup, scripts, how each part works).
- **Build plan**: the *SHIFTS Tool — Build Plan* doc (main tab plus per-phase details). Start each
  coding session from the main tab and the section for the phase being built.
- `runbook.md` (Phase 7): deploy, update, backup, restore, rotate secrets, create the first admin.
- `export-columns.md` (Phase 6): CSV export column dictionary.
- `library-import.md`, `library-status.md`, `retrieval-test.md`: reports written by the library
  scripts (`pnpm library:import`, `library:report`, `library:retrieval-test`).

## Decisions made in Phase 1

- **Object storage**: RustFS replaces MinIO in the local stack (MinIO community images were
  withdrawn in October 2025). The app talks to plain S3 via `S3_*` variables.
- **pgvector** is enabled in the first migration, so every environment has it before Phase 4.
- **Usernames** are lower-cased on save; Payload lower-cases them on login too.
- **Password minimum**: 10 characters for participants, 12 for the seeded admin.
- **Signup** claims the code with one conditional `UPDATE … RETURNING` inside the same transaction
  that creates the user, so concurrent signups can't exceed `maxUses`.
- **Rate limits** are in memory (single container). Move to Postgres if the app is ever replicated.
- **API clients** must authenticate with `Authorization: JWT <token>`; Payload's CSRF check ignores
  cookies on requests without a matching Origin.

## Decisions made in Phase 2

- **Matrix rows are an array on the question**, not a separate QuestionItems collection: admins
  edit and drag-reorder rows on the question page. Each row has a stable `key` (b, c, …), its own
  display condition, citations and an Archived flag. Answers store `answerKey` = `II.3.b`.
- **Subsections** (the Social Science / Medicine / Engineering groups in III) are an array on the
  section, each with a condition; questions name their subsection by key.
- **Questions have a short `label`** ("Recruitment") split from the prompt, used in bold on the page
  and in review, validation and (later) feedback.
- **Matrix layout**: the team asked for options across the top and rows down the side. On screens
  60rem and wider that's what renders; each row is its own labelled `radiogroup`, so screen readers
  hear the row with every choice. Narrower screens stack each row's choices. The heading row isn't
  sticky, because it covered focused rows (WCAG 2.2 "focus not obscured").
- **Citations** sit behind a native "Sources" toggle per question (the team's Draft 3 comment).
  Row-level citations (e.g. in II.9) are listed in the same toggle, prefixed by the row's topic.
  Inline citations in the draft text (II.7d, V.6) were moved into citation fields.
- **VII.1 is optional** (participants may want no extra advice); every other visible question and
  row is required. Option values are the scored section keys, for Phase 5.
- **Hidden answers** are kept while a response is in progress (so flipping an intake answer back
  doesn't lose work) and deleted on submit.
- **Deletes cascade in the database**: deleting a response deletes its answers; deleting a user
  deletes their response. Phase 6 decides whether withdrawal deletes or anonymizes.
- **Autosave** uses a debounced server action with a SQL upsert on a unique
  `(response_id, answer_key)` index. Save errors appear as an alert with a retry button; the
  visual "Saving…/All answers saved" status isn't a live region, to avoid an announcement after
  every click.
- **Content location**: `content/` is mounted into the web container at `/content`
  (`CONTENT_DIR`). The production image (Phase 7) doesn't include it; seed there by running the
  loader against the mounted folder or from a dev machine.

## Decisions made in Phase 3

- **Scores are one document per response** with a `sections` array, rather than one row per
  section as in the plan's data model. Same data, replaced atomically on recompute, and easier to
  read in the admin panel. Deleting or resetting a response deletes its scores (database cascade).
- **Scores are written inside the submit transaction** (not an `afterChange` hook, because submit
  locks the response with a conditional SQL update that hooks don't see). A response submitted
  before Phase 3 is scored the first time its results page opens.
- **Percentages are rounded to 2 decimals before banding and ranking**, so 3 of 15 points is
  exactly 20% (Beginning), not 20.000000000000004%.
- **Consistent across areas** needs two or more assessed areas in one band. When it applies, the
  strongest and growth lists are empty and only the consistency message shows.
- **Growth areas never include a strongest area.** With two assessed areas, one is strongest and
  the other is the growth area; ties at the second-lowest score include every tied area.
- **Share Your Successes** uses "above 60%" (the template's 61% or higher, with fractional
  percents) and names the highest such area(s).
- **Within-section strengths**: up to 3 items scoring 3+, highest first, survey order on ties.
  **Growth items**: every item scoring 1–3, lowest first; if none, the lowest-scoring items with
  `growthMode: "stretch"` (frame as moving from consistent to leading).
- **The band chart is a table**: one row per area with the band in text and a decorative
  five-segment SVG meter (hidden from screen readers). That is the chart and its text
  equivalent in one, so screen-reader users don't hear the results twice.
- **VII.1 priorities** are shown as "Priority" tags and a sentence, always in survey order.
- **Design**: participant pages now use the Institutional direction (TIDE colours, Montserrat and
  Nunito Sans, self-hosted through `@fontsource-variable` so no request goes to Google). The
  survey has a progress sidebar; ratings are chips. Wording that tests and participants rely on
  ("Sign in", "Next section") was kept rather than the canvas's "Log in".
- **Left for later phases**: AI feedback, goals table and references (Phase 5, dashed
  placeholders for now); the themed admin panel and custom admin screens (Phase 6); the TIDE logo
  file (the footer shows a text mark until we have the artwork).

## Decisions made in Phase 4

- **PDF parsing uses pdfminer.six** (MIT licence), with our own layout handling, rather than
  PyMuPDF, which is faster but AGPL-licensed. The whole library extracts in about 30 CPU-minutes.
  Tesseract OCRs pages without a text layer, including JSTOR scans whose only text is the
  download stamp.
- **The app sends file bytes to the ingest service**, not storage keys, so the ingest container
  has no storage credentials (one less secret, and it can't read other files in the bucket).
- **Cleaning rules** (tuned on the library): running headers and footers are lines repeated in
  the page margins on 30% of pages, or short lines repeated anywhere on half the pages; reference
  lists are dropped from a References/Bibliography heading, and also when two or more blocks in a
  row look like reference entries (years, DOIs, "Surname AB," initials, numbered entries), with
  in-text citations "(Smith et al., 2019)" not counted; acknowledgements, funding, competing
  interests, author contributions, data availability and publisher's notes are dropped.
- **No separate "processing" status**: *pending* covers queued and in progress. A claim timestamp
  on the document stops two workers taking the same one (stale after 30 minutes).
- **Failures aren't retried automatically**: most are permanent (unreadable file, duplicate).
  The reason is stored on the document; Retry (admin panel) or `pnpm library:work
  --retry-failed` runs them again. If embedding fails, the chunks are kept and
  `pnpm library:embed` finishes the job.
- **Duplicates**: an upload whose bytes match another document's is refused (409); a different
  file whose extracted text matches fails as a duplicate. The check and claim on the text hash
  run under a database lock, so two workers can't both accept the same text.
- **Embeddings**: Cohere `embed-v4.0` at 1024 dimensions (`vector(1024)`, HNSW cosine index);
  1024 also fits Cohere's v3 English and multilingual models. Each chunk is embedded with its
  document title and section heading in front. Every chunk records its model, and search uses
  only chunks embedded with the current model, so a model change never mixes vector spaces.
- **Stand-in embeddings** (`stand-in-hash-v1`, hashed word stems and word pairs) are used when
  `COHERE_API_KEY` is empty, so the pipeline, tests and CI run without a key. Retrieval quality
  with them is lexical only; `pnpm library:embed` replaces them once the key is set.
- **Chunks** are section-aware, 400–800 tokens (about 600 target), ~15% overlap within a
  section; tiny sections fold into the next. Tokens are estimated at 1.35 per word.
- **The document link field is `sourceUrl`**, not `url`: upload collections already use `url` for
  the file's own download link, which silently overwrote it.
- **Documents fields beyond the plan**: `areas` (the five area keys), `institution` (uoft/york,
  from the sheet name), `licence` (open access, TDM, CC BY), `excluded` with a reason, `origin`
  (spreadsheet and row) and `importNotes` (notes and corrections applied).
- **Search** filters to the area, then widens to the whole library for the rest of `limit`;
  passages under `RAG_MIN_SIMILARITY` (default 0.25 for Cohere, 0.05 for stand-in) are dropped.
  Without an institution, institution documents are never returned. Search is **exact** (a full
  scan, 20–70 ms for the whole library): the approximate HNSW index missed results when combined
  with the area filter. `RAG_APPROXIMATE=true` switches to the index if the library grows large.
- **Storage plugin columns**: the S3 plugin adds `prefix` and `_objectKey` columns only when S3 is
  configured, so a migration made without S3 broke the Docker stack. `alwaysInsertFields: true`
  now adds them everywhere; the `storage_fields` migration adds them to existing databases.
- **Web pages**: the team saved all 29 policy pages as PDFs, so the first load fetches only the
  two rows without one. Fetching refuses private and internal addresses (checked on every
  redirect), so an admin-entered URL can't reach the database or storage containers.
- **Admin import** accepts a zip up to 300 MB, held in memory; the first full load uses the CLI
  with the folder mounted at `/library` in the web container.
- **Moving the library**: `pnpm library:export` / `library:restore` move documents, chunks,
  vectors and PDFs as a folder (JSONL plus files), so the test server and U of T don't parse or
  embed again. A folder rather than one archive: it can be copied with rsync and resumed, and
  the format is readable. Documents are recreated through Payload (PDFs go into the target's
  storage, new IDs), chunks are inserted with SQL. The whole library exports in about 12
  seconds and restores in about a minute, with identical vectors and search results.
- **Processing in the app server**: Payload's job queue runs every 10 seconds, two documents at a
  time (`LIBRARY_AUTORUN=false` turns it off); `pnpm library:work` drains the queue from the CLI.

## Decisions made in Phase 5

- **Passages go in the prompt, not Cohere's `documents`**: Cohere doesn't support JSON output
  together with its RAG `documents` mode, so `generate` writes the passages into the message as
  `[P1] Title (p. N)` blocks and the JSON schema restricts every `citations` list to the ids
  supplied. Validation still checks every id.
- **Model defaults**: `command-a-03-2025` for generation and `rerank-v5.0-fast` for reranking (the
  current Cohere generation, with calibrated relevance scores, which suits a fixed threshold).
  Both are environment variables; the review set compares Command A and Command R.
- **What Cohere receives** goes slightly beyond the plan's list: besides question and practice
  text, bands and area names, each practice carries the answer chosen ("I'm learning to do
  this"), because a goal for someone starting out differs from one for someone already doing it
  sometimes. Still nothing that identifies the participant. The ethics question about sending
  answers to Cohere covers this.
- **The goals table is near the top** (as in the Feedback Format's Results Overview), and each
  area section shows the strengths and growth sentences; priority strategies follow the areas,
  then Share Your Successes, then the numbered reference list.
- **Strengths without any 3+ item**: the model writes an encouraging opening instead (no praise
  of specific practices); growth with everything 4+ is framed as moving to leading ("stretch").
- **Selection across the report**: areas are retrieved first, then passages are chosen area by
  area in survey order, so the repeat penalty can see which documents earlier areas use. The
  penalty (×0.85) changes order only; the relevance threshold is on the unpenalized score.
  Priority strategies also penalize their own area's documents, so they go beyond the goals.
- **Rerank query**: the area name plus the target practices, without generic EDIA wording,
  which pulled broad overview documents to the top of every area.
- **Validation and salvage**: one retry with the problems listed. After that, goals and
  strategies without a valid citation are dropped, and invalid ids are removed from summaries
  (which may legitimately cite nothing). Drops are logged and shown in the admin inspector.
- **Failures**: a Cohere error or the 5-minute limit marks the report Failed with the reason;
  the job isn't retried automatically. Participants get Try again (up to three times), admins
  Regenerate. A report stuck in Generating for 10 minutes (e.g. a restart) counts as failed.
- **Reports cascade with their response**, like scores: resetting a response deletes its report,
  and a queued job for a deleted response does nothing.
- **Jobs**: reports have their own queue, checked every 5 seconds, and submitting also starts the
  queue right after the response is sent (Next's `after`). `LIBRARY_AUTORUN=false` now only
  stops library processing; `JOBS_AUTORUN=false` stops both.
- **Stand-ins**: without a key, rerank is word overlap and generation fills the schema with
  labelled placeholder text that cites real passages, so the pipeline, page and tests run
  anywhere.
- **Not yet checked against the live API from here**: the request shapes follow Cohere's v2
  docs and are covered by tests against a fake API. `.claude-tmp/smoke.mjs` (not committed)
  sends the real prompts to Command A, Command R and Rerank with your key: run
  `node .claude-tmp/smoke.mjs .` from the repo; it writes `.claude-tmp/smoke-result.json`.

- **Prompt v2** (after the first real report read as bland and general, with uncited summaries
  that restated the survey answers, though retrieval had found relevant sources): the model now
  names its sources in the text using an author-year label from each passage header, explains
  what they found or recommend, focuses on the one or two practices that matter most instead of
  listing every answer, and writes a rationale for each goal. The growth paragraph must cite,
  goals must have a rationale, and validation flags a source named but not cited. v1 files are
  kept for comparison.

- **Prompt v3 and inline citations**: v2 cited at the end of each paragraph and repeated itself
  between the growth paragraph and the goals. Now each sentence that draws on a passage ends
  with its id ("[P2]"), stored as `[[chunk:812]]` and shown as the reference number in that
  sentence; the separate `citations` lists are gone from the schema, so a citation can't drift
  from its sentence. A sentence naming a source must cite it in that sentence. v3 also asks for
  concrete first steps rather than restated survey items, at most two sources per paragraph,
  no repetition between parts, and no closing filler. Goals now appear once, in the table, with
  their reasoning; the area sections keep the strengths and growth paragraphs. Reports made
  with v1 or v2 still render, with their citations after the text.

- **Prompt v4 and more sources** (December 2026): the team asked for more of the literature in
  each part. The strengths and growth paragraphs now draw on 2–5 different sources each, and
  each goal's rationale on at least 2. A source is a work: two passages from the same document
  count once (validation counts documents). "If relevant" is handled by asking for no more
  works than passed the relevance threshold: with one relevant work, one citation is enough.
  A reply short of the count is retried once; after that, summaries are kept as before, and a
  goal citing fewer works than asked is kept with a note rather than dropped (one citation is
  still grounded). Goals citing nothing are still dropped. v3 reports regenerate under v3's
  rules. Priority strategies are unchanged (priority.v4.md is a copy of v3).

## Decisions made in Phase 6

- **Participant IDs**: every response carries a `participantId` (`P-0030`, from the account
  number), set when it starts; withdrawal requests keep it after the account goes. Responses
  also keep their own `cohort` (copied when they start) and `institution` (from I.1 on submit),
  so exports and anonymized responses don't depend on the account. `pnpm migrate` backfills
  existing rows.
- **Response viewer**: opening a response shows a read-only page (it replaces the field form):
  participant ID, status, cohort, institution, disciplines, version, the section table with
  percentages and bands, every shown answer by section with its label, and the AI report with a
  link to the inspector. Admins also see the account and Reset response; researchers don't see
  usernames.
- **Exports**: wide and long CSV, streamed, with cohort, institution and date filters; see
  `docs/export-columns.md`. Submitted responses only; pending withdrawals are left out;
  anonymized responses are in. Every export is audited with its filters and row count.
  "Export this response" on the viewer gives the same wide file for one response.
- **Withdrawals**: the request page shows what completing it will remove, then "Complete
  withdrawal" (admins only) does it in one transaction and records who and when. The request's
  status can no longer be set by hand. **Pilot → Withdrawal settings** chooses the mode, so the
  team's decision is a switch:
  - *Delete* (default): the account is deleted, which removes its response, answers, scores and
    report.
  - *Anonymize*: each submitted response is detached from the account and given a new random
    `A-…` ID, keeping answers, scores, cohort and institution; its report and any unsubmitted
    response are deleted; then the account is deleted. The new ID isn't written to the audit
    log, so the log can't link it back to `P-…`.
  - Either way, audit-log entries that named the account's username are relabelled with the
    participant ID. Backups and exports made earlier are not changed.
  - Only participant accounts can be withdrawn this way, and an admin can't complete their own.
- **Temporary passwords**: "Set temporary password" on an account (admins) creates a
  `k7m2-p9xq-4hnt`-style password, shows it once, unlocks the account and signs it out
  everywhere. Participants are sent to `/change-password` until they choose their own (at least
  10 characters); staff accounts aren't forced. Audited without the password.
- **Bulk accounts**: Accounts → "Create accounts in bulk" (`/admin/accounts/bulk`) takes pasted
  usernames or a CSV (first column; a `username` header is skipped), with an optional cohort and
  institution. Invalid, repeated and taken usernames are skipped and listed; the rest are created
  together with temporary passwords, shown once with a CSV download. Up to 500 at a time. The
  audit entry records the count, not the usernames.
- **Content editing**: the preamble and data notice were already editable per survey version
  (duplicate as draft, edit, publish), and Results page content already has version history; the
  new Withdrawal settings global has it too. **Prompt editing in the admin panel is not built
  yet**: it waits until Phase 5's prompt tuning settles, then the prompts move into a versioned
  global seeded from the latest `content/prompts/` file.

## Open questions from Phase 6 (for the SHIFTS team)

- **Delete or anonymize on withdrawal?** Both are built; Delete is the default. The consent form
  and the participant's withdraw page ("removes my responses and results") describe Delete; if
  the team picks Anonymize, that wording should change to match.
- How are backups and earlier exports handled after a withdrawal (e.g. a retention period for
  backups, and asking researchers to delete earlier exports)?

## Open questions from Phase 5 (for the SHIFTS team)

- Which model (Command A or Command R), after reviewing `docs/review-set.md` generated with the
  production key?
- Is the tone right: supportive, concrete, non-evaluative? Should goals mention specific U of T
  or York offices only when the library names them (current rule)?
- The relevance threshold (0.2) and passages per call (8) are first guesses; the review set's
  admin view shows the scores to tune them.

## Open questions from Phase 3 (for the SHIFTS team)

- Keep the spec's 20% floor or switch to rescaled scoring? (Setting ready: Scoring settings.)
- Approve matrix questions counting as one question (mean of rows)?
- URLs for the U of T resources (SuccessFactors, CRIS, Centre for Community Partnerships, Media
  Relations, Libraries open access agreements, divisional research offices), and York's
  resources. They show as plain text until added in Results page content.

## Open questions from Phase 2 (for the SHIFTS team)

- IV.3's help text cites **Crenshaw 1978**; Crenshaw's intersectionality paper is usually cited as
  1989. Kept as written in Draft 3.
- II.9 shows only on **Yes** to II.8 (II.8 has no Unsure option), per the draft.
- Natural Sciences has no discipline subsection in III, so a Natural-Sciences-only participant sees
  only III.1 and III.2 in that section (or none, if I.3–I.5 are all No).
