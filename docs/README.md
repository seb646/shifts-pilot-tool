# Docs

- **Build plan**: the *SHIFTS Tool — Build Plan* doc (main tab plus per-phase details). Start each
  coding session from the main tab and the section for the phase being built.
- `runbook.md` (Phase 7): deploy, update, backup, restore, rotate secrets, create the first admin.
- `export-columns.md` (Phase 6): CSV export column dictionary.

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
