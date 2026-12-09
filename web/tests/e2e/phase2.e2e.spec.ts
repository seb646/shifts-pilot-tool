import { expect, test } from '@playwright/test'

import { adminApi, expectNoSeriousAxeViolations, logIn, PASSWORD } from './helpers'
import {
  answerIntake,
  fillRemaining,
  next,
  question,
  startSurvey,
  stepNames,
  waitForSave,
} from './survey'

/** Section IV's step label (steps show section titles, without numerals). */
const DATA_SECTION = 'Research Data & Analysis'

test.describe('survey paths', () => {
  test('Social Science participant with human data: full run with display logic, review and submit', async ({
    page,
  }) => {
    const username = await startSurvey(page)
    await expectNoSeriousAxeViolations(page)
    await answerIntake(page, {
      disciplines: ['Social Sciences'],
      humanData: 'Yes',
      sites: 'No',
      users: 'No',
    })
    await waitForSave(page)
    await next(page, /\/survey\/team$/)

    // II.9 depends on II.8, on the same page.
    await expect(question(page, 'II.9')).toHaveCount(0)
    await question(page, 'II.8').getByLabel('Yes').check()
    await expect(question(page, 'II.9')).toBeVisible()
    await question(page, 'II.8').getByLabel('No').check()
    await expect(question(page, 'II.9')).toHaveCount(0)
    await fillRemaining(page)
    await expectNoSeriousAxeViolations(page)
    await waitForSave(page)
    await next(page, /\/survey\/design$/)

    // Only the Social Science subsection, with all its I.3-gated questions.
    await expect(page.getByRole('heading', { name: 'Social Science' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Medicine' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Engineering' })).toHaveCount(0)
    for (const key of ['III.1', 'III.3', 'III.4', 'III.5', 'III.6', 'III.7', 'III.8', 'III.9'])
      await expect(question(page, key)).toBeVisible()
    await expect(question(page, 'III.2')).toHaveCount(0) // I.4 only
    // Citations sit behind a Sources toggle.
    const sources = question(page, 'III.7').getByText('Sources')
    await expect(question(page, 'III.7').getByText('Miller 2025')).toBeHidden()
    await sources.click()
    await expect(question(page, 'III.7').getByText(/Miller 2025/)).toBeVisible()
    await fillRemaining(page)
    await expectNoSeriousAxeViolations(page)
    await waitForSave(page)

    await next(page, /\/survey\/data$/)
    await expect(question(page, 'IV.1')).toBeVisible()
    await expect(question(page, 'IV.5')).toHaveCount(0)
    await fillRemaining(page)
    await waitForSave(page)
    await next(page, /\/survey\/dissemination$/)
    await fillRemaining(page)
    await waitForSave(page)
    await next(page, /\/survey\/grants$/)
    // VI.5 rows d and f need human data, which this participant has.
    await expect(question(page, 'VI.5').getByText('interpreters and transportation')).toBeVisible()
    await fillRemaining(page)
    await waitForSave(page)
    await next(page, /\/survey\/concluding$/)
    await waitForSave(page).catch(() => {}) // nothing to save if left empty
    await next(page, /\/survey\/review$/)

    await expect(page.getByText('still need an answer')).toHaveCount(0)
    await expectNoSeriousAxeViolations(page)
    await page.getByRole('button', { name: 'Submit my answers' }).click()
    await expect(page.locator('.error-summary')).toContainText('Tick the box')
    await page.getByLabel(/ready to submit/).check()
    await page.getByRole('button', { name: 'Submit my answers' }).click()
    await expect(page).toHaveURL(/\/results\?submitted=1$/)
    await expect(page.getByRole('heading', { name: 'Your results', exact: true })).toBeVisible()

    // A submitted response can't be reopened.
    await page.goto('/survey/team')
    await expect(page).toHaveURL(/\/results$/)
    await expect(page.getByRole('heading', { name: 'Your results', exact: true })).toBeVisible()

    // Phase 3: every answer was “I do this sometimes”, so every area is Progressing (60%).
    const results = page.getByRole('table', { name: 'Your progress in each research area' })
    await expect(results.getByRole('row')).toHaveCount(6) // header + 5 areas
    await expect(results.locator('tbody').getByText('Progressing')).toHaveCount(5)
    await expect(page.getByText('You are consistent in strength across areas.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Share your successes' })).toHaveCount(0)
    await expectNoSeriousAxeViolations(page)
    // Percentages never reach the browser: not in the HTML, not in the RSC payload.
    const html = await (await page.request.get('/results')).text()
    expect(html).not.toMatch(/percent|60%/i)
    const rsc = await (await page.request.get('/results', { headers: { RSC: '1' } })).text()
    expect(rsc).not.toMatch(/percent/i)
    // Participants can't read scores through the API either.
    expect((await page.request.get('/api/scores')).status()).toBe(403)

    // A read-only copy of the submitted answers.
    await page.getByRole('link', { name: 'View your answers' }).click()
    await expect(page).toHaveURL(/\/results\/answers$/)
    await expect(page.getByRole('heading', { name: 'Your answers' })).toBeVisible()
    await expect(page.getByText('I do this sometimes').first()).toBeVisible()
    await expect(page.locator('main').getByRole('textbox')).toHaveCount(0)
    await expect(page.locator('main').getByRole('radio')).toHaveCount(0)
    await expect(page.locator('main').getByRole('checkbox')).toHaveCount(0)
    await expectNoSeriousAxeViolations(page)
    await page.getByRole('link', { name: 'Back to your results' }).first().click()
    await expect(page).toHaveURL(/\/results$/)

    // The same results after signing out and back in.
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login\?signedOut=1/)
    await logIn(page, username)
    await expect(page).toHaveURL(/\/results$/)
    await expect(results.locator('tbody').getByText('Progressing')).toHaveCount(5)
  })

  test('Medicine and Engineering participant sees both subsections, gated by I.3 and I.5', async ({
    page,
  }) => {
    await startSurvey(page)
    await answerIntake(page, {
      disciplines: ['Medicine', 'Engineering'],
      humanData: 'No',
      sites: 'No',
      users: 'Yes',
    })
    await waitForSave(page)
    await next(page, /\/survey\/team$/)
    await page.goto('/survey/design')

    await expect(page.getByRole('heading', { name: 'Medicine' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Engineering' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Social Science' })).toHaveCount(0)
    await expect(question(page, 'III.10')).toBeVisible()
    await expect(question(page, 'III.13')).toBeVisible()
    await expect(question(page, 'III.11')).toHaveCount(0) // needs I.3
    await expect(question(page, 'III.12')).toHaveCount(0) // needs I.3
    await expect(question(page, 'III.14')).toBeVisible() // I.3 or I.5
    await expect(question(page, 'III.1')).toBeVisible() // any of I.3–I.5

    // Section IV shows because I.5 is Yes; VI.5 d and f don't (no human data).
    expect(await stepNames(page)).toContain(DATA_SECTION)
    await page.goto('/survey/grants')
    await expect(question(page, 'VI.5').getByText('interpreters and transportation')).toHaveCount(0)
  })

  test('all No on I.3–I.5 hides section IV, and changing intake answers updates the sections', async ({
    page,
  }) => {
    await startSurvey(page)
    await answerIntake(page, {
      disciplines: ['Natural Sciences'],
      humanData: 'No',
      sites: 'No',
      users: 'No',
    })
    await expect.poll(() => stepNames(page)).not.toContain(DATA_SECTION)
    // Changing an intake answer shows the section immediately.
    await question(page, 'I.4').getByLabel('Unsure').check()
    await expect.poll(() => stepNames(page)).toContain(DATA_SECTION)
    await question(page, 'I.4').getByLabel('No', { exact: true }).check()
    await waitForSave(page)
    await expect.poll(() => stepNames(page)).not.toContain(DATA_SECTION)

    await page.goto('/survey/data')
    await expect(page).toHaveURL(/\/survey\/review$/)
    await page.goto('/survey/design')
    await expect(question(page, 'III.1')).toHaveCount(0)
    await expect(question(page, 'III.2')).toHaveCount(0)
    await expect(page.getByText('There are no questions for you in this section')).toBeVisible()
  })
})

test.describe('saving and resuming', () => {
  test('closing the browser mid-survey and signing back in resumes on the same page with answers intact', async ({
    browser,
  }) => {
    const first = await browser.newContext()
    const page = await first.newPage()
    const username = await startSurvey(page)
    await answerIntake(page, {
      disciplines: ['Social Sciences', 'Medicine'],
      humanData: 'Unsure',
      sites: 'No',
      users: 'No',
    })
    await waitForSave(page)
    await next(page, /\/survey\/team$/)
    await question(page, 'II.1').getByLabel('I do this consistently').check()
    await question(page, 'II.3')
      .getByRole('radiogroup', { name: 'I post opportunities broadly.' })
      .getByLabel('I’m learning to do this')
      .check()
    await waitForSave(page)
    await first.close()

    const second = await browser.newContext()
    const again = await second.newPage()
    await logIn(again, username, PASSWORD)
    // Signing in shows where they left off first, then Resume goes back to that page.
    await expect(again).toHaveURL(/\/survey\?welcome=1$/)
    await expect(again.getByRole('heading', { name: 'You’re partway through the survey' })).toBeVisible()
    await again.getByRole('link', { name: 'Resume survey' }).click()
    await expect(again).toHaveURL(/\/survey\/team$/)
    await expect(question(again, 'II.1').getByLabel('I do this consistently')).toBeChecked()
    await expect(
      question(again, 'II.3')
        .getByRole('radiogroup', { name: 'I post opportunities broadly.' })
        .getByLabel('I’m learning to do this'),
    ).toBeChecked()
    await again.goto('/survey/intake')
    await expect(question(again, 'I.2').getByLabel('Medicine')).toBeChecked()
    await expect(question(again, 'I.3').getByLabel('Unsure')).toBeChecked()
    await second.close()
  })

  test('the review page lists unanswered questions with links back to them', async ({ page }) => {
    await startSurvey(page)
    await answerIntake(page, {
      disciplines: ['Engineering'],
      humanData: 'No',
      sites: 'No',
      users: 'No',
    })
    await waitForSave(page)
    await page.goto('/survey/review')
    const notice = page.locator('.notice--warning')
    await expect(notice).toContainText('still need an answer')
    await notice.getByRole('link', { name: /^Training/ }).click()
    await expect(page).toHaveURL(/\/survey\/team#q-II-1$/)

    await page.goto('/survey/review')
    await page.getByLabel(/ready to submit/).check()
    await page.getByRole('button', { name: 'Submit my answers' }).click()
    await expect(page.locator('.error-summary')).toContainText(
      'Answer these questions before you submit',
    )
    await expect(page).toHaveURL(/\/survey\/review$/)
  })
})

test.describe('keyboard', () => {
  test('the survey can be answered and navigated with the keyboard alone', async ({ page }) => {
    await startSurvey(page)
    // Tab into I.1 and choose with the arrow keys.
    await question(page, 'I.1').getByLabel('University of Toronto').focus()
    await page.keyboard.press('ArrowDown')
    await expect(question(page, 'I.1').getByLabel('York University')).toBeChecked()
    await page.keyboard.press('Tab') // to the I.2 checkboxes
    await page.keyboard.press('Space')
    await expect(question(page, 'I.2').getByLabel('Social Sciences')).toBeChecked()
    for (const key of ['I.3', 'I.4', 'I.5']) {
      await question(page, key).getByLabel('Yes', { exact: true }).focus()
      await page.keyboard.press('Space')
      await expect(question(page, key).getByLabel('Yes', { exact: true })).toBeChecked()
    }
    // Submit the page with Enter on the Next button.
    await page.getByRole('button', { name: /^Next: / }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/survey\/team$/)

    // A matrix row: focus its first option, then arrow across the scale.
    const row = question(page, 'II.3').getByRole('radiogroup', {
      name: 'I post opportunities broadly.',
    })
    await row.getByLabel('Unsure').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(row.getByLabel('I’m learning to do this')).toBeChecked()

    // Sources open with Enter.
    await question(page, 'II.3').getByText('Sources').focus()
    await page.keyboard.press('Enter')
    await expect(question(page, 'II.3').getByText(/Thompson 2011/)).toBeVisible()
  })
})

test.describe('admin', () => {
  test('an admin can reset a response so the participant starts again', async ({ page }) => {
    const username = await startSurvey(page)
    await answerIntake(page, {
      disciplines: ['Engineering'],
      humanData: 'No',
      sites: 'No',
      users: 'No',
    })
    await waitForSave(page)

    const admin = await adminApi()
    const users = await (await admin.get(`/api/users?where[username][equals]=${username}`)).json()
    const responses = await (
      await admin.get(`/api/responses?where[user][equals]=${users.docs[0].id}`)
    ).json()
    const responseId = responses.docs[0].id
    const reset = await admin.post(`/api/responses/${responseId}/reset`)
    expect(reset.ok()).toBe(true)

    await page.goto('/survey')
    await expect(page.getByRole('button', { name: 'Start the survey' })).toBeVisible()
    await page.getByRole('button', { name: 'Start the survey' }).click()
    await expect(question(page, 'I.1').getByLabel('University of Toronto')).not.toBeChecked()
  })

  test('participants can’t call admin survey endpoints', async ({ page }) => {
    await startSurvey(page)
    const res = await page.request.post('/api/responses/1/reset')
    expect(res.status()).toBe(403)
    const pub = await page.request.post('/api/survey-versions/1/publish')
    expect(pub.status()).toBe(403)
  })

  test('the version page in the admin panel offers Duplicate as draft', async ({ page }) => {
    await page.goto('/admin/login')
    await page.getByLabel('Username').fill(process.env.SEED_ADMIN_USERNAME!)
    await page.getByLabel('Password').fill(process.env.SEED_ADMIN_PASSWORD!)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(/\/admin$/)
    const admin = await adminApi()
    const versions = await (
      await admin.get('/api/survey-versions?where[status][equals]=published')
    ).json()
    await page.goto(`/admin/collections/survey-versions/${versions.docs[0].id}`)
    await expect(page.getByRole('button', { name: 'Duplicate as draft' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0)
  })
})
