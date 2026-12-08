import { Link } from 'react-router-dom'
import { useApi, DEPT_NAMES, type Breakdown, type InsightReport, type Page, type Summary } from '../lib/api'
import { inTen, int, lpa, pct, pp, when } from '../lib/format'
import { ErrorState, Loading, PageHead, Section, Empty } from '../components/ui'
import { RangeChart, Sparkline, StandingLegend, TrendChart, standing } from '../components/charts'
import { useAuth } from '../lib/auth'
import { Reveal } from '../components/motion'
import { RollingNumber } from '../components/fx'
import { PHOTOS } from '../lib/images'

export default function Briefing() {
  const { can } = useAuth()
  const s = useApi<Summary>('/api/v1/analytics/summary')
  const years = useApi<Breakdown>('/api/v1/analytics/breakdown', { by: 'batch_year' })
  const depts = useApi<Breakdown>('/api/v1/analytics/breakdown', { by: 'department' })
  const reports = useApi<Page<{ id: number; created_at: string; created_by: string; n_insights: number }>>('/api/v1/insights', { limit: 1 })
  const latestId = reports.data?.items[0]?.id
  const latest = useApi<InsightReport>(latestId ? `/api/v1/insights/${latestId}` : null)
  const rec = useApi<{ companies: { company: string; tier: string; offers: number }[] }>('/api/v1/analytics/recruiters')

  if (s.isPending) return <><PageHead kicker="Overview" title="Loading the season…" /><Loading rows={6} chart /></>
  if (s.isError && !s.data) return <ErrorState error={s.error} retry={() => s.refetch()} />
  const sum = s.data!
  if (!sum.students) {
    return (
      <>
        <PageHead kicker="Overview" title="No completed seasons yet." />
        <Empty title="Nothing to report until data arrives." action={can('upload') ? <Link className="btn primary" to="/intake">Upload a season file</Link> : undefined}>
          Rates are calculated from batches whose placement season has closed. Ask a placement officer to upload records.
        </Empty>
      </>
    )
  }

  const yrs = (years.data?.groups ?? []).filter((g) => !g.suppressed)
  const latestYr = yrs[yrs.length - 1]
  const prevYr = yrs[yrs.length - 2]
  const rate = sum.placement_rate!
  const ds = (depts.data?.groups ?? []).filter((g) => !g.suppressed)
  const below = ds.filter((d) => standing(d.ci95_low!, d.ci95_high!, rate) === 'below').map((d) => d.group)
  const cur = sum.current_batch
  const top = latest.data?.insights.filter((i) => i.severity !== 'info').slice(0, 3) ?? []

  const share = cur.placed_so_far / Math.max(1, cur.students)
  const companies = rec.data?.companies ?? []
  return (
    <>
      <PageHead
        kicker={`Overview · completed batches ${yrs[0]?.group ?? ''}–${latestYr?.group ?? ''}`}
        title={latestYr ? <>Batch {latestYr.group} closed at {pct(latestYr.placement_rate)} placed.</> : <>About {inTen(rate)} students were placed.</>}
        dek={<>
          Across {int(sum.students)} students in completed seasons, <strong>{pct(rate)}</strong> received at least one offer.
          {latestYr && prevYr && <> That is {pp(latestYr.placement_rate! - prevYr.placement_rate!)} on batch {prevYr.group}.</>}
          {below.length > 0 && <> {below.map((b) => DEPT_NAMES[b] ?? b).join(', ')} {below.length > 1 ? 'are' : 'is'} clearly below the campus average.</>}
        </>}
      />

      <div className="kpis">
        <Reveal className="kpi" tilt>
          <div className="hero-label">Placement rate · completed batches</div>
          <div className="kpi-v"><RollingNumber text={`${(rate * 100).toFixed(1)}%`} /></div>
          <div className="kpi-f">95% interval {pct(sum.placement_rate_ci95![0])} – {pct(sum.placement_rate_ci95![1])}</div>
          <Sparkline values={yrs.map((y) => y.placement_rate!)} width={200} height={30} />
        </Reveal>
        <Reveal className="kpi" delay={80} tilt>
          <div className="hero-label">Median package</div>
          <div className="kpi-v"><RollingNumber text={`₹${(sum.median_package_lpa ?? 0).toFixed(1)} L`} /></div>
          <div className="kpi-f">Best offer per placed student · highest {lpa(sum.max_package_lpa)}</div>
        </Reveal>
        <Reveal className="kpi" delay={160} tilt>
          <div className="hero-label">Recruiters</div>
          <div className="kpi-v"><RollingNumber text={String(sum.recruiters ?? 0)} /></div>
          <div className="kpi-f">{int(sum.total_offers)} offers · {int(sum.multi_offer_students)} students with 2+</div>
        </Reveal>
        <Reveal className="kpi" delay={240} tilt>
          <div className="hero-label">Batch {cur.batch_year} so far</div>
          <div className="kpi-v"><RollingNumber text={int(cur.placed_so_far)} /><small> / {int(cur.students)}</small></div>
          <div className="meter" role="img" aria-label={`${pct(share)} placed so far`}><span style={{ width: `${share * 100}%` }} /></div>
          <div className="kpi-f">{pct(share)} placed; the season runs until May</div>
        </Reveal>
      </div>

      {companies.length > 0 && (
        <div className="marquee" aria-label="Recruiters with offers on record">
          <span className="marquee-label">Recruiters on record</span>
          <div className="marquee-track" tabIndex={0} role="region" aria-label="Companies hiring">
            <ul>
              {[...companies, ...companies].map((c, i) => (
                <li key={i} aria-hidden={i >= companies.length}>
                  <b>{c.company}</b><span className={`tier t-${c.tier.replace(' ', '-').toLowerCase()}`}>{c.tier}</span><span className="faint">{c.offers}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="cols-2">
        <Section idx="01" title="Placement rate by batch" note="Share of students placed each year. The shaded band is the likely range; the line is the overall average.">
          {years.isPending ? <Loading chart rows={0} /> : years.isError && !years.data ? <ErrorState error={years.error} retry={() => years.refetch()} /> : (
            <TrendChart label="Placement rate by batch" reference={rate} referenceLabel={`avg ${pct(rate)}`}
              data={yrs.map((g) => ({ x: Number(g.group), y: g.placement_rate!, lo: g.ci95_low, hi: g.ci95_high, n: g.students }))} />
          )}
        </Section>
        <Section idx="02" title="Branches compared with the average" note="Each dot is a branch. The line around it is its likely range. Hover for numbers.">
          {depts.isPending ? <Loading chart rows={0} /> : depts.isError && !depts.data ? <ErrorState error={depts.error} retry={() => depts.refetch()} /> : (
            <>
              <StandingLegend />
              <RangeChart label="Placement rate by department" reference={rate}
                data={ds.map((d) => ({ key: d.group, label: DEPT_NAMES[d.group] ?? d.group, value: d.placement_rate!, lo: d.ci95_low!, hi: d.ci95_high!, n: d.students,
                  extra: <><span className="t-k">median</span> {lpa(d.median_package_lpa)}</> }))} />
            </>
          )}
        </Section>
      </div>

      <Section idx="03" title="Latest insight report"
        right={<Link className="btn sm" to="/reports">All reports</Link>}
        note={latest.data ? `Report №${latest.data.id} · ${when(latest.data.created_at)} · ${latest.data.insights.length} findings` : undefined}>
        {reports.isPending || (latestId && latest.isPending) ? <Loading rows={3} /> : !latestId ? (
          <Empty title="No report has been generated yet." action={can('run:insights') ? <Link className="btn" to="/reports">Generate the first report</Link> : undefined}>
            Insight reports turn the statistics into ranked findings with recommendations.
          </Empty>
        ) : (
          <div>
            {top.map((i, k) => (
              <div className="insight" key={k} style={{ gridTemplateColumns: '48px 1fr', padding: '18px 0' }}>
                <div className="no" style={{ fontSize: 26 }}>{k + 1}</div>
                <div>
                  <span className={`tag ${i.severity}`}>{i.severity === 'high' ? 'Act on' : 'Watch'}</span>
                  <h3 style={{ fontSize: 19 }}>{i.title}</h3>
                  <p className="muted" style={{ margin: 0 }}>{i.finding}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <section className="explore" aria-labelledby="explore-title">
        <div className="section-head"><h2 className="section-title" id="explore-title">Go deeper</h2></div>
        <div className="explore-grid">
          {EXPLORE.filter((e) => !e.perm || can(e.perm)).map((e, i) => (
            <Link key={e.to} to={e.to} className="explore-card" style={{ transitionDelay: `${i * 40}ms` }}>
              <img src={e.src} alt="" loading="lazy" style={{ objectPosition: e.pos }} />
              <span className="explore-shade" aria-hidden />
              <span className="explore-copy">
                <span className="explore-k">{e.k}</span>
                <span className="explore-t">{e.t}</span>
                <span className="explore-go" aria-hidden>→</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}

const EXPLORE: { to: string; k: string; t: string; src: string; pos?: string; perm?: string }[] = [
  { to: '/cohorts', k: 'Cohorts', t: 'Compare departments, CGPA bands and internships', src: PHOTOS.walk, pos: 'center 40%' },
  { to: '/evidence', k: 'Evidence', t: 'What actually moves the placement rate', src: PHOTOS.library, pos: 'center 45%' },
  { to: '/outlook', k: 'Outlook', t: 'Where the current batch is heading', src: PHOTOS.techPark, pos: 'center 55%' },
  { to: '/reports', k: 'Insight reports', t: 'Ranked findings for the CDC meeting', src: PHOTOS.auditorium, pos: 'center 40%' },
  { to: '/support', k: 'Support list', t: 'Students to follow up with this season', src: PHOTOS.portrait, pos: 'center 25%', perm: 'read:at_risk' },
  { to: '/intake', k: 'Upload results', t: 'Add the latest drive sheet', src: PHOTOS.codingLab, pos: 'center 45%', perm: 'upload' },
]
