import { expect, type Page } from '@playwright/test'

import { adminApi, createCode, signUp } from './helpers'

/** Signs up a new participant and opens the first survey section. */
export async function startSurvey(page: Page) {
  const admin = await adminApi()
  const { code } = await createCode(admin)
  const username = await signUp(page, code)
  // Joining the study is step 1: signup goes straight to the first section.
  await expect(page).toHaveURL(/\/survey\/intake$/)
  return username
}

export type Intake = {
  institution?: 'University of Toronto' | 'York University'
  disciplines: string[]
  humanData: 'Yes' | 'No' | 'Unsure'
  sites: 'Yes' | 'No' | 'Unsure'
  users: 'Yes' | 'No' | 'Unsure'
}

const group = (page: Page, key: string) => page.locator(`#q-${key.replace(/\./g, '-')}`)

export async function answerIntake(page: Page, intake: Intake) {
  await group(page, 'I.1')
    .getByLabel(intake.institution ?? 'University of Toronto')
    .check()
  for (const d of intake.disciplines) await group(page, 'I.2').getByLabel(d).check()
  await group(page, 'I.3').getByLabel(intake.humanData, { exact: true }).check()
  await group(page, 'I.4').getByLabel(intake.sites, { exact: true }).check()
  await group(page, 'I.5').getByLabel(intake.users, { exact: true }).check()
}

export const question = group

/**
 * Answers every visible question on the page that has no answer yet: rating questions get
 * “I do this sometimes” (3), choice questions their first option.
 */
export async function fillRemaining(page: Page) {
  const names = await page.$$eval(
    '.survey-form input[type=radio], .survey-form input[type=checkbox]',
    (inputs) => {
      const groups = new Map<string, { type: string; checked: boolean; values: string[] }>()
      for (const el of inputs as HTMLInputElement[]) {
        const g = groups.get(el.name) ?? { type: el.type, checked: false, values: [] }
        g.checked ||= el.checked
        g.values.push(el.value)
        groups.set(el.name, g)
      }
      return [...groups.entries()]
        .filter(([, g]) => !g.checked)
        .map(([name, g]) => ({ name, ...g }))
    },
  )
  for (const g of names) {
    const value = g.values.includes('3') ? '3' : g.values[0]
    await page.locator(`.survey-form input[name="${g.name}"][value="${value}"]`).check()
  }
}

export async function waitForSave(page: Page) {
  await expect(page.locator('.save-status')).toHaveText('All answers saved', { timeout: 10_000 })
}

/** Clicks Next and waits for the next page. */
export async function next(page: Page, expected: RegExp) {
  await page.getByRole('button', { name: /^Next: |Review your answers/ }).click()
  await expect(page).toHaveURL(expected)
}

/** Labels in the survey's step list (current, done and upcoming steps alike). */
export const stepNames = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Survey steps' })
    .locator('.step__label')
    .allInnerTexts()
    .then((names) => names.map((n) => n.replace(/\s*\(complete\)$/, '').trim()))
