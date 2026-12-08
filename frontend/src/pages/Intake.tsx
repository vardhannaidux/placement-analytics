import { useRef, useState } from 'react'
import { request, useApi, useMutate, type Page, type UploadResult } from '../lib/api'
import { when } from '../lib/format'
import { Empty, ErrorState, FieldErrors, Loading, PageHead, Section } from '../components/ui'

type Job = UploadResult & { id: number; status: string; created_at: string; message: string | null }
type JobDetail = Job & { rejected_rows: { row_number: number; errors: string[]; raw: Record<string, string> }[] }

const RECEIPT: [keyof UploadResult, string][] = [
  ['rows_received', 'Rows read'], ['students_new', 'New students'], ['students_updated', 'Records updated'],
  ['offers_new', 'New offers'], ['rows_duplicate', 'Already on file'], ['rows_rejected', 'Rejected'],
]

export default function Intake() {
  const [over, setOver] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [jobId, setJobId] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const jobs = useApi<Page<Job>>('/api/v1/uploads', { limit: 20 })
  const shown = jobId ?? jobs.data?.items[0]?.id ?? null
  const detail = useApi<JobDetail>(shown ? `/api/v1/uploads/${shown}` : null)
  const up = useMutate((f: File) => {
    const fd = new FormData()
    fd.append('file', f)
    return request<UploadResult>('POST', '/api/v1/uploads', { form: fd })
  })

  const pick = (f: File | undefined) => { if (f) { setFile(f); up.reset() } }
  const submit = async () => {
    if (!file) return
    const r = await up.mutateAsync(file)
    setJobId(r.job_id)
    setFile(null)
  }

  return (
    <>
      <PageHead kicker="Data intake" title="Upload drive results"
        dek="Upload the results sheet as a CSV file. Rows with mistakes are shown with the reason, repeated rows are skipped, and changed rows are updated." />

      <Section idx="01" title="Upload" note={<>Required columns: <span className="mono">student_ref, batch_year, department, cgpa</span>. Optional: scores, counts and offer columns (see the data dictionary). Max 5 MB.</>}>
        <div className={`drop${over ? ' over' : ''}`} role="button" tabIndex={0}
          onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}>
          <h3>{file ? file.name : 'Drop a CSV here, or click to choose one'}</h3>
          <div className="faint">{file ? `${(file.size / 1024).toFixed(1)} KB · ready to check` : 'Nothing is saved until you press “Check and import”.'}</div>
          <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <button className="btn primary" disabled={!file || up.isPending} onClick={submit}>{up.isPending ? 'Checking rows…' : 'Check and import'}</button>
          {file && <button className="btn ghost" onClick={() => setFile(null)}>Clear</button>}
        </div>
        {up.isError && <FieldErrors error={up.error} />}
      </Section>

      {detail.data && (
        <Section idx="02" title={`Receipt for upload №${detail.data.id}`} note={`${detail.data.filename} · ${when(detail.data.created_at)}${detail.data.status === 'failed' ? ` · failed: ${detail.data.message}` : ''}`}>
          <div className="receipt fade-in" key={detail.data.id}>
            {RECEIPT.map(([k, label]) => (
              <div key={k} className={k === 'rows_rejected' && detail.data![k] > 0 ? 'bad' : ''}>
                <div className="v num">{detail.data![k].toLocaleString('en-IN')}</div><div className="k">{label}</div>
              </div>
            ))}
          </div>
          {detail.data.rejected_rows.length > 0 ? (
            <div className="table-wrap" tabIndex={0} style={{ marginTop: 22 }}>
              <table className="data">
                <thead><tr><th>Row</th><th>Student ref</th><th>Why it was turned away</th></tr></thead>
                <tbody>{detail.data.rejected_rows.map((r) => (
                  <tr key={r.row_number}>
                    <td className="num mono">{r.row_number}</td>
                    <td className="mono">{r.raw.student_ref || <span className="faint">(blank)</span>}</td>
                    <td>{r.errors.map((e) => <div key={e}>{e}</div>)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <div className="figure-caption">Fix these rows in the source sheet and upload the whole file again. Rows already accepted will be skipped automatically.</div>
            </div>
          ) : detail.data.status === 'completed' && <p className="muted" style={{ marginTop: 16 }}>Every row passed validation.</p>}
        </Section>
      )}

      <Section idx="03" title="Upload history">
        {jobs.isPending ? <Loading rows={5} /> : jobs.isError && !jobs.data ? <ErrorState error={jobs.error} retry={() => jobs.refetch()} /> :
          jobs.data!.items.length === 0 ? <Empty title="Nothing uploaded yet." /> : (
            <table className="data">
              <thead><tr><th>№</th><th>File</th><th>When</th><th className="r">Rows</th><th className="r">New</th><th className="r">Updated</th><th className="r">Offers</th><th className="r">Dupes</th><th className="r">Rejected</th><th></th></tr></thead>
              <tbody>{jobs.data!.items.map((j) => (
                <tr key={j.id} className="clickable" onClick={() => setJobId(j.id)} style={j.id === shown ? { background: 'var(--surface)' } : undefined}>
                  <td className="num mono">{j.id}</td><td>{j.filename}</td><td className="num">{when(j.created_at)}</td>
                  <td className="r num">{j.rows_received}</td><td className="r num">{j.students_new}</td><td className="r num">{j.students_updated}</td>
                  <td className="r num">{j.offers_new}</td><td className="r num">{j.rows_duplicate}</td>
                  <td className="r num" style={j.rows_rejected ? { color: 'var(--accent)', fontWeight: 600 } : undefined}>{j.rows_rejected}</td>
                  <td>{j.status === 'failed' && <span className="tag high">failed</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
      </Section>
    </>
  )
}
