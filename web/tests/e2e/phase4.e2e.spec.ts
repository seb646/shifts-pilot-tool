import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { adminApi, apiAs, createUser, uniq } from './helpers'

async function adminLogin(page: Page) {
  await page.goto('/admin/login')
  await page.getByLabel('Username').fill(process.env.SEED_ADMIN_USERNAME!)
  await page.getByLabel('Password').fill(process.env.SEED_ADMIN_PASSWORD!)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(/\/admin$/)
}

/** Wait for the sidebar to open on load (NavEnhancer) so the page stops moving before clicks. */
async function settled(page: Page) {
  await expect(page.locator('.template-default--nav-open')).toBeVisible()
}

/** Axe on the library's own components (Payload's admin chrome is outside this project). */
async function expectAccessible(page: Page, selector: string) {
  const results = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}

test.describe('themed admin panel', () => {
  test('the dashboard shows pilot numbers, what needs attention and the library', async ({ page }) => {
    await adminLogin(page)
    const dash = page.locator('.shifts-dash')
    await expect(dash.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()
    for (const label of ['Participants', 'Submitted', 'In progress', 'Withdrawal requests'])
      await expect(dash.locator('.shifts-stat__label', { hasText: label })).toBeVisible()
    await expect(dash.getByRole('heading', { name: 'Needs attention' })).toBeVisible()
    await expect(dash.getByRole('heading', { name: 'Recent activity' })).toBeVisible()
    await expect(dash.getByRole('heading', { name: 'Literature library' })).toBeVisible()
    await expectAccessible(page, '.shifts-dash')
  })

  test('the sidebar has the SHIFTS mark, a Dashboard link and the regrouped sections', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 })
    await adminLogin(page)
    const nav = page.locator('.nav')
    await expect(nav.getByRole('img', { name: 'SHIFTS admin home' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    for (const group of ['Pilot', 'Survey', 'Library', 'System'])
      await expect(nav.locator('.nav-group__label', { hasText: group })).toBeVisible()
    await expect(nav.locator('.shifts-nav-footer')).toContainText(`Signed in as ${process.env.SEED_ADMIN_USERNAME}`)
    await expect(nav.getByRole('link', { name: 'Log out' })).toHaveAttribute('href', '/admin/logout')
    await expectAccessible(page, '.nav')
  })

  test('on a laptop-width screen the sidebar starts open and the top bar is hidden', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await adminLogin(page)
    await page.goto('/admin/collections/signup-codes')
    await expect(page.locator('.template-default--nav-open')).toBeVisible()
    await expect(page.locator('.nav').getByRole('img', { name: 'SHIFTS admin home' })).toBeVisible()
    await expect(page.locator('.app-header')).toBeHidden()
    // Closing it is remembered for the tab, and the top bar comes back to reopen it.
    await page.getByRole('button', { name: 'Close Menu' }).first().click()
    await expect(page.locator('.template-default--nav-open')).toHaveCount(0)
    await page.reload()
    await expect(page.locator('.app-header')).toBeVisible()
    await expect(page.locator('.template-default--nav-open')).toHaveCount(0)
  })

  test('open withdrawal requests show as a count in the sidebar', async ({ page }) => {
    const admin = await adminApi()
    const user = await createUser(admin, 'participant')
    const res = await admin.post('/api/withdrawal-requests', {
      data: { user: user.id, requestedAt: new Date().toISOString(), status: 'open' },
    })
    expect(res.ok(), await res.text()).toBe(true)
    await page.setViewportSize({ width: 1600, height: 1000 })
    await adminLogin(page)
    const link = page.locator('#nav-withdrawal-requests')
    await expect(link).toHaveAttribute('data-count', /^\d+$/)
  })

  test('status columns show labelled pills', async ({ page }) => {
    await adminLogin(page)
    await page.goto('/admin/collections/responses')
    await expect(page.locator('.status-pill').first()).toBeVisible()
    await page.goto('/admin/collections/signup-codes')
    await expect(
      page.locator('.status-pill', { hasText: /^(Active|Expires soon|Expired|Used up|Off)$/ }).first(),
    ).toBeVisible()
  })
})

test.describe('literature library admin', () => {
  test('the Documents list shows status counts and links to the import page', async ({ page }) => {
    await adminLogin(page)
    await page.goto('/admin/collections/documents')
    await settled(page)
    // Payload rewrites the list URL with its defaults after load; wait so it can't undo the click.
    await page.waitForURL(/limit=/)
    const header = page.locator('.library-header')
    await expect(header.getByRole('link', { name: /^Embedded \d+$/ })).toBeVisible()
    await header.getByRole('link', { name: /^Failed \d+$/ }).click()
    await expect(page).toHaveURL(/where.*status.*failed/)
    await expect(header.getByRole('link', { name: /^Failed \d+$/ })).toHaveAttribute('aria-current', 'page')
    await expectAccessible(page, '.library-header')
    await page.locator('.list-header').getByRole('link', { name: 'Import spreadsheet' }).click()
    await expect(page.getByRole('heading', { name: 'Import library spreadsheet' })).toBeVisible()
  })

  test('the import page previews a spreadsheet without writing anything', async ({ page }) => {
    await adminLogin(page)
    await page.goto('/admin/library/import')
    const title = `E2E preview page ${uniq('t')}`
    const csv = `Agency,Title,URL,PDF?\nNSERC,${title},https://example.org/${uniq('p')},no\n`
    await page.getByLabel('Spreadsheet(s), .xlsx or .csv').setInputFiles({
      name: 'preview.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    })
    await page.getByRole('button', { name: 'Preview' }).click()
    const report = page.locator('.library-import__report')
    await expect(report.getByRole('heading', { name: 'Preview (nothing written)' })).toBeVisible()
    await expect(report).toContainText('1 rows: 1 to create')
    await expect(report.getByText(title).first()).toBeVisible()
    await expectAccessible(page, '.library-import__form')
    await expectAccessible(page, '.library-import__report')

    const admin = await adminApi()
    const found = await (await admin.get(`/api/documents?where[title][equals]=${encodeURIComponent(title)}`)).json()
    expect(found.totalDocs).toBe(0)
  })

  test('a document page offers Retry processing to admins', async ({ page }) => {
    const admin = await adminApi()
    const created = await admin.post('/api/documents', {
      data: { title: `E2E web page ${uniq('d')}`, type: 'web', sourceUrl: 'https://example.org/e2e' },
    })
    expect(created.ok(), await created.text()).toBe(true)
    const { doc } = await created.json()
    try {
      await adminLogin(page)
      await page.goto(`/admin/collections/documents/${doc.id}`)
      await expect(page.getByRole('button', { name: 'Retry processing' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Re-fetch page' })).toBeVisible()
    } finally {
      await admin.delete(`/api/documents/${doc.id}`)
    }
  })

  test('participants can’t read the library or import into it', async () => {
    const admin = await adminApi()
    const participant = await createUser(admin, 'participant')
    const api = await apiAs(participant.username, participant.password)
    expect((await api.get('/api/documents')).status()).toBe(403)
    expect((await api.get('/api/chunks')).status()).toBe(403)
    const imported = await api.post('/api/documents/import', {
      multipart: { sheets: { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('Title\nx\n') } },
    })
    expect(imported.status()).toBe(403)
  })
})
