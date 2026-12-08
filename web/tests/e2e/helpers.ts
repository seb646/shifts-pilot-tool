import AxeBuilder from '@axe-core/playwright'
import { type APIRequestContext, expect, type Page, request } from '@playwright/test'

const run = Math.random().toString(36).slice(2, 7)
let n = 0
export const uniq = (prefix: string) => `${prefix}${run}${++n}`.toLowerCase()
export const PASSWORD = 'correct-horse-battery'

const baseURL = process.env.E2E_BASE_URL || `http://localhost:${process.env.E2E_PORT || 3000}`

/** An API client logged in as the seeded admin (from SEED_ADMIN_* env vars). */
export async function adminApi(): Promise<APIRequestContext> {
  return apiAs(process.env.SEED_ADMIN_USERNAME!, process.env.SEED_ADMIN_PASSWORD!)
}

export async function apiAs(username: string, password: string): Promise<APIRequestContext> {
  const anon = await request.newContext({ baseURL })
  const res = await anon.post('/api/users/login', { data: { username, password } })
  expect(res.ok(), `login as ${username}`).toBe(true)
  const { token } = await res.json()
  await anon.dispose()
  // Token auth: cookie auth from a non-browser client is ignored by Payload's CSRF check.
  return request.newContext({ baseURL, extraHTTPHeaders: { Authorization: `JWT ${token}` } })
}

export async function createCode(api: APIRequestContext, data: Record<string, unknown> = {}) {
  const code = uniq('E2E-').toUpperCase()
  const res = await api.post('/api/signup-codes', { data: { code, cohort: 'e2e', ...data } })
  expect(res.ok(), await res.text()).toBe(true)
  return (await res.json()).doc as { id: number; code: string }
}

export async function createUser(api: APIRequestContext, role: string) {
  const username = uniq(`${role}-`)
  const res = await api.post('/api/users', { data: { username, password: PASSWORD, role } })
  expect(res.ok(), await res.text()).toBe(true)
  return { ...(await res.json()).doc, password: PASSWORD } as {
    id: number
    username: string
    password: string
  }
}

export async function signUp(page: Page, code: string, username = uniq('p-')) {
  await page.goto('/signup')
  await page.getByLabel('Signup code').fill(code)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByLabel(/consent form/).check()
  await page.getByRole('button', { name: 'Start the survey' }).click()
  return username
}

export async function logIn(page: Page, username: string, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function expectNoSeriousAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

/** The form's error summary (Next also renders an empty role="alert" route announcer). */
export const errorSummary = (page: Page) => page.locator('.error-summary')
