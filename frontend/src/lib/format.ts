export const pct = (x: number | null | undefined, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? '–' : `${(x * 100).toFixed(d)}%`)
export const pp = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)} pts`
export const lpa = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `₹${x.toFixed(2)} L`)
export const int = (x: number | null | undefined) => (x === null || x === undefined ? '–' : x.toLocaleString('en-IN'))
export const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

export function when(iso: string | null | undefined) {
  if (!iso) return '–'
  const d = new Date(iso.includes('T') || iso.includes('+') ? iso : iso.replace(' ', 'T') + 'Z')
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function ago(iso: string | null | undefined) {
  if (!iso) return ''
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z').getTime()
  const s = Math.round((Date.now() - d) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

const FEATURE_NAMES: Record<string, string> = {
  cgpa: 'CGPA', backlogs: 'Backlogs', internships: 'Internships', certifications: 'Certifications',
  projects: 'Projects', aptitude_score: 'Aptitude score', communication_score: 'Communication score',
}
export const feature = (f: string) => FEATURE_NAMES[f] ?? (f.startsWith('dept_') ? `Dept: ${f.slice(5)}` : titleCase(f))

/** Numbers as words for lead sentences: 0.70 -> "seven in ten" */
export function inTen(x: number) {
  const n = Math.round(x * 10)
  const w = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n]
  return n === 10 ? 'nearly all' : `${w} in ten`
}
