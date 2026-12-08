import { useState } from 'react'
import { request, useApi, useMutate, type InsightReport, type Page } from '../lib/api'
import { ago, when } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Empty, ErrorState, FieldErrors, Loading, PageHead, Toast } from '../components/ui'

type Row = { id: number; created_at: string; created_by: string; n_insights: number; duration_ms: number }
const SEV = { high: 'Act on', medium: 'Watch', info: 'Note' }

export default function Reports() {
  const { can } = useAuth()
  const list = useApi<Page<Row>>('/api/v1/insights', { limit: 50 })
  const [sel, setSel] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const id = sel ?? list.data?.items[0]?.id ?? null
  const rep = useApi<InsightReport>(id ? `/api/v1/insights/${id}` : null)
  const run = useMutate((n: string) => request<InsightReport>('POST', '/api/v1/insights/run', { body: { note: n || null } }), ['/api/v1/insights'])

  const generate = async () => {
    const r = await run.mutateAsync(note)
    setSel(r.id)
    setNote('')
    setToast(`Report №${r.id} ready: ${r.insights.length} findings in ${Math.round(r.duration_ms ?? 0)} ms`)
  }

  const download = () => {
    if (!rep.data) return
    const blob = new Blob([JSON.stringify(rep.data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `insight-report-${rep.data.id}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHead kicker="Insight reports" title="Insight reports"
        dek="Each report looks at every finished year, keeps only the patterns that are real and suggests a next step for each. Old reports stay here for reference."
        aside={can('run:insights') ? (
          <form onSubmit={(e) => { e.preventDefault(); generate() }} style={{ display: 'grid', gap: 8, minWidth: 280 }}>
            <label className="field"><span>Note for this run (optional)</span>
              <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. before Monday’s T&P meeting" />
            </label>
            <button className="btn primary" disabled={run.isPending}>{run.isPending ? 'Reading the seasons…' : 'Generate new report'}</button>
            {run.isError && <FieldErrors error={run.error} />}
          </form>
        ) : undefined} />

      {list.isPending ? <Loading rows={6} /> : list.isError && !list.data ? <ErrorState error={list.error} retry={() => list.refetch()} /> :
        list.data!.items.length === 0 ? (
          <Empty title="No reports yet.">{can('run:insights') ? 'Generate the first one with the button above.' : 'A placement officer can generate one; it will appear here.'}</Empty>
        ) : (
          <div className="cols-side" style={{ marginTop: 32 }}>
            <aside>
              <div className="hero-label">Archive</div>
              <ul className="report-list">
                {list.data!.items.map((r) => (
                  <li key={r.id}>
                    <button aria-current={r.id === id} onClick={() => setSel(r.id)}>
                      <div className="rl-t">Report №{r.id}</div>
                      <div className="rl-m">{when(r.created_at)} · {r.created_by} · {r.n_insights} findings</div>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <article>
              {rep.isPending ? <Loading rows={8} /> : rep.isError && !rep.data ? <ErrorState error={rep.error} retry={() => rep.refetch()} /> : rep.data && (
                <div className="fade-in" key={rep.data.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, borderBottom: '1px solid var(--rule-strong)', paddingBottom: 14 }}>
                    <div>
                      <div className="mono faint">Report №{rep.data.id} · {when(rep.data.created_at)} · {ago(rep.data.created_at)}</div>
                      {rep.data.params?.note && <div style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', fontSize: 17, marginTop: 4 }}>“{rep.data.params.note}”</div>}
                      {rep.data.generated_for && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                        Based on {rep.data.generated_for.students.toLocaleString('en-IN')} students in batches {rep.data.generated_for.completed_batches.join(', ')}.</div>}
                    </div>
                    <button className="btn sm" onClick={download}>Download JSON</button>
                  </div>
                  {rep.data.warning && <div className="note" style={{ marginTop: 16 }}>{rep.data.warning}</div>}
                  {rep.data.insights.map((i, k) => (
                    <div className="insight" key={k}>
                      <div className="no">{String(k + 1).padStart(2, '0')}</div>
                      <div>
                        <span className={`tag ${i.severity}`}>{SEV[i.severity]}</span>
                        <h3>{i.title}</h3>
                        <p className="muted">{i.finding}</p>
                        <p className="action">{i.recommendation}</p>
                        <details>
                          <summary>Evidence</summary>
                          <pre>{JSON.stringify(i.evidence, null, 2)}</pre>
                        </details>
                      </div>
                    </div>
                  ))}
                  {rep.data.caveat && <p className="faint" style={{ fontSize: 12.5, marginTop: 20, fontStyle: 'italic' }}>{rep.data.caveat}</p>}
                </div>
              )}
            </article>
          </div>
        )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  )
}
