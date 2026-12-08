import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { request, useApi, useMutate, DEPARTMENTS, DEPT_NAMES, BATCHES, type Page, type Student } from '../lib/api'
import { lpa, when } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Drawer, Empty, ErrorState, FieldErrors, Loading, PageHead, Pager, Select, Toast } from '../components/ui'

const LIMIT = 25

export default function Students() {
  const [params, setParams] = useSearchParams()
  const ref = params.get('ref')
  const [batch, setBatch] = useState<number | ''>('')
  const [dept, setDept] = useState<string | ''>('')
  const [placed, setPlaced] = useState<'' | 'true' | 'false'>('')
  const [offset, setOffset] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const list = useApi<Page<Student>>('/api/v1/students', { batch_year: batch || undefined, department: dept || undefined, placed: placed || undefined, limit: LIMIT, offset })
  const reset = () => setOffset(0)

  return (
    <>
      <PageHead kicker="Student records" title="Student records"
        dek="Students are listed by register number only. Names and contact details are not stored. Select a row to see or add offers." />
      <div className="toolbar" style={{ margin: '28px 0 18px' }}>
        <Select label="Batch" value={batch} onChange={(v) => { setBatch(v as number | ''); reset() }} options={[{ value: '', label: 'All batches' }, ...BATCHES.map((y) => ({ value: y, label: String(y) }))]} />
        <Select label="Department" value={dept} onChange={(v) => { setDept(v as string); reset() }} options={[{ value: '', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d, label: DEPT_NAMES[d] }))]} />
        <Select label="Status" value={placed} onChange={(v) => { setPlaced(v as '' | 'true' | 'false'); reset() }} options={[{ value: '', label: 'Any' }, { value: 'true', label: 'Placed' }, { value: 'false', label: 'Not placed' }]} />
        <form className="field" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('ref'); if (v) setParams({ ref: String(v).trim().toUpperCase() }) }}>
          <span>Open by ref</span>
          <input className="input" name="ref" placeholder="RA2311003010001" />
        </form>
      </div>
      {list.isPending ? <Loading rows={10} /> : list.isError && !list.data ? <ErrorState error={list.error} retry={() => list.refetch()} /> :
        list.data!.items.length === 0 ? <Empty title="No students match these filters." /> : (
          <>
            <div className="table-wrap" tabIndex={0}>
              <table className="data">
                <thead><tr><th>Ref</th><th>Batch</th><th>Dept</th><th className="r">CGPA</th><th className="r">Backlogs</th><th className="r">Internships</th><th className="r">Aptitude</th><th className="r">Offers</th><th className="r">Best package</th></tr></thead>
                <tbody>
                  {list.data!.items.map((s) => (
                    <tr key={s.id} className="clickable" tabIndex={0} onClick={() => setParams({ ref: s.student_ref })} onKeyDown={(e) => e.key === 'Enter' && setParams({ ref: s.student_ref })}>
                      <td className="mono">{s.student_ref}</td><td className="num">{s.batch_year}</td><td>{s.department}</td>
                      <td className="r num">{s.cgpa.toFixed(2)}</td><td className="r num">{s.backlogs}</td><td className="r num">{s.internships}</td>
                      <td className="r num">{s.aptitude_score ?? '–'}</td><td className="r num">{s.n_offers || <span className="faint">0</span>}</td>
                      <td className="r num">{s.best_package ? lpa(s.best_package) : <span className="faint">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager total={list.data!.total} limit={LIMIT} offset={offset} onChange={setOffset} />
          </>
        )}
      <Drawer open={!!ref} onClose={() => setParams({})} label="Student detail">
        {ref && <StudentDetail refId={ref} onSaved={setToast} />}
      </Drawer>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  )
}

function StudentDetail({ refId, onSaved }: { refId: string; onSaved: (m: string) => void }) {
  const { can } = useAuth()
  const s = useApi<Student>(`/api/v1/students/${encodeURIComponent(refId)}`)
  const [form, setForm] = useState({ company: '', company_tier: 'Dream', package_lpa: '', offer_date: new Date().toISOString().slice(0, 10) })
  const add = useMutate((b: typeof form) => request<Student>('POST', `/api/v1/students/${encodeURIComponent(refId)}/offers`, { body: { ...b, package_lpa: Number(b.package_lpa) } }), ['/api/v1/students', '/api/v1/analytics'])

  if (s.isPending) return <Loading rows={8} />
  if (s.isError) return <ErrorState error={s.error} retry={() => s.refetch()} />
  const d = s.data!
  const rows: [string, string | number | null][] = [
    ['Batch', d.batch_year], ['Department', DEPT_NAMES[d.department] ?? d.department], ['CGPA', d.cgpa.toFixed(2)],
    ['10th / 12th', `${d.tenth_pct ?? '–'}% / ${d.twelfth_pct ?? '–'}%`], ['Backlogs', d.backlogs], ['Internships', d.internships],
    ['Certifications', d.certifications], ['Projects', d.projects], ['Aptitude', d.aptitude_score], ['Communication', d.communication_score],
    ['Last updated', when(d.updated_at)],
  ]
  return (
    <div className="fade-in">
      <div className="kicker" style={{ marginTop: 8 }}>Student record</div>
      <h2 className="headline" style={{ fontSize: 36 }}>{d.student_ref}</h2>
      <p className="muted" style={{ margin: '8px 0 20px' }}>{d.offers?.length ? `${d.offers.length} offer${d.offers.length > 1 ? 's' : ''} recorded` : 'No offers recorded yet'}</p>
      <dl className="dl">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="num">{v ?? '–'}</dd></Fragment>)}</dl>

      <h3 className="section-title" style={{ margin: '28px 0 10px' }}>Offers</h3>
      {d.offers?.length ? (
        <table className="data"><thead><tr><th>Company</th><th>Tier</th><th className="r">Package</th><th>Date</th></tr></thead>
          <tbody>{d.offers.map((o) => <tr key={o.id}><td>{o.company}</td><td>{o.tier}</td><td className="r num">{lpa(o.package_lpa)}</td><td className="num">{o.offer_date ?? '–'}</td></tr>)}</tbody>
        </table>
      ) : <p className="faint">None yet.</p>}

      {can('write:students') && (
        <form style={{ marginTop: 28, display: 'grid', gap: 12 }} onSubmit={async (e) => {
          e.preventDefault()
          await add.mutateAsync(form)
          onSaved(`Offer from ${form.company} recorded for ${d.student_ref}`)
          setForm({ ...form, company: '', package_lpa: '' })
        }}>
          <h3 className="section-title">Record an offer</h3>
          <label className="field"><span>Company</span><input className="input" required maxLength={100} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <Select label="Offer type" value={form.company_tier} onChange={(v) => setForm({ ...form, company_tier: String(v) })} options={['Super Dream', 'Dream', 'Mass'].map((t) => ({ value: t, label: t }))} />
            <label className="field"><span>Package (₹ L)</span><input className="input" type="number" step="0.01" min="0.6" max="199" required value={form.package_lpa} onChange={(e) => setForm({ ...form, package_lpa: e.target.value })} /></label>
            <label className="field"><span>Date</span><input className="input" type="date" value={form.offer_date} onChange={(e) => setForm({ ...form, offer_date: e.target.value })} /></label>
          </div>
          <div><button className="btn primary" disabled={add.isPending}>{add.isPending ? 'Saving…' : 'Save offer'}</button></div>
          {add.isError && <FieldErrors error={add.error} />}
        </form>
      )}
    </div>
  )
}
