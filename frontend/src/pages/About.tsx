import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { NAV } from '../nav'
import { PageHead, Section } from '../components/ui'

type Term = { t: string; aka?: string; d: string; e?: string }

/** Every word the dashboard uses, explained without jargon. Grouped so people can scan for what they saw. */
const GLOSSARY: { group: string; terms: Term[] }[] = [
  {
    group: 'The basics',
    terms: [
      { t: 'Placed', d: 'A student who got at least one job offer through campus placement.', e: 'A student with offers from Zoho and TCS counts once as placed.' },
      { t: 'Placement rate', d: 'Out of all students, the share who were placed.', e: '730 placed out of 1,000 students = 73% placement rate.' },
      { t: 'Batch', aka: 'Graduating year', d: 'All students who finish their degree in the same year. A batch is named by its passing-out year.', e: 'Batch 2026 = students graduating in 2026.' },
      { t: 'Current batch', d: 'The batch whose placement season is still going on. Its numbers are not final yet, so it is kept apart from finished batches.' },
      { t: 'Completed batch', d: 'A batch whose placement season is over. Only these are used for averages and comparisons.' },
      { t: 'Branch', aka: 'Department', d: 'The B.Tech programme a student studies, such as CSE, ECE or Mechanical. There are 9 branches.' },
      { t: 'Cohort', d: 'Any group of students we compare, for example one branch, one batch, or everyone with a CGPA between 7 and 8.' },
      { t: 'Overall average', aka: 'Institute average', d: 'The placement rate of all students together. Branches and groups are compared against it.' },
    ],
  },
  {
    group: 'Offers and companies',
    terms: [
      { t: 'Offer', d: 'A job offer a student received from a company during placements. One student can have more than one.' },
      { t: 'Super Dream', d: 'The highest offer type: top companies with the biggest salaries.', e: 'Microsoft, Amazon, PayPal.' },
      { t: 'Dream', d: 'The middle offer type: good companies with above-normal salaries.', e: 'Zoho, Caterpillar, Bosch.' },
      { t: 'Mass', d: 'Offers from large companies that hire many students at a standard salary.', e: 'TCS, Infosys, Wipro.' },
      { t: 'CTC / LPA', d: 'CTC is the yearly salary offered (Cost To Company). LPA means Lakhs Per Annum.', e: '7.5 LPA = ₹7,50,000 a year.' },
      { t: 'Drive', d: 'One company’s hiring process on campus: talk, tests, interviews and results.' },
    ],
  },
  {
    group: 'About students',
    terms: [
      { t: 'CGPA', d: 'The student’s overall grade average, on a scale of 10.' },
      { t: 'CGPA band', d: 'CGPA grouped into ranges so groups can be compared: below 6, 6–7, 7–8, 8–9 and 9 or above.' },
      { t: 'Backlog', aka: 'Arrear', d: 'A subject the student has not yet passed. Many companies do not accept students with backlogs.' },
      { t: 'Internship', d: 'Work experience with a company while still studying.' },
      { t: 'Aptitude score', d: 'The student’s score in the aptitude practice test (maths, reasoning and English).' },
      { t: 'Register number', d: 'The student’s university ID. It is the only thing used to identify a student here; names and phone numbers are never stored.' },
    ],
  },
  {
    group: 'Reading the charts',
    terms: [
      { t: 'Likely range', aka: 'Confidence interval', d: 'The band or line drawn around a rate. Small groups give less certain numbers, so the true rate could sit anywhere in this range. A wide range means “not sure yet”.', e: '58% (likely between 51% and 65%).' },
      { t: 'Clearly above / below average', d: 'The whole likely range of a group sits above (or below) the overall average, so the gap is real and not just luck. Shown in green (above) or red (below).' },
      { t: 'Close to average', d: 'The group’s likely range overlaps the average, so we cannot say it is really different. Shown in grey.' },
      { t: 'Percentage points (pp)', d: 'The plain difference between two percentages.', e: 'From 70% to 75% is +5 percentage points.' },
      { t: 'Median', aka: 'Middle value', d: 'Put everyone’s scores in order and take the one in the middle. Unlike the average, a few very high or low scores do not pull it.' },
      { t: 'Hidden small groups', d: 'Groups with fewer than 5 students are not shown, so no one can work out a single student’s result from a chart.' },
    ],
  },
  {
    group: 'Checks and forecasts',
    terms: [
      { t: 'Real pattern', aka: 'Statistically significant', d: 'A difference big enough that it is very unlikely to be pure chance. Only real patterns appear in reports.' },
      { t: 'p-value', d: 'A number from 0 to 1 that tells how likely a difference this big is to appear by luck alone. Smaller is stronger. Below 0.05 counts as a real pattern.', e: 'p<0.001 means far less than a 1-in-1,000 chance of luck.' },
      { t: 'Link, not cause', d: 'When two things go together (internships and offers), it does not prove one causes the other. Always check with the department before acting.' },
      { t: 'Chance of an offer', aka: 'Odds', d: 'How likely a student is to be placed. The “all factors together” chart shows which things raise or lower that chance.' },
      { t: 'Forecast', d: 'An estimate of the current batch’s final placement rate, based on past batches.' },
      { t: 'Average miss', aka: 'Error', d: 'How far each forecasting method was from the real result in past years. The method with the smallest miss is used.' },
      { t: 'Insight report', d: 'A short list of findings the system creates from the data, each with a suggested next step. Old reports are kept.' },
    ],
  },
  {
    group: 'Using the dashboard safely',
    terms: [
      { t: 'Support list', d: 'Students in the current batch who are not placed yet and may need extra help. It is for planning mentoring only, never for stopping anyone from applying.' },
      { t: 'Access key', d: 'A private code that works like a password and decides what you can see. Given by the CDC administrator.' },
      { t: 'Role', d: 'Your type of account: placement officer, department coordinator, CDC administrator or student. Each role sees different pages.' },
      { t: 'My status', d: 'The student’s own page: their offers, their record, and tips. A student can never see another student’s details.' },
      { t: 'Activity log', aka: 'Audit log', d: 'A record of every upload, edit, report and support-list view: who did it and when.' },
      { t: 'Upload', d: 'Adding a results sheet (CSV file) to the system. Rows with mistakes are shown with the reason, and repeated rows are skipped.' },
      { t: 'CSV file', d: 'A simple spreadsheet file. Excel or Google Sheets can save any sheet as CSV.' },
    ],
  },
]

const ROLES = [
  { r: 'Placement officer', can: 'See everything, upload results, create reports, open the support list and student records.', cannot: 'Change settings or access keys.' },
  { r: 'Department coordinator', can: 'See trends, branches, forecasts and reports.', cannot: 'See any single student’s details or the support list.' },
  { r: 'CDC administrator', can: 'Everything the officer can, plus settings, access keys and the activity log. Gives students their access keys.', cannot: '—' },
  { r: 'Student', can: 'See their own offers, their own record, how students like them did, and tips.', cannot: 'See any other student, the support list, or any staff page.' },
]

const COLOURS = [
  { c: 'var(--gold)', t: 'Gold', d: 'Super Dream offers and highlights.' },
  { c: 'var(--series)', t: 'Green', d: 'Clearly above the average.' },
  { c: 'var(--accent)', t: 'Red', d: 'Clearly below the average, or the forecast.' },
  { c: 'var(--neutral)', t: 'Grey', d: 'Close to the average, or no real difference.' },
]

const QUESTIONS: { q: string; id: string }[] = [
  { q: 'Am I placed? What offers do I have?', id: 'mystatus' },
  { q: 'How did placements go overall?', id: 'briefing' },
  { q: 'Which branch is doing better or worse?', id: 'cohorts' },
  { q: 'Do internships or CGPA really help?', id: 'evidence' },
  { q: 'How will the current batch end up?', id: 'outlook' },
  { q: 'What should we do next?', id: 'reports' },
  { q: 'Which students need help now?', id: 'support' },
  { q: 'Where do I add new drive results?', id: 'intake' },
]

const STEPS = [
  { n: '1', t: 'Upload', d: 'After each drive, the placement officer uploads the results sheet.' },
  { n: '2', t: 'Understand', d: 'The dashboard turns it into rates, comparisons and a forecast.' },
  { n: '3', t: 'Act', d: 'The team reads the report and plans help for students who need it.' },
]

export default function About() {
  const { can } = useAuth()
  const [q, setQ] = useState('')
  const items = NAV.flatMap((g) => g.items)
  const pages = QUESTIONS.map((x) => ({ ...x, item: items.find((i) => i.id === x.id)! }))
    .filter((x) => x.item && (!x.item.perm || can(x.item.perm)))

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return GLOSSARY
    return GLOSSARY.map((g) => ({ ...g, terms: g.terms.filter((t) => `${t.t} ${t.aka ?? ''} ${t.d} ${t.e ?? ''}`.toLowerCase().includes(s)) }))
      .filter((g) => g.terms.length)
  }, [q])
  const count = shown.reduce((n, g) => n + g.terms.length, 0)

  return (
    <>
      <PageHead kicker="About" title="What this dashboard does, in plain words."
        dek="Placement Analytics keeps every campus drive result in one place, shows how each batch and branch is doing, and points out where students need help. This page explains how it works and what every word means." />

      <Section idx="01" title="How it works">
        <ol className="about-steps">
          {STEPS.map((s) => (
            <li key={s.n}><span className="about-n" aria-hidden>{s.n}</span><div><h3>{s.t}</h3><p>{s.d}</p></div></li>
          ))}
        </ol>
      </Section>

      <div className="cols-2">
        <Section idx="02" title="Which page answers my question?">
          <ul className="about-qs">
            {pages.map((p) => (
              <li key={p.id}><Link to={p.item.path}><span>{p.q}</span><b>{p.item.label} <span aria-hidden>→</span></b></Link></li>
            ))}
          </ul>
        </Section>
        <Section idx="03" title="What the colours mean">
          <ul className="about-colours">
            {COLOURS.map((c) => (
              <li key={c.t}><i style={{ background: c.c }} aria-hidden /><b>{c.t}</b><span>{c.d}</span></li>
            ))}
          </ul>
        </Section>
      </div>

      <Section idx="04" title="Who can see what">
        <div className="table-wrap" tabIndex={0}>
          <table className="data">
            <thead><tr><th>Role</th><th>Can</th><th>Cannot</th></tr></thead>
            <tbody>{ROLES.map((r) => <tr key={r.r}><td><b>{r.r}</b></td><td>{r.can}</td><td>{r.cannot}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>

      <Section idx="05" title="Words used in this dashboard" note={`${count} ${count === 1 ? 'term' : 'terms'}. Search for any word you see on a page.`}
        right={<label className="about-search"><span className="sr-only">Search the word list</span>
          <input className="input" type="search" placeholder="Search a word, e.g. likely range" value={q} onChange={(e) => setQ(e.target.value)} /></label>}>
        {shown.length === 0 ? <p className="about-none">No word matches “{q}”. Try a shorter word.</p> : shown.map((g) => (
          <div className="gloss-group" key={g.group}>
            <h3 className="gloss-h">{g.group}</h3>
            <dl className="gloss">
              {g.terms.map((t) => (
                <div className="gloss-item" key={t.t}>
                  <dt>{t.t}{t.aka && <small>also called {t.aka}</small>}</dt>
                  <dd>{t.d}{t.e && <span className="gloss-e">Example: {t.e}</span>}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </Section>
    </>
  )
}
