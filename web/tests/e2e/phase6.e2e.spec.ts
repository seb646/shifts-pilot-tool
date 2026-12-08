import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { adminApi, apiAs, createUser, expectNoSeriousAxeViolations, logIn, PASSWORD, uniq } from './helpers'
import { answerIntake, fillRemaining, next, question, startSurvey, waitForSave } from './survey'

/** Axe on our own part of an admin page (Payload's own UI is outside this project's control). */
async function expectAccessible(page: Page, selector: string) {
  const results = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

/** Phase 6: response viewer, CSV export, withdrawal completion, temporary passwords, bulk accounts. */

async function adminLogIn(page: Page, username = process.env.SEED_ADMIN_USERNAME!, password = process.env.SEED_ADMIN_PASSWORD!) {
  await page.goto('/admin/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/admin$/, { timeout: 60_000 })
}

async function submitSurvey(page: Page) {
  const username = await startSurvey(page)
  await answerIntake(page, { disciplines: ['Social Sciences'], humanData: 'Yes', sites: 'No', users: 'No' })
  await waitForSave(page)
  await next(page, /\/survey\/team$/)
  await question(page, 'II.8').getByLabel('No').check()
  for (const url of [/\/survey\/design$/, /\/survey\/data$/, /\/survey\/dissemination$/, /\/survey\/grants$/, /\/survey\/concluding$/]) {
    await fillRemaining(page)
    await waitForSave(page)
    await next(page, url)
  }
  await next(page, /\/survey\/review$/)
  await page.getByLabel(/ready to submit/).check()
  await page.getByRole('button', { name: 'Submit my answers' }).click()
  await expect(page).toHaveURL(/\/results\?submitted=1$/)
  return username
}

async function userAndResponse(username: string) {
  const admin = await adminApi()
  const users = await (await admin.get(`/api/users?where[username][equals]=${username}`)).json()
  const user = users.docs[0] as { id: number }
  const responses = await (await admin.get(`/api/responses?where[user][equals]=${user.id}&depth=0`)).json()
  return { user, response: responses.docs[0] as { id: number; participantId: string } }
}

test.describe('response viewer and exports', () => {
  test('staff see answers, scores and the report; exports download as CSV', async ({ page, browser }) => {
    const username = await submitSurvey(page)
    const { response } = await userAndResponse(username)
    expect(response.participantId).toMatch(/^P-\d{4,}$/)

    const researcher = await createUser(await adminApi(), 'researcher')
    const ctx = await browser.newContext()
    const staff = await ctx.newPage()
    await adminLogIn(staff, researcher.username, researcher.password)
    await staff.goto(`/admin/collections/responses/${response.id}`)
    await expect(staff.getByRole('heading', { name: `Response ${response.participantId}` })).toBeVisible()
    await expect(staff.getByRole('heading', { name: 'Scores' })).toBeVisible()
    await expect(staff.getByRole('row', { name: /Team and Environment/ })).toContainText('%')
    await expect(staff.getByRole('cell', { name: 'II.3.b' })).toBeVisible()
    await expect(staff.getByRole('heading', { name: 'AI feedback report' })).toBeVisible()
    await expectAccessible(staff, '.shifts-viewer')
    // Researchers are read-only: no reset, and the username isn't shown.
    await expect(staff.getByRole('button', { name: 'Reset response' })).toHaveCount(0)
    await expect(staff.getByText(username)).toHaveCount(0)

    const download = staff.waitForEvent('download')
    await staff.getByRole('link', { name: 'Export this response' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^shifts-response-\d+-wide-\d{4}-\d{2}-\d{2}\.csv$/)
    const text = await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))
    expect(text).toContain(response.participantId)
    expect(text).not.toContain(username)

    await staff.goto('/admin/collections/responses')
    const longDownload = staff.waitForEvent('download')
    await staff.getByRole('button', { name: 'Export long CSV' }).click()
    expect((await longDownload).suggestedFilename()).toMatch(/-long-/)
    await ctx.close()
  })

  test('participants can’t export', async () => {
    const participant = await createUser(await adminApi(), 'participant')
    const api = await apiAs(participant.username, participant.password)
    expect((await api.get('/api/responses/export?format=wide')).status()).toBe(403)
  })
})

test.describe('withdrawals', () => {
  test('an admin completes a withdrawal; nothing linked to the account remains', async ({ page, browser }) => {
    const username = await submitSurvey(page)
    const { user, response } = await userAndResponse(username)
    await page.goto('/withdraw')
    await page.getByLabel(/I understand/).check()
    await page.getByRole('button', { name: 'Withdraw from the study' }).click()
    await expect(page).toHaveURL(/\/withdraw\?done=1$/)

    const admin = await adminApi()
    const requests = await (await admin.get(`/api/withdrawal-requests?where[user][equals]=${user.id}&depth=0`)).json()
    const requestId = requests.docs[0].id

    const ctx = await browser.newContext()
    const staff = await ctx.newPage()
    await adminLogIn(staff)
    await staff.goto(`/admin/collections/withdrawal-requests/${requestId}`)
    const panel = staff.locator('.shifts-withdrawal')
    await expect(panel).toContainText('Completing this withdrawal will delete')
    await expect(panel).toContainText('1 response (submitted)')
    await expectAccessible(staff, '.shifts-withdrawal')
    staff.once('dialog', (d) => d.accept())
    await panel.getByRole('button', { name: 'Complete withdrawal' }).click()
    await expect(staff.locator('.shifts-withdrawal--done')).toContainText('Withdrawal completed', { timeout: 15_000 })

    expect((await admin.get(`/api/users/${user.id}`)).status()).toBe(404)
    expect((await admin.get(`/api/responses/${response.id}`)).status()).toBe(404)
    const answers = await (await admin.get(`/api/answers?where[response][equals]=${response.id}`)).json()
    expect(answers.totalDocs).toBe(0)
    const done = await (await admin.get(`/api/withdrawal-requests/${requestId}?depth=0`)).json()
    expect(done).toMatchObject({ status: 'completed', outcome: 'deleted', participantId: response.participantId })
    expect(done.completedBy).toBeTruthy()
    await ctx.close()
  })

  test('researchers can’t complete withdrawals or change content', async () => {
    const admin = await adminApi()
    const researcher = await createUser(admin, 'researcher')
    const participant = await createUser(admin, 'participant')
    const created = await admin.post('/api/withdrawal-requests', {
      data: { user: participant.id, status: 'open', requestedAt: new Date().toISOString() },
    })
    const requestId = (await created.json()).doc.id
    const api = await apiAs(researcher.username, researcher.password)
    expect((await api.post(`/api/withdrawal-requests/${requestId}/complete`)).status()).toBe(403)
    expect((await api.post('/api/globals/withdrawal-settings', { data: { mode: 'anonymize' } })).status()).toBe(403)
    expect((await api.post('/api/globals/results-content', { data: {} })).status()).toBe(403)
    expect((await api.post(`/api/users/${participant.id}/temporary-password`)).status()).toBe(403)
    expect((await api.get(`/api/users/${participant.id}`)).status()).toBe(200)
  })
})

test.describe('temporary passwords and bulk accounts', () => {
  test('a reset participant must choose a new password at next sign-in', async ({ page, browser }) => {
    const participant = await createUser(await adminApi(), 'participant')

    const ctx = await browser.newContext()
    const staff = await ctx.newPage()
    await adminLogIn(staff)
    await staff.goto(`/admin/collections/users/${participant.id}`)
    staff.once('dialog', (d) => d.accept())
    await staff.getByRole('button', { name: 'Set temporary password' }).click()
    const shown = staff.locator('.shifts-temp-password__value code')
    await expect(shown).toHaveText(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
    const temporary = (await shown.textContent())!
    await ctx.close()

    await logIn(page, participant.username, PASSWORD)
    await expect(page.locator('.error-summary')).toBeVisible()
    await logIn(page, participant.username, temporary)
    await expect(page).toHaveURL(/\/change-password$/)
    await expectNoSeriousAxeViolations(page)
    // Can't go around it.
    await page.goto('/survey')
    await expect(page).toHaveURL(/\/change-password$/)

    await page.getByLabel('New password', { exact: true }).fill('short')
    await page.getByLabel('Confirm new password').fill('short')
    await page.getByRole('button', { name: 'Save and continue' }).click()
    await expect(page.locator('.error-summary')).toContainText('at least')

    const chosen = 'a-brand-new-passphrase'
    await page.getByLabel('New password', { exact: true }).fill(chosen)
    await page.getByLabel('Confirm new password').fill(chosen)
    await page.getByRole('button', { name: 'Save and continue' }).click()
    await expect(page).toHaveURL(/\/survey$/)

    await page.getByRole('button', { name: 'Sign out' }).click()
    await logIn(page, participant.username, chosen)
    await expect(page).toHaveURL(/\/survey(\?welcome=1)?$/)
  })

  test('an admin creates accounts in bulk and gets their temporary passwords once', async ({ page }) => {
    const names = [uniq('bulk-'), uniq('bulk-')]
    await adminLogIn(page)
    await page.goto('/admin/collections/users')
    // Payload adds the list's query parameters after load; let that settle before navigating away.
    await expect(page).toHaveURL(/limit=/)
    await page.getByRole('link', { name: 'Create accounts in bulk' }).click()
    await expect(page).toHaveURL(/\/admin\/accounts\/bulk$/, { timeout: 60_000 })
    await page.getByLabel('Usernames').fill(`${names.join('\n')}\nNot Valid!`)
    await page.getByLabel('Cohort (optional)').fill('e2e bulk')
    await page.getByRole('button', { name: 'Create accounts' }).click()
    const result = page.locator('.shifts-bulk__result')
    await expect(result.getByRole('heading', { level: 2 })).toHaveText('2 created, 1 skipped')
    const password = (await result.getByRole('row', { name: new RegExp(names[0]) }).locator('code').textContent())!
    await expectAccessible(page, '.shifts-bulk')

    await page.context().clearCookies()
    await logIn(page, names[0], password)
    await expect(page).toHaveURL(/\/change-password$/)
  })
})
