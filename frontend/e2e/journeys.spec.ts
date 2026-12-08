import { expect, test } from '@playwright/test'
import path from 'node:path'
import { PAGES, settled, signIn, watchErrors } from './helpers'

const MESSY = path.resolve(import.meta.dirname, '../../data/sample_upload_messy.csv')

test('wrong access key is refused with a readable message', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('pa_…').fill('not-a-real-key')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('That key was not recognised')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
})

test('reviewer sees aggregates only; student-level pages are hidden and blocked', async ({ page }) => {
  const errors = watchErrors(page)
  await signIn(page, 'Department coordinator')
  await settled(page)
  await expect(page.locator('h1.headline')).toContainText('placed')
  await expect(page.locator('main')).toContainText('%')
  const nav = page.getByRole('navigation', { name: 'Main' })
  for (const hidden of ['Support list', 'Students', 'Upload results', 'Audit & settings']) {
    await expect(nav.getByRole('link', { name: new RegExp(hidden) })).toHaveCount(0)
  }
  // typing the URL directly must not reveal student data
  await page.goto('/support')
  await expect(page.locator('table.data tbody tr')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('every page renders without errors for the administrator', async ({ page }) => {
  const errors = watchErrors(page)
  await signIn(page, 'CDC administrator')
  for (const p of PAGES) {
    await page.goto(p.path)
    await settled(page)
    await expect(page.locator('.kicker').first()).toContainText(p.kicker)
  }
  expect(errors).toEqual([])
})

test('officer uploads a messy file and sees every defect with its reason', async ({ page }) => {
  await signIn(page, 'Placement officer')
  await page.getByRole('link', { name: /Upload results/ }).click()
  await page.locator('input[type=file]').setInputFiles(MESSY)
  await page.getByRole('button', { name: 'Check and import' }).click()
  const receipt = page.locator('.receipt')
  await expect(receipt).toBeVisible()
  await expect(receipt.locator('div.bad .v')).toHaveText('6')
  const reasons = page.locator('table.data').first()
  for (const why of ['cgpa: 11.4 outside [0, 10]', "department: 'ARCH'", 'student_ref: required',
    "aptitude_score: 'abc' is not a valid int", 'batch_year: 1999 outside', 'company: required']) {
    await expect(reasons).toContainText(why)
  }
})

test('officer generates an insight report and it lands in the archive', async ({ page }) => {
  await signIn(page, 'Placement officer')
  await page.goto('/reports')
  await settled(page)
  const before = await page.locator('.report-list li').count()
  await page.getByLabel('Note for this run (optional)').fill('e2e run')
  await page.getByRole('button', { name: 'Generate new report' }).click()
  await expect(page.getByRole('button', { name: 'Download JSON' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Archive')).toBeVisible()
  await expect(page.locator('.report-list li')).toHaveCount(before + 1)
  await expect(page.locator('article').first()).toBeVisible()
})

test('Ctrl+K palette jumps to a page; deep links survive a reload', async ({ page }) => {
  await signIn(page, 'Placement officer')
  await settled(page)
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog', { name: 'Jump to' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Search').fill('outlook')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/outlook$/)
  await settled(page)
  await page.reload()
  await settled(page)
  await expect(page.locator('.kicker').first()).toContainText('Outlook')
})

test('administrator finds the upload and the report in the audit trail', async ({ page }) => {
  await signIn(page, 'CDC administrator')
  await page.goto('/controls')
  await settled(page)
  const table = page.locator('table.data').first()
  await expect(table).toContainText('upload.completed')
  await expect(table).toContainText('insights.run')
  await page.getByRole('tab', { name: /settings/i }).click()
  await expect(page.getByText(/smallest group/i).first()).toBeVisible()
})

test('theme toggle switches to dark and the choice persists', async ({ page }) => {
  await signIn(page, 'Department coordinator')
  const html = page.locator('html')
  for (let i = 0; i < 3 && (await html.getAttribute('data-theme')) !== 'dark'; i++) {
    await page.getByRole('button', { name: /theme/i }).click()
  }
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
})

test('narrow screen: navigation stays usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, 'Placement officer')
  await settled(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Cohorts/ }).click()
  await settled(page)
  const wide = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > vw + 1 && !e.closest('.table-wrap, .nav-groups, .page-head'))
      .slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className} right=${Math.round(e.getBoundingClientRect().right)}`)
  })
  expect(wide, `elements wider than the 390px screen: ${wide.join(', ')}`).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
})

test('student sees only their own status; staff pages are hidden and blocked', async ({ page }) => {
  const errors = watchErrors(page)
  await signIn(page, 'Student')
  await settled(page)
  await expect(page).toHaveURL(/\/me$/)
  await expect(page.locator('.kicker').first()).toContainText('My status')
  await expect(page.locator('h1.headline')).toContainText('placed')
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.locator('.nav-link')).toHaveText([/My status/, /About & terms/, /Feedback/])
  await expect(page.getByRole('heading', { name: 'Your offers' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tips to improve your chances' })).toBeVisible()
  // typing a staff address leads back to the student's own page
  for (const path of ['/', '/cohorts', '/students', '/support', '/controls']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/me$/)
  }
  expect(errors).toEqual([])
})

test('administrator issues a key that opens one student record', async ({ page }) => {
  await signIn(page, 'CDC administrator')
  await page.goto('/students')
  await settled(page)
  const ref = (await page.locator('table.data tbody tr').first().locator('td').first().innerText()).trim()
  await page.goto('/controls')
  await settled(page)
  await page.getByRole('tab', { name: /People/ }).click()
  await page.getByLabel('Username').fill('student.e2e')
  await page.getByLabel('Role').selectOption('student')
  await page.getByLabel('Student’s register number').fill(ref)
  await page.getByRole('button', { name: 'Create' }).click()
  const key = (await page.locator('.mono[style*="break-all"]').innerText()).trim()
  expect(key).toMatch(/^pa_/)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByPlaceholder('pa_…').fill(key)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await settled(page)
  await expect(page.locator('.kicker').first()).toContainText(ref)
})
