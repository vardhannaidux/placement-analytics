import { Link } from 'react-router-dom'
import { DEPT_NAMES, useApi } from '../lib/api'
import { lpa, pct } from '../lib/format'
import { Empty, ErrorState, Loading, PageHead, Section } from '../components/ui'
import { Reveal } from '../components/motion'

type Status = {
  student_ref: string
  batch_year: number
  department: string
  season: 'in_progress' | 'completed'
  placed: boolean
  offers: { company: string; tier: string; package_lpa: number; offer_date: string | null }[]
  best_package_lpa: number | null
  profile: { cgpa: number; backlogs: number; internships: number; certifications: number; projects: number; aptitude_score: number | null; communication_score: number | null }
  cgpa_band: string
  comparison: { overall_rate: number | null; department_rate: number | null; cgpa_band_rate: number | null; batches: number[] }
  tips: { key: string; text: string }[]
}

const BAND_WORDS: Record<string, string> = { '<6': 'below 6', '6-7': '6 to 7', '7-8': '7 to 8', '8-9': '8 to 9', '9+': '9 or above' }

/** A student's own page: their offers, how students like them have done, and what could help. Nothing about anyone else. */
export default function MyStatus() {
  const r = useApi<Status>('/api/v1/me/status')
  if (r.isPending) return <><PageHead kicker="My status" title="Loading your record…" /><Loading rows={4} /></>
  if (r.isError || !r.data) return <><PageHead kicker="My status" title="My placement status" /><ErrorState error={r.error} retry={() => r.refetch()} /></>
  const d = r.data
  const branch = DEPT_NAMES[d.department] ?? d.department
  const p = d.profile
  const c = d.comparison
  const years = c.batches.length ? `${c.batches[0]}–${c.batches[c.batches.length - 1]}` : ''

  const title = d.placed
    ? <>You are placed. Congratulations!</>
    : d.season === 'in_progress' ? <>You are not placed yet. The season is still on.</> : <>You were not placed through campus.</>
  const bars = [
    { label: `${branch} students`, v: c.department_rate },
    { label: `Students with CGPA ${BAND_WORDS[d.cgpa_band] ?? d.cgpa_band}`, v: c.cgpa_band_rate },
    { label: 'All students', v: c.overall_rate },
  ]

  return (
    <>
      <PageHead kicker={`My status · ${d.student_ref}`} title={title}
        dek={<>Batch {d.batch_year} · {branch}. This page shows only your own record. If something looks wrong, tell the placement cell; they keep it up to date after each drive.</>} />

      <div className="kpis me-kpis">
        <Reveal className="kpi">
          <div className="hero-label">Status</div>
          <div className="kpi-v">{d.placed ? 'Placed' : 'Not yet'}</div>
          <div className="kpi-f">{d.season === 'in_progress' ? 'Placement season in progress' : 'Placement season finished'}</div>
        </Reveal>
        <Reveal className="kpi" delay={80}>
          <div className="hero-label">Offers</div>
          <div className="kpi-v">{d.offers.length}</div>
          <div className="kpi-f">{d.offers.length ? `Best: ${d.offers[0].company}` : 'None recorded yet'}</div>
        </Reveal>
        <Reveal className="kpi" delay={160}>
          <div className="hero-label">Best salary</div>
          <div className="kpi-v">{d.best_package_lpa ? `₹${d.best_package_lpa.toFixed(1)} L` : '–'}</div>
          <div className="kpi-f">{d.best_package_lpa ? 'Lakhs per year' : 'Shown once you get an offer'}</div>
        </Reveal>
        <Reveal className="kpi" delay={240}>
          <div className="hero-label">CGPA</div>
          <div className="kpi-v">{p.cgpa.toFixed(2)}</div>
          <div className="kpi-f">Out of 10</div>
        </Reveal>
      </div>

      <Section idx="01" title="Your offers">
        {d.offers.length === 0 ? (
          <Empty title="No offers recorded yet.">
            When you get an offer, the placement cell adds it here after the drive results come in.
          </Empty>
        ) : (
          <div className="table-wrap" tabIndex={0}>
            <table className="data">
              <thead><tr><th>Company</th><th>Offer type</th><th className="r">Salary</th><th>Date</th></tr></thead>
              <tbody>{d.offers.map((o) => (
                <tr key={o.company}>
                  <td><b>{o.company}</b></td>
                  <td><span className={`tier t-${o.tier.replace(' ', '-').toLowerCase()}`}>{o.tier}</span></td>
                  <td className="r num">{lpa(o.package_lpa)}</td>
                  <td className="num">{o.offer_date ?? '–'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="cols-2">
        <Section idx="02" title="How students like you did" note={`Share of students placed in finished batches ${years}. This is about groups, not a prediction for you.`}>
          <ul className="me-bars">
            {bars.map((b) => (
              <li key={b.label}>
                <div className="me-bar-top"><span>{b.label}</span><b className="num">{b.v === null ? 'Too few to show' : pct(b.v, 0)}</b></div>
                <div className="me-track" aria-hidden><span style={{ width: `${Math.round((b.v ?? 0) * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        </Section>

        <Section idx="03" title={d.placed ? 'What next' : 'Tips to improve your chances'}>
          {d.placed ? (
            <ul className="me-tips">
              <li>Read your offer letter carefully and reply before the deadline.</li>
              <li>Ask the placement cell about the rules for applying to more companies after an offer.</li>
              <li>Keep your marks up: most offers depend on finishing the degree without backlogs.</li>
            </ul>
          ) : (
            <ul className="me-tips">
              {d.tips.map((t) => <li key={t.key}>{t.text}</li>)}
              <li>Talk to the placement cell about upcoming drives you can apply for.</li>
            </ul>
          )}
        </Section>
      </div>

      <Section idx="04" title="Your record" note="These details come from the placement cell’s records. You cannot edit them here.">
        <dl className="me-profile">
          {[
            ['Register number', d.student_ref], ['Batch', String(d.batch_year)], ['Branch', branch],
            ['CGPA', p.cgpa.toFixed(2)], ['Backlogs', String(p.backlogs)], ['Internships', String(p.internships)],
            ['Projects', String(p.projects)], ['Certifications', String(p.certifications)],
            ['Aptitude score', p.aptitude_score === null ? '–' : `${p.aptitude_score} / 100`],
            ['Communication score', p.communication_score === null ? '–' : `${p.communication_score} / 100`],
          ].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="me-help">Not sure what a word means? See <Link to="/about">About &amp; terms</Link>.</p>
      </Section>
    </>
  )
}
