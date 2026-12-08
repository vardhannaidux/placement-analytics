import { useState } from 'react'
import { useApi, DEPARTMENTS, DEPT_NAMES, COMPLETED_BATCHES, type Breakdown, type Summary, type TrendBy } from '../lib/api'
import { int, lpa, pct } from '../lib/format'
import { Empty, ErrorState, Loading, PageHead, Section, Seg, Select } from '../components/ui'
import { BarList, MiniTrend, RangeChart, StandingLegend, TierBar } from '../components/charts'

type Dim = 'department' | 'batch_year' | 'cgpa_band' | 'internship_group' | 'backlog_group'
const DIMS: { value: Dim; label: string; ordered: boolean }[] = [
  { value: 'department', label: 'Department', ordered: false },
  { value: 'batch_year', label: 'Batch', ordered: true },
  { value: 'cgpa_band', label: 'CGPA band', ordered: true },
  { value: 'internship_group', label: 'Internships', ordered: false },
  { value: 'backlog_group', label: 'Backlogs', ordered: false },
]
const CGPA_ORDER = ['<6', '6-7', '7-8', '8-9', '9+']

function groupLabel(dim: Dim, g: string) {
  if (dim === 'department') return DEPT_NAMES[g] ?? g
  if (dim === 'cgpa_band') return `CGPA ${g}`
  if (dim === 'internship_group') return g === 'no internship' ? 'No internship' : 'At least one internship'
  if (dim === 'backlog_group') return g === 'no backlogs' ? 'No backlogs' : 'Has backlogs'
  return g
}

export default function Cohorts() {
  const [dim, setDim] = useState<Dim>('department')
  const [batch, setBatch] = useState<number | ''>('')
  const [dept, setDept] = useState<string | ''>('')
  const params = { by: dim, batch_year: batch || undefined, department: dept || undefined }
  const b = useApi<Breakdown>('/api/v1/analytics/breakdown', params)
  const s = useApi<Summary>('/api/v1/analytics/summary', { batch_year: batch || undefined, department: dept || undefined })
  const multiples = useApi<TrendBy>('/api/v1/analytics/trend-by', { by: 'department' })
  const rec = useApi<{ companies: { company: string; tier: string; offers: number; median_package: number }[]; tiers: { tier: string; offers: number; median_package: number }[] }>(
    '/api/v1/analytics/recruiters', { batch_year: batch || undefined, department: dept || undefined })

  const meta = DIMS.find((d) => d.value === dim)!
  let groups = (b.data?.groups ?? [])
  if (dim === 'cgpa_band') groups = [...groups].sort((a, c) => CGPA_ORDER.indexOf(a.group) - CGPA_ORDER.indexOf(c.group))
  else if (!meta.ordered) groups = [...groups].sort((a, c) => (c.placement_rate ?? -1) - (a.placement_rate ?? -1))
  const shown = groups.filter((g) => !g.suppressed)
  const hidden = groups.filter((g) => g.suppressed)
  const ref = s.data?.placement_rate ?? 0
  const scope = [batch ? `batch ${batch}` : 'all completed batches', dept ? DEPT_NAMES[dept] : 'all departments'].join(' · ')

  const allPts = (multiples.data?.groups ?? []).flatMap((g) => g.points.filter((p) => !p.suppressed).map((p) => p.rate!))
  const mDomain: [number, number] = allPts.length ? [Math.max(0, Math.floor((Math.min(...allPts) - 0.05) * 10) / 10), Math.min(1, Math.ceil((Math.max(...allPts) + 0.05) * 10) / 10)] : [0, 1]

  return (
    <>
      <PageHead kicker="Cohorts" title="Placement by cohort"
        dek="Compare branches, batches, CGPA, internships and backlogs. Each rate shows a likely range, so you can see which gaps are real." />

      <Section title="Compare by" right={
        <div className="toolbar">
          <Select label="Batch" value={batch} onChange={(v) => setBatch(v as number | '')}
            options={[{ value: '', label: 'All completed' }, ...COMPLETED_BATCHES.map((y) => ({ value: y, label: String(y) }))]} />
          <Select label="Department" value={dept} onChange={(v) => setDept(v as string)}
            options={[{ value: '', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d, label: DEPT_NAMES[d] }))]} />
        </div>
      }>
        <Seg label="Group by" value={dim} onChange={setDim} options={DIMS.map(({ value, label }) => ({ value, label }))} />
        <div style={{ marginTop: 24 }}>
          {b.isPending ? <Loading chart rows={0} /> : b.isError && !b.data ? <ErrorState error={b.error} retry={() => b.refetch()} /> :
            shown.length === 0 ? <Empty title="No group is large enough to show.">Try a wider filter. Groups under {b.data?.min_cell_size} students are hidden to protect privacy.</Empty> : (
              <div className="cols-3-2">
                <div>
                  <StandingLegend />
                  <RangeChart label={`Placement rate by ${meta.label}`} reference={ref} referenceLabel="Average" keepOrder={meta.ordered}
                    data={shown.map((g) => ({ key: g.group, label: groupLabel(dim, g.group), value: g.placement_rate!, lo: g.ci95_low!, hi: g.ci95_high!, n: g.students,
                      extra: <><span className="t-k">avg CGPA</span> {g.avg_cgpa}</> }))} />
                  <div className="figure-caption">Scope: {scope}. Average {pct(ref)} across {int(s.data?.students)} students.
                    {hidden.length > 0 && ` ${hidden.length} group(s) under ${b.data?.min_cell_size} students not shown.`}</div>
                </div>
                <div className="table-wrap" tabIndex={0}>
                  <table className="data">
                    <thead><tr><th>{meta.label}</th><th className="r">Students</th><th className="r">Placed</th><th className="r">Median pkg</th></tr></thead>
                    <tbody>
                      {groups.map((g) => (
                        <tr key={g.group}>
                          <td>{groupLabel(dim, g.group)}</td>
                          <td className="r num">{g.students}</td>
                          <td className="r num">{g.suppressed ? <span className="faint">hidden</span> : pct(g.placement_rate)}</td>
                          <td className="r num">{g.suppressed ? '' : lpa(g.median_package_lpa)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>
      </Section>

      <Section idx="02" title="Each branch, year by year" note="Same scale in every panel. The grey line is the overall average; the last dot turns red when the latest batch is clearly below it.">
        {multiples.isPending ? <Loading chart rows={0} /> : multiples.isError && !multiples.data ? <ErrorState error={multiples.error} retry={() => multiples.refetch()} /> : (
          <div className="multiples">
            {[...(multiples.data?.groups ?? [])].sort((a, c) => c.rate - a.rate).map((g) => (
              <div className="multiple" key={g.group}>
                <h4>{DEPT_NAMES[g.group] ?? g.group}<span>{pct(g.rate)} overall</span></h4>
                <MiniTrend label={`${g.group} placement rate by batch`} overall={multiples.data!.overall_rate ?? 0} domain={mDomain}
                  points={g.points.filter((p) => !p.suppressed).map((p) => ({ x: p.batch_year, y: p.rate!, lo: p.ci95_low, hi: p.ci95_high }))} />
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section idx="03" title="Who is hiring" note={`Offers made, ${scope}. A student with two offers counts twice.`}>
        {rec.isPending ? <Loading rows={6} /> : rec.isError && !rec.data ? <ErrorState error={rec.error} retry={() => rec.refetch()} /> :
          !rec.data?.companies.length ? <Empty title="No offers recorded for this selection." /> : (
            <div className="cols-3-2">
              <BarList label="Offers by recruiter" format={(v) => `${v} offers`}
                data={rec.data.companies.slice(0, 10).map((c) => ({ key: c.company, label: c.company, value: c.offers, note: `${c.tier} · median ₹${c.median_package} L` }))} />
              <div>
                <div className="hero-label">Offers by CDC category</div>
                <TierBar tiers={rec.data.tiers} />
                <table className="data" style={{ marginTop: 22 }}>
                  <thead><tr><th>Tier</th><th className="r">Offers</th><th className="r">Median pkg</th></tr></thead>
                  <tbody>{['Super Dream', 'Dream', 'Mass'].map((t) => {
                    const r = rec.data!.tiers.find((x) => x.tier === t)
                    return r ? <tr key={t}><td>{t}</td><td className="r num">{r.offers}</td><td className="r num">{lpa(r.median_package)}</td></tr> : null
                  })}</tbody>
                </table>
              </div>
            </div>
          )}
      </Section>
    </>
  )
}
