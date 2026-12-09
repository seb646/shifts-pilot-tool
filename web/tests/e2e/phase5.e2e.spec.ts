import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { adminApi, apiAs, createUser, expectNoSeriousAxeViolations, logIn, PASSWORD } from './helpers'
import { answerIntake, fillRemaining, next, question, startSurvey, waitForSave } from './survey'

/**
 * Phase 5: AI feedback. Without a Cohere key the app uses stand-in rerank and generation, so
 * this runs anywhere; with a key it exercises Cohere. Goals and references appear only when
 * the library has passages above the relevance threshold, so those checks are conditional.
 */

/** Completes the survey (ratings "I do this sometimes") and submits, choosing VII.1 priorities. */
async function submitSurvey(page: Page, priorities: string[] = []) {
  const username = await startSurvey(page)
  await answerIntake(page, { disciplines: ['Social Sciences'], humanData: 'Yes', sites: 'No', users: 'No' })
  await waitForSave(page)
  await next(page, /\/survey\/team$/)
  await question(page, 'II.8').getByLabel('No').check()
  for (const nextUrl of [/\/survey\/design$/, /\/survey\/data$/, /\/survey\/dissemination$/, /\/survey\/grants$/, /\/survey\/concluding$/]) {
    await fillRemaining(page)
    await waitForSave(page)
    await next(page, nextUrl)
  }
  for (const p of priorities) await question(page, 'VII.1').getByLabel(p).check()
  if (priorities.length) await waitForSave(page)
  await next(page, /\/survey\/review$/)
  await page.getByLabel(/ready to submit/).check()
  await page.getByRole('button', { name: 'Submit my answers' }).click()
  await expect(page).toHaveURL(/\/results\?submitted=1$/)
  return username
}

async function responseIdFor(username: string) {
  const admin = await adminApi()
  const users = await (await admin.get(`/api/users?where[username][equals]=${username}`)).json()
  const responses = await (await admin.get(`/api/responses?where[user][equals]=${users.docs[0].id}`)).json()
  return responses.docs[0].id as number
}

test.describe('Phase 5: AI feedback', () => {
  test.setTimeout(180_000)

  test('feedback is prepared after submitting, appears without reloading, and persists', async ({ page }) => {
    const username = await submitSurvey(page, ['Team and Environment'])

    // The written feedback replaces the "preparing" state on its own (polling + refresh).
    await expect(page.locator('.area__feedback').first()).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('.feedback-status')).toHaveCount(0)
    await expect(page.getByText(/You are \w+ in this area/).first()).toBeVisible()

    // Every citation links to an entry in the reference list.
    const hrefs = await page.locator('.cites a').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))
    for (const href of new Set(hrefs)) await expect(page.locator(href)).toHaveCount(1)
    if (hrefs.length) await expect(page.getByRole('heading', { name: 'References' })).toBeVisible()
    await expectNoSeriousAxeViolations(page)

    // Same report after signing out and back in.
    const before = await page.locator('.results-main').innerText()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login\?signedOut=1/)
    await logIn(page, username)
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
    await page.goto('/results')
    await expect(page.locator('.area__feedback').first()).toBeVisible()
    expect(await page.locator('.results-main').innerText()).toBe(before)

    // Staff can read the stored report through the API.
    const id = await responseIdFor(username)
    const admin = await adminApi()
    const reports = await (await admin.get(`/api/reports?where[response][equals]=${id}&depth=0`)).json()
    expect(reports.docs[0].status).toBe('ready')
    expect(reports.docs[0].promptVersion).toBeTruthy()
  })

  test('participants can’t read reports or regenerate them; researchers can read but not regenerate', async ({ page }) => {
    const username = await submitSurvey(page)
    expect((await page.request.get('/api/reports')).status()).toBe(403)
    const id = await responseIdFor(username)
    const admin = await adminApi()
    const report = (await (await admin.get(`/api/reports?where[response][equals]=${id}&depth=0`)).json()).docs[0]
    expect((await page.request.post(`/api/reports/${report.id}/regenerate`)).status()).toBe(403)

    const researcher = await createUser(admin, 'researcher')
    const asResearcher = await apiAs(researcher.username, PASSWORD)
    expect((await asResearcher.get(`/api/reports/${report.id}`)).ok()).toBe(true)
    expect((await asResearcher.post(`/api/reports/${report.id}/regenerate`)).status()).toBe(403)
  })

  test('the admin report view shows the passages and regenerates a report', async ({ page }) => {
    const username = await submitSurvey(page)
    await expect(page.locator('.area__feedback').first()).toBeVisible({ timeout: 90_000 })
    const id = await responseIdFor(username)
    const admin = await adminApi()
    const report = (await (await admin.get(`/api/reports?where[response][equals]=${id}&depth=0`)).json()).docs[0]

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login\?signedOut=1/)
    await page.goto('/admin/login')
    await page.getByLabel('Username').fill(process.env.SEED_ADMIN_USERNAME!)
    await page.getByLabel('Password').fill(process.env.SEED_ADMIN_PASSWORD!)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForURL(/\/admin(?!\/login)/)
    await page.goto(`/admin/collections/reports/${report.id}`)
    await expect(page.getByRole('heading', { name: 'What each call was given' })).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.report-inspector__call').first()).toBeVisible()
    // Scoped to the inspector: the rest of the page is Payload's own admin UI.
    const axe = await new AxeBuilder({ page }).include('.report-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])

    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Regenerate' }).click()
    await expect(page.getByText(/Queued\. The new report/)).toBeVisible()
    await expect
      .poll(async () => (await (await admin.get(`/api/reports/${report.id}?depth=0`)).json()).attempts, { timeout: 60_000 })
      .toBe(2)
  })
})
