import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { PAGES, animationsDone, settled, signIn } from './helpers'

type Row = { theme: string; page: string; id: string; impact: string; nodes: number; help: string; examples: string[] }
const ex = (v: { nodes: { target: unknown; failureSummary?: string }[] }) =>
  v.nodes.slice(0, 4).map((n) => `${String(n.target)} :: ${(n.failureSummary ?? '').split(String.fromCharCode(10)).slice(1).join(' ').trim()}`)
const rows: Row[] = []

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility scan (WCAG 2.1 AA), ${theme} theme`, async ({ page }) => {
    test.setTimeout(180_000) // 13 screens, each scanned in full
    await page.addInitScript((t) => localStorage.setItem('pl-theme', t), theme)
    // Scanned with reduced motion so axe measures the settled page, not words mid-reveal or images mid-wipe.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('h2.login-title')).toBeVisible()
    await animationsDone(page)
    const login = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    login.violations.forEach((v) => rows.push({ theme, page: '/login', id: v.id, impact: v.impact ?? '', nodes: v.nodes.length, help: v.help, examples: ex(v) }))
    await signIn(page, 'CDC administrator')
    for (const p of PAGES) {
      await page.goto(p.path)
      await settled(page)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      r.violations.forEach((v) => rows.push({ theme, page: p.path, id: v.id, impact: v.impact ?? '', nodes: v.nodes.length, help: v.help, examples: ex(v) }))
    }
    // the student's own page
    await page.getByRole('button', { name: 'Sign out' }).click()
    await signIn(page, 'Student')
    await settled(page)
    const me = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    me.violations.forEach((v) => rows.push({ theme, page: '/me', id: v.id, impact: v.impact ?? '', nodes: v.nodes.length, help: v.help, examples: ex(v) }))
    const out = path.resolve(import.meta.dirname, `../../docs/results/a11y-${theme}.json`)
    fs.writeFileSync(out, JSON.stringify(rows.filter((r) => r.theme === theme), null, 2))
    const blocking = rows.filter((r) => r.theme === theme && (r.impact === 'serious' || r.impact === 'critical'))
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([])
  })
}
