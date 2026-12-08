import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi, DEPARTMENTS, DEPT_NAMES, type RiskRow } from '../lib/api'
import { feature, pct } from '../lib/format'
import { Empty, ErrorState, Loading, PageHead, Section, Seg, Select } from '../components/ui'
import { ProbMeter } from '../components/charts'

type Resp = { available: boolean; reason?: string; scored: number; flagged: number; threshold: number; model_cv_auc: number; notice: string; total: number; items: RiskRow[] }

export default function Support() {
  const [dept, setDept] = useState<string | ''>('')
  const [view, setView] = useState<'flagged' | 'all'>('flagged')
  const [q, setQ] = useState('')
  const r = useApi<Resp>('/api/v1/analytics/at-risk', { department: dept || undefined, limit: 200 })
  const rows = useMemo(() => (r.data?.items ?? [])
    .filter((s) => view === 'all' || s.flag)
    .filter((s) => !q || s.student_ref.toLowerCase().includes(q.toLowerCase())), [r.data, view, q])

  const factorCount = useMemo(() => {
    const c: Record<string, number> = {}
    for (const s of r.data?.items.filter((x) => x.flag) ?? []) for (const f of s.weakest_factors) c[f] = (c[f] ?? 0) + 1
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4)
  }, [r.data])

  return (
    <>
      <PageHead kicker="Support list · current batch" title="Students to follow up with"
        dek="Students in the current batch who are not yet placed and may need extra help. Use it to plan mentoring, never to stop anyone from applying." />

      <div className="note" style={{ marginTop: 24 }}>
        <b>How to use this list.</b> {r.data?.notice ?? 'For counsellor review only.'} Each time this page is opened it is recorded in the audit trail.
      </div>

      {r.isPending ? <Loading rows={8} /> : r.isError && !r.data ? <ErrorState error={r.error} retry={() => r.refetch()} /> :
        !r.data?.available ? <Empty title="No model available yet.">{r.data?.reason}</Empty> : (
          <>
            <div className="stat-strip" style={{ marginTop: 28 }}>
              <div className="stat"><div className="label">Unplaced, scored</div><div className="value">{r.data.scored}</div></div>
              <div className="stat"><div className="label">Below {pct(r.data.threshold, 0)} estimated chance</div><div className="value" style={{ color: 'var(--accent)' }}>{r.data.flagged}</div></div>
              <div className="stat"><div className="label">Most common weak spots</div>
                <div style={{ marginTop: 8 }}>{factorCount.map(([f, n]) => <span className="chip" key={f}>{feature(f)} · {n}</span>)}</div></div>
              <div className="stat"><div className="label">Model AUC</div><div className="value">{r.data.model_cv_auc.toFixed(2)}</div><div className="foot">see Evidence</div></div>
            </div>

            <Section title="The list" right={
              <div className="toolbar">
                <label className="field"><span>Find a student</span><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Student ref" /></label>
                <Select label="Department" value={dept} onChange={(v) => setDept(v as string)} options={[{ value: '', label: 'All' }, ...DEPARTMENTS.map((d) => ({ value: d, label: DEPT_NAMES[d] }))]} />
                <div className="field"><span>Show</span><Seg label="Show" value={view} onChange={setView} options={[{ value: 'flagged', label: 'Flagged' }, { value: 'all', label: 'All unplaced' }]} /></div>
              </div>
            }>
              {rows.length === 0 ? <Empty title={view === 'flagged' ? 'Nobody is flagged for this selection.' : 'No unplaced students match.'} /> : (
                <div className="table-wrap" tabIndex={0}>
                  <table className="data" style={{ minWidth: 1040 }}>
                    <thead><tr><th>Student</th><th>Department</th><th>Estimated chance of an offer</th><th className="r">CGPA</th><th className="r">Internships</th><th className="r">Backlogs</th><th className="r">Aptitude</th><th>Weakest factors</th></tr></thead>
                    <tbody>
                      {rows.map((s) => (
                        <tr key={s.student_ref}>
                          <td className="mono"><Link to={`/students?ref=${s.student_ref}`}>{s.student_ref}</Link></td>
                          <td>{s.department}</td>
                          <td><ProbMeter p={s.probability} threshold={r.data!.threshold} /></td>
                          <td className="r num">{s.cgpa.toFixed(2)}</td>
                          <td className="r num">{s.internships}</td>
                          <td className="r num">{s.backlogs}</td>
                          <td className="r num">{s.aptitude_score ?? '–'}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{s.weakest_factors.map((f) => <span className="chip" key={f}>{feature(f)}</span>)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="figure-caption">{rows.length} shown. The black tick on each bar marks the {pct(r.data.threshold, 0)} review threshold (set by an administrator).</div>
                </div>
              )}
            </Section>
          </>
        )}
    </>
  )
}
