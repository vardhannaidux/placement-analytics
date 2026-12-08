import { expect, type Page } from '@playwright/test'

export const PAGES = [
  { path: '/', kicker: 'Overview' },
  { path: '/cohorts', kicker: 'Cohorts' },
  { path: '/evidence', kicker: 'Evidence' },
  { path: '/outlook', kicker: 'Outlook' },
  { path: '/reports', kicker: 'Insight reports' },
  { path: '/support', kicker: 'Support list' },
  { path: '/students', kicker: 'Student records' },
  { path: '/intake', kicker: 'Data intake' },
  { path: '/controls', kicker: 'Audit & settings' },
  { path: '/feedback', kicker: 'Feedback' },
  { path: '/about', kicker: 'About' },
]

/** Collects uncaught page errors and console errors so a test can assert there were none. */
export function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  return errors
}

export async function signIn(page: Page, label: 'Placement officer' | 'Department coordinator' | 'CDC administrator' | 'Student') {
  await page.goto('/')
  await page.getByRole('button', { name: new RegExp(`^${label}`) }).click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}

/** Waits until the page has its real heading (not a skeleton) and no loading placeholders. */
export async function settled(page: Page) {
  await expect(page.locator('h1.headline')).toBeVisible()
  await expect(page.locator('.skel')).toHaveCount(0, { timeout: 20_000 })
  await page.waitForLoadState('networkidle')
  await animationsDone(page)
}

/** Entrance fades must finish, otherwise axe measures colours half-transparent. */
export async function animationsDone(page: Page) {
  await page.waitForFunction(() => document.getAnimations()
    .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity || a.timeline !== document.timeline))
}
