# Export columns

The Responses page in the admin panel has **Export wide CSV** and **Export long CSV**, with
filters for cohort, institution and submission dates. The same files come from
`GET /api/responses/export?format=wide|long&cohort=&institution=&from=&to=`, for admins and
researchers only. Each export is written to the audit log (`responses.export`) with its
filters and row count.

## What's included

- **Submitted responses only.** In-progress responses are left out.
- **Pending withdrawals are left out**: a participant who has asked to withdraw doesn't appear,
  even before an admin completes the request.
- **Anonymized responses are included** (anonymize mode only), under their `A-…` ID.
- **Rows are identified by participant ID, never username.** `P-0030` is account 30;
  `A-7f3a9c2e` is an anonymized response that can no longer be linked to an account.
- **Dates filter on the submission date in Toronto time**, inclusive at both ends.
- Files are UTF-8 with a byte-order mark and Windows line endings, so Excel opens them
  directly. In R, use `readr::read_csv()`, or `read.csv(file, fileEncoding = "UTF-8-BOM")` so
  the first column name isn't mangled. Answer labels contain curly apostrophes (’), so R needs a
  UTF-8 locale, which is the default on macOS and on Windows from R 4.2. Checked: both files read
  completely in R 4 and pandas.
- Text that a spreadsheet would treat as a formula (starting with `=`, `+`, `@` or a non-numeric
  `-`) is prefixed with `'`. Only admin-typed cohort names could contain such text.

## Wide file: one row per submitted response

| Column | Contents |
| --- | --- |
| `participant_id` | `P-0030`, or `A-…` once anonymized |
| `cohort` | From the signup code the participant used (or bulk creation); blank if none |
| `institution` | `uoft`, `york` or `other`, from I.1 |
| `survey_version` | The version's label, e.g. `Draft 3 (2026-11-02)` |
| `started_at`, `submitted_at` | ISO 8601 timestamps in UTC |
| `scale_mode` | `spec` (lowest answer = 20%) or `rescaled` (lowest = 0%) at the time scores were computed |
| `matrix_scoring` | `mean` (a matrix counts as one question) or `perRow` |
| `<area>_percent` | Section percentage, two decimals; blank when the section wasn't assessed |
| `<area>_band` | `Beginning`, `Emerging`, `Progressing`, `Leading`, `Transforming`, or `Not assessed` |
| `I.1` … `VII.1` | One column per question, and per matrix row (`II.3.b`) |

`<area>` is `team`, `design`, `data`, `dissemination` and `grants`, in that order.

**Answer columns** hold the stored value, not the label:

- ratings: `1`–`5`, `unsure`, or `na` (Not applicable);
- yes/no questions: `yes` or `no`;
- single choice: the option value (e.g. I.1 `uoft`);
- multiple choice: values joined with `;` (e.g. I.2 `medicine;social_sciences`);
- **blank: the question wasn't shown** to this participant by the display logic (every shown
  question must be answered to submit).

The answer columns are every question and matrix row of the survey versions in the file, in
survey order. When responses come from more than one version, the newest version's order is
used and a question that exists only in an older version is added after it.

## Long file: one row per answer

| Column | Contents |
| --- | --- |
| `participant_id`, `cohort`, `institution`, `survey_version`, `submitted_at` | As in the wide file |
| `section` | Section key: `intake`, `team`, `design`, `data`, `dissemination`, `grants`, `concluding` |
| `question_key` | e.g. `II.3` |
| `item_key` | Matrix row, e.g. `b`; blank for other questions |
| `answer_key` | `question_key` plus `.item_key` for matrix rows, e.g. `II.3.b` (matches the wide file's column) |
| `value` | As in the wide file |
| `value_label` | The wording the participant saw, e.g. `I do this consistently`; multiple choice joined with `; ` |
| `points` | `1`–`5` for a rating; blank for Unsure, Not applicable and non-rating questions |

Questions that weren't shown have no row.

## Section percentages

The percentages are the ones stored when the response was submitted, or last recomputed from
Scoring settings. They follow the rules in the *Scoring and Feedback Format* document: Unsure
and Not applicable answers are excluded, and a section with no scorable answers is
`Not assessed`. Participants never see percentages, only bands.
