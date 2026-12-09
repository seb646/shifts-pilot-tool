import { expect, test } from '@playwright/test'

import {
  adminApi,
  apiAs,
  createCode,
  createUser,
  errorSummary,
  expectNoSeriousAxeViolations,
  logIn,
  signUp,
  uniq,
} from './helpers'

test.describe('signup codes', () => {
  test('a code limited to 2 uses admits two participants and refuses a third', async ({
    browser,
  }) => {
    const admin = await adminApi()
    const { code } = await createCode(admin, { maxUses: 2 })

    for (let i = 0; i < 2; i++) {
      const context = await browser.newContext()
      const page = await context.newPage()
      await signUp(page, code)
      await expect(page).toHaveURL(/\/survey\/intake$/)
      await context.close()
    }

    const context = await browser.newContext()
    const page = await context.newPage()
    await signUp(page, code)
    await expect(errorSummary(page)).toContainText('reached its limit')
    await expect(page).toHaveURL(/\/signup$/)
    await context.close()
  })

  test('expired and inactive codes are refused', async ({ page }) => {
    const admin = await adminApi()
    const expired = await createCode(admin, {
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    })
    const inactive = await createCode(admin, { active: false })

    await signUp(page, expired.code)
    await expect(errorSummary(page)).toContainText('expired')
    await signUp(page, inactive.code)
    await expect(errorSummary(page)).toContainText('no longer active')
  })
})

test.describe('roles', () => {
  test('a participant cannot open /admin or read another user through the API', async ({
    page,
  }) => {
    const admin = await adminApi()
    const other = await createUser(admin, 'participant')
    const { code } = await createCode(admin)
    await signUp(page, code)
    await expect(page).toHaveURL(/\/survey\/intake$/)

    await page.goto('/admin')
    await expect(page.getByText(/unauthorized|not allowed/i).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Signup Codes' })).toHaveCount(0)

    // Call the API from inside the page so the participant's session cookie is used.
    const result = await page.evaluate(async (otherId) => {
      const other = await fetch(`/api/users/${otherId}`)
      const list = await (await fetch('/api/users')).json()
      return { otherStatus: other.status, listed: list.docs.map((d: { id: number }) => d.id) }
    }, other.id)
    expect([403, 404]).toContain(result.otherStatus)
    expect(result.listed).toHaveLength(1)
    expect(result.listed).not.toContain(other.id)
  })

  test('a researcher can view but not edit or delete users', async () => {
    const admin = await adminApi()
    const researcher = await createUser(admin, 'researcher')
    const target = await createUser(admin, 'participant')
    const api = await apiAs(researcher.username, researcher.password)

    expect((await api.get(`/api/users/${target.id}`)).status()).toBe(200)
    expect((await api.patch(`/api/users/${target.id}`, { data: { cohort: 'x' } })).status()).toBe(
      403,
    )
    expect((await api.delete(`/api/users/${target.id}`)).status()).toBe(403)
  })

  test('staff signing in on the participant page are sent to the admin panel', async ({ page }) => {
    const admin = await adminApi()
    const researcher = await createUser(admin, 'researcher')
    await logIn(page, researcher.username, researcher.password)
    await expect(page).toHaveURL(/\/admin/)
  })
})

test.describe('withdrawal', () => {
  test('withdrawing files a request for admins and blocks the survey', async ({ page }) => {
    const admin = await adminApi()
    const { code } = await createCode(admin)
    const username = await signUp(page, code)
    await expect(page).toHaveURL(/\/survey\/intake$/)

    await page.locator('#main').getByRole('link', { name: 'Withdraw from the study' }).click()
    await page.getByRole('button', { name: 'Withdraw from the study' }).click()
    await expect(errorSummary(page)).toContainText('Tick the box')
    await page.getByLabel(/I understand/).check()
    await page.getByRole('button', { name: 'Withdraw from the study' }).click()
    await expect(page.getByRole('heading', { name: 'Withdrawal requested' })).toBeVisible()

    await page.goto('/survey')
    await expect(page.getByRole('heading', { name: /withdrawn from the study/ })).toBeVisible()

    const users = await (await admin.get(`/api/users?where[username][equals]=${username}`)).json()
    const userId = users.docs[0].id
    expect(users.docs[0].status).toBe('withdrawal_requested')
    const requests = await (
      await admin.get(`/api/withdrawal-requests?where[user][equals]=${userId}`)
    ).json()
    expect(requests.docs).toHaveLength(1)
    expect(requests.docs[0].status).toBe('open')
  })
})

test.describe('login', () => {
  test('repeated wrong passwords lock the account', async ({ page }) => {
    const admin = await adminApi()
    const user = await createUser(admin, 'participant')
    for (let i = 0; i < 5; i++) {
      await logIn(page, user.username, 'wrong-password-123')
      await expect(errorSummary(page)).toBeVisible()
    }
    await logIn(page, user.username, user.password)
    await expect(errorSummary(page)).toContainText('temporarily locked')
  })

  test('a participant can sign out and back in', async ({ page }) => {
    const admin = await adminApi()
    const { code } = await createCode(admin)
    const username = await signUp(page, code, uniq('back-'))
    await expect(page).toHaveURL(/\/survey\/intake$/)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('status')).toContainText('signed out')
    await page.goto('/survey')
    await expect(page).toHaveURL(/\/login$/)
    await logIn(page, username)
    await expect(page).toHaveURL(/\/survey\?welcome=1$/)
    await expect(page.getByRole('heading', { name: 'You’re partway through the survey' })).toBeVisible()
    await page.getByRole('link', { name: 'Resume survey' }).click()
    await expect(page).toHaveURL(/\/survey\/intake$/)
  })
})

test.describe('accessibility', () => {
  test('participant pages have no serious axe violations', async ({ page }) => {
    for (const path of ['/', '/signup', '/login']) {
      await page.goto(path)
      await expectNoSeriousAxeViolations(page)
    }
    await page.goto('/signup')
    await page.getByRole('button', { name: 'Start the survey' }).click()
    await expect(errorSummary(page)).toBeVisible()
    await expectNoSeriousAxeViolations(page)

    const admin = await adminApi()
    const { code } = await createCode(admin)
    await signUp(page, code)
    for (const path of ['/survey', '/withdraw']) {
      await page.goto(path)
      await expectNoSeriousAxeViolations(page)
    }
  })
})
