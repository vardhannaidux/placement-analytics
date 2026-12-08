import { Fragment, useEffect, useState } from 'react'
import { request, useApi, useMutate, type Page } from '../lib/api'
import { ago, when } from '../lib/format'
import { ROLE_LABEL } from '../lib/auth'
import { Empty, ErrorState, FieldErrors, Loading, PageHead, Pager, Select, Toast } from '../components/ui'

type Event = { id: number; request_id: string | null; username: string | null; action: string; entity: string | null; entity_id: string | null; detail: string | null; created_at: string }
type User = { id: number; username: string; role: string; active: number; created_at: string; student_ref?: string | null }
type Cfg = Record<string, string>
const ACTIONS = ['', 'upload.completed', 'upload.failed', 'student.created', 'student.updated', 'offer.created', 'insights.run', 'at_risk.viewed', 'config.updated', 'user.created', 'user.deactivated']

export default function Controls() {
  const [tab, setTab] = useState<'audit' | 'settings' | 'access'>('audit')
  const [toast, setToast] = useState<string | null>(null)
  return (
    <>
      <PageHead kicker="Audit & settings" title="Audit log and settings"
        dek="Every upload, edit, report and support-list view is recorded here. Change settings and access keys from the tabs below." />
      <div className="tabs" role="tablist" style={{ marginTop: 28 }}>
        {(['audit', 'settings', 'access'] as const).map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {{ audit: 'Audit trail', settings: 'Settings', access: 'People & keys' }[t]}
          </button>
        ))}
      </div>
      {tab === 'audit' && <Audit />}
      {tab === 'settings' && <Settings onSaved={setToast} />}
      {tab === 'access' && <Access onSaved={setToast} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  )
}

function Audit() {
  const [action, setAction] = useState('')
  const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const a = useApi<Page<Event>>('/api/v1/audit', { action: action || undefined, limit: 30, offset })
  return (
    <>
      <div className="toolbar" style={{ marginBottom: 16 }}>
        <Select label="Action" value={action} onChange={(v) => { setAction(String(v)); setOffset(0) }} options={ACTIONS.map((x) => ({ value: x, label: x || 'All actions' }))} />
      </div>
      {a.isPending ? <Loading rows={10} /> : a.isError && !a.data ? <ErrorState error={a.error} retry={() => a.refetch()} /> :
        a.data!.items.length === 0 ? <Empty title="No events match." /> : (
          <>
            <table className="data">
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Subject</th><th>Request</th></tr></thead>
              <tbody>{a.data!.items.map((e) => (
                <Fragment key={e.id}>
                  <tr className="clickable" onClick={() => setOpen(open === e.id ? null : e.id)}>
                    <td className="num" title={when(e.created_at)}>{ago(e.created_at)}</td>
                    <td>{e.username ?? <span className="faint">system</span>}</td>
                    <td className="mono">{e.action}</td>
                    <td className="mono">{e.entity}{e.entity_id ? ` · ${e.entity_id}` : ''}</td>
                    <td className="mono faint">{e.request_id?.slice(0, 8)}</td>
                  </tr>
                  {open === e.id && e.detail && (
                    <tr><td colSpan={5}><pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap', background: 'var(--surface)', padding: 12, border: '1px solid var(--rule)' }}>{JSON.stringify(JSON.parse(e.detail), null, 2)}</pre></td></tr>
                  )}
                </Fragment>
              ))}</tbody>
            </table>
            <Pager total={a.data!.total} limit={30} offset={offset} onChange={setOffset} />
          </>
        )}
    </>
  )
}

const FIELDS: { key: string; label: string; hint: string; type: 'int' | 'float'; step?: string }[] = [
  { key: 'current_batch_year', label: 'Current batch year', hint: 'Batches before this year count as completed seasons.', type: 'int' },
  { key: 'min_cell_size', label: 'Smallest group shown', hint: 'Groups with fewer students are hidden in aggregates.', type: 'int' },
  { key: 'significance_level', label: 'Significance level', hint: 'How strict reports are. Smaller means only the strongest patterns appear.', type: 'float', step: '0.001' },
  { key: 'at_risk_threshold', label: 'Support-list threshold', hint: 'Students below this estimated chance are flagged for review.', type: 'float', step: '0.01' },
  { key: 'audit_retention_days', label: 'Audit retention (days)', hint: 'Older audit events are purged by the daily job.', type: 'int' },
]

function Settings({ onSaved }: { onSaved: (m: string) => void }) {
  const c = useApi<Cfg>('/api/v1/config')
  const [form, setForm] = useState<Cfg>({})
  useEffect(() => { if (c.data) setForm(c.data) }, [c.data])
  const save = useMutate((body: Record<string, number>) => request<Cfg>('PUT', '/api/v1/config', { body }))
  if (c.isPending) return <Loading rows={5} />
  if (c.isError && !c.data) return <ErrorState error={c.error} retry={() => c.refetch()} />
  const changed = FIELDS.filter((f) => form[f.key] !== c.data![f.key])
  return (
    <form style={{ maxWidth: 640, display: 'grid', gap: 18 }} onSubmit={async (e) => {
      e.preventDefault()
      await save.mutateAsync(Object.fromEntries(changed.map((f) => [f.key, Number(form[f.key])])))
      onSaved(`${changed.length} setting${changed.length > 1 ? 's' : ''} saved and audited`)
    }}>
      {FIELDS.map((f) => (
        <label className="field" key={f.key}>
          <span>{f.label}</span>
          <input className="input" type="number" step={f.step ?? '1'} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} style={{ maxWidth: 200 }} />
          <span className="hint">{f.hint}</span>
        </label>
      ))}
      <div style={{ display: 'flex', gap: 10 }}>
        <button className="btn primary" disabled={!changed.length || save.isPending}>{save.isPending ? 'Saving…' : `Save ${changed.length || ''} change${changed.length === 1 ? '' : 's'}`}</button>
        {changed.length > 0 && <button type="button" className="btn ghost" onClick={() => setForm(c.data!)}>Discard</button>}
      </div>
      {save.isError && <FieldErrors error={save.error} />}
    </form>
  )
}

function Access({ onSaved }: { onSaved: (m: string) => void }) {
  const u = useApi<{ items: User[] }>('/api/v1/users')
  const [name, setName] = useState('')
  const [role, setRole] = useState('viewer')
  const [ref, setRef] = useState('')
  const [issued, setIssued] = useState<{ username: string; api_key: string } | null>(null)
  const create = useMutate((b: { username: string; role: string; student_ref?: string }) => request<{ username: string; api_key: string }>('POST', '/api/v1/users', { body: b }), ['/api/v1/users'])
  const deactivate = useMutate((n: string) => request('PATCH', `/api/v1/users/${n}/deactivate`), ['/api/v1/users'])
  return (
    <div className="cols-3-2">
      <div>
        {u.isPending ? <Loading rows={4} /> : u.isError && !u.data ? <ErrorState error={u.error} retry={() => u.refetch()} /> : (
          <table className="data">
            <thead><tr><th>User</th><th>Role</th><th>Since</th><th>Status</th><th></th></tr></thead>
            <tbody>{u.data!.items.map((x) => (
              <tr key={x.id}>
                <td>{x.username}</td><td>{ROLE_LABEL[x.role]}{x.student_ref && <span className="faint mono"> · {x.student_ref}</span>}</td><td className="num">{when(x.created_at)}</td>
                <td>{x.active ? 'Active' : <span className="faint">Deactivated</span>}</td>
                <td className="r">{x.active ? <button className="btn sm ghost" onClick={async () => {
                  if (!confirm(`Deactivate ${x.username}? Their key will stop working immediately.`)) return
                  await deactivate.mutateAsync(x.username)
                  onSaved(`${x.username} deactivated`)
                }}>Deactivate</button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {deactivate.isError && <FieldErrors error={deactivate.error} />}
      </div>
      <div>
        <form style={{ display: 'grid', gap: 12 }} onSubmit={async (e) => {
          e.preventDefault()
          const r = await create.mutateAsync(role === 'student' ? { username: name, role, student_ref: ref.trim() } : { username: name, role })
          setIssued(r)
          setName('')
          setRef('')
        }}>
          <h3 className="section-title">Issue a new key</h3>
          <label className="field"><span>Username</span><input className="input" value={name} onChange={(e) => setName(e.target.value.toLowerCase())} placeholder="e.g. hod.mech" required /></label>
          <Select label="Role" value={role} onChange={(v) => setRole(String(v))} options={[{ value: 'viewer', label: 'Department coordinator' }, { value: 'analyst', label: 'Placement officer' }, { value: 'admin', label: 'CDC administrator' }, { value: 'student', label: 'Student' }]} />
          {role === 'student' && (
            <label className="field"><span>Student’s register number</span>
              <input className="input mono" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="e.g. RA2311003010001" required />
              <span className="hint">The student will see only this record.</span></label>
          )}
          <div><button className="btn primary" disabled={create.isPending || !name || (role === 'student' && !ref.trim())}>Create</button></div>
          {create.isError && <FieldErrors error={create.error} />}
        </form>
        {issued && (
          <div className="note" style={{ marginTop: 18 }}>
            <b>Key for {issued.username}. Copy it now: it is not stored and won’t be shown again.</b>
            <div className="mono" style={{ marginTop: 8, wordBreak: 'break-all', userSelect: 'all' }}>{issued.api_key}</div>
            <button className="btn sm" style={{ marginTop: 8 }} onClick={() => navigator.clipboard?.writeText(issued.api_key)}>Copy</button>
          </div>
        )}
      </div>
    </div>
  )
}
