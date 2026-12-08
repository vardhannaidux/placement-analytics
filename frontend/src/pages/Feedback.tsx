import { useState } from 'react'
import { request, useApi, useMutate, type Page } from '../lib/api'
import { ago } from '../lib/format'
import { useAuth } from '../lib/auth'
import { NAV } from '../nav'
import { ErrorState, FieldErrors, Loading, PageHead, Section, Select, Empty } from '../components/ui'

type Fb = { id: number; username: string; page: string; rating: number; comment: string | null; created_at: string }
const WORDS = ['', 'Not useful', 'Hard going', 'It works', 'Helpful', 'Indispensable']

export default function Feedback() {
  const { can } = useAuth()
  const [page, setPage] = useState('Briefing')
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const send = useMutate((b: { page: string; rating: number; comment: string | null }) => request('POST', '/api/v1/feedback', { body: b }), ['/api/v1/feedback'])
  const all = useApi<Page<Fb> & { average_rating: number | null }>(can('read:feedback') ? '/api/v1/feedback' : null, { limit: 50 })
  const shown = hover || rating

  return (
    <>
      <PageHead kicker="Feedback" title="Feedback" dek="Rate a page and tell us what you were trying to do and where it got in the way." />
      <div className="cols-2">
        <Section title="Your note">
          {sent ? (
            <div className="state fade-in"><h3>Thank you. It’s on file.</h3><button className="btn sm" onClick={() => { setSent(false); setRating(0); setComment('') }}>Send another</button></div>
          ) : (
            <form style={{ display: 'grid', gap: 16 }} onSubmit={async (e) => {
              e.preventDefault()
              await send.mutateAsync({ page, rating, comment: comment.trim() || null })
              setSent(true)
            }}>
              <Select label="About which page?" value={page} onChange={(v) => setPage(String(v))} options={[...NAV.flatMap((g) => g.items).map((i) => ({ value: i.label, label: i.label })), { value: 'Other', label: 'Something else' }]} />
              <div className="field">
                <span>How useful was it?</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }} onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n}: ${WORDS[n]}`}
                      onMouseEnter={() => setHover(n)} onClick={() => setRating(n)}
                      style={{ width: 34, height: 34, borderRadius: 3, cursor: 'pointer', border: '1px solid var(--rule)', background: n <= shown ? 'var(--ink)' : 'var(--surface)', color: n <= shown ? 'var(--paper)' : 'var(--ink-3)', fontFamily: 'var(--serif)', fontSize: 16 }}>{n}</button>
                  ))}
                  <span className="muted" style={{ marginLeft: 10, fontFamily: 'var(--serif)', fontStyle: 'italic', fontSize: 16 }}>{WORDS[shown]}</span>
                </div>
              </div>
              <label className="field"><span>Comment</span><textarea className="textarea" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} /><span className="hint">{comment.length}/1000</span></label>
              <div><button className="btn primary" disabled={!rating || send.isPending}>Send</button></div>
              {send.isError && <FieldErrors error={send.error} />}
            </form>
          )}
        </Section>
        {can('read:feedback') && (
          <Section title="What people have said" note={all.data?.average_rating ? `Average ${all.data.average_rating.toFixed(1)} of 5 from ${all.data.total} notes` : undefined}>
            {all.isPending ? <Loading rows={4} /> : all.isError && !all.data ? <ErrorState error={all.error} retry={() => all.refetch()} /> :
              all.data!.items.length === 0 ? <Empty title="No feedback yet." /> : (
                <div>{all.data!.items.map((f) => (
                  <div key={f.id} style={{ padding: '14px 0', borderBottom: '1px solid var(--rule)' }}>
                    <div className="mono faint">{f.page} · {f.rating}/5 · {f.username} · {ago(f.created_at)}</div>
                    {f.comment && <p style={{ margin: '6px 0 0', fontFamily: 'var(--serif)', fontSize: 16 }}>“{f.comment}”</p>}
                  </div>
                ))}</div>
              )}
          </Section>
        )}
      </div>
    </>
  )
}
