# SHIFTS Tool

**A self-assessment tool for inclusive research practice.**

The SHIFTS Tool helps academic researchers reflect on how equity, diversity, inclusion and
accessibility (EDIA) show up in their research, from how they build a team to how they share their
findings. Researchers answer a structured survey and receive a personal report: where their
practice stands in each area, and concrete next steps grounded in a curated library of research
literature and institutional guidance.

This repository contains the pilot version of the tool, built for the **SHIFTS Project**
(*Supporting Holistic Inclusive Frameworks In Tertiary STEM, Medicine and Social Sciences*) at
[TIDE](https://toronto-tide.ca), University of Toronto.

---

## About the project

Funders and institutions increasingly expect inclusive and relational research practices, but
policy alone rarely changes how research is done day to day. Researchers who want to improve often
don't know where to start, and requirements introduced without support tend to produce
box-ticking rather than lasting change.

Self-assessment tools are one response to this: a researcher reflects on their own practice and
gets tailored, actionable advice, while anonymous aggregate data helps institutions understand
needs and track progress. Existing tools (such as the DEAP Tool, UBC's EDI Self-Assessment Tool
and NRCan's Inclusive Science Self Assessment Tool) show the approach is promising, but none yet
responds to the different needs of STEM, medicine and social science researchers across Canadian
post-secondary institutions.

The SHIFTS Project studies what researchers need and how they respond to self-assessment tools in
practice. This pilot is one part of that work: research units at the University of Toronto and York
University will use it and give feedback in focus groups, and what we learn will shape a revised,
more broadly applicable tool.

## What the tool does

1. **Survey.** Participants answer questions about their current practice in five areas:

   | Area | Examples of practices covered |
   | --- | --- |
   | Research Team and Environment | Training, recruitment, mentorship, fair allocation of resources |
   | Research Design and Methodology | Discipline-specific practice in social science, medicine and engineering |
   | Research Data and Analysis | Collecting, analyzing and interpreting data inclusively |
   | Research Dissemination | Sharing findings accessibly and with the communities involved |
   | Research Grant Writing and Reporting | Integrating EDIA into proposals and reporting |

   Intake questions about the participant's research decide which questions apply to them, so
   no one answers questions that don't fit their work.

2. **Results.** Each area receives a band (*Beginning*, *Emerging*, *Progressing*, *Leading* or
   *Transforming*), along with the strongest areas, areas for growth and relevant resources at the
   participant's institution. Scores come from transparent, tested rules, never from an AI model.

3. **Written feedback.** For each area the tool writes about strengths, opportunities for growth,
   and a short-term and longer-term goal. It does this with retrieval-augmented generation over a
   library of about 350 articles and policy documents chosen by the SHIFTS team. Every claim that
   draws on the literature is cited, and the citations link to a reference list.

## Design principles

- **Reflection, not evaluation.** The tool is for the researcher. Its language is supportive
  and concrete, and its results aren't used to assess anyone.
- **Grounded and verifiable.** Feedback may only cite passages it was actually given from the
  library. The tool checks every citation; uncited advice is dropped rather than shown.
- **Rules that people can read.** Scoring is plain code with published rules. The AI writes
  prose; it doesn't judge.
- **Versioned and reproducible.** Survey content and feedback prompts are versioned data files.
  Every response keeps the survey version it was started on, and every report records the prompt,
  model and passages used to write it.
- **Minimal data.** Participants sign up with a username and a cohort code; no email or name is
  collected. The language model receives answers, bands and library passages, never usernames or
  account details.
- **Accessible.** The participant site targets WCAG 2.2 AA and is tested with automated
  accessibility checks.

## Data, privacy and ethics

- Participation is governed by the study's consent form. In the pilot, data is stored on
  University of Toronto infrastructure.
- Participants can withdraw at any time from within the tool. Withdrawal requests are logged and
  handled by the research team.
- Researchers on the team have read-only access to responses; administrative changes are recorded
  in an audit log.
- The literature library includes copyrighted material. Its files aren't part of this repository
  and are never served to participants; the tool shows only citations and links.

## Repository

```
web/        The web application: participant site and admin panel (Next.js + Payload CMS)
ingest/     Text-extraction service for the literature library (Python)
content/    Survey content, results-page text and feedback prompts, as versioned data
docs/       Design decisions, developer guide, and reports from the library and feedback scripts
```

**Built with** Next.js, Payload CMS, PostgreSQL with pgvector, S3-compatible storage, and Cohere for
embeddings, reranking and text generation.

## Running it locally

You need Docker Desktop or OrbStack.

```sh
cp .env.example .env    # then fill in the secrets it lists
docker compose up
```

The participant site opens at <http://localhost:3000> and the admin panel at
<http://localhost:3000/admin>. The tool runs without a Cohere API key, using clearly labelled
placeholder feedback.

See the **[developer guide](docs/development.md)** for setup without Docker, scripts, tests, the
literature library workflow and how each part of the system works.

## Team

The SHIFTS Tool is developed by the SHIFTS Project team at the Toronto Institute for Diversity & Excellence at the University of Toronto, in collaboration with York University.

For questions about the project, contact the SHIFTS team through [TIDE](https://toronto-tide.ca).
