import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiError } from '../lib/api'
import { bannerFor } from '../lib/images'
import { gsap, useGSAP, motionOK } from '../lib/gsap'
import { RevealText, nodeText, useInView } from './fx'

export function PageHead({ kicker, title, dek, aside }: { kicker: string; title: ReactNode; dek?: ReactNode; aside?: ReactNode }) {
  const { pathname } = useLocation()
  const photo = bannerFor(pathname)
  const ref = useRef<HTMLElement>(null)
  // The photo drifts slower than the page as you scroll past the banner.
  useGSAP(() => {
    if (!motionOK() || !ref.current) return
    gsap.to(ref.current.querySelector('.ph-photo'), {
      yPercent: 14, ease: 'none',
      scrollTrigger: { trigger: ref.current, start: 'top top', end: 'bottom top', scrub: true },
    })
  }, { scope: ref })
  const titleKey = nodeText(title)
  return (
    <header className="page-head" ref={ref}>
      <img className="ph-photo" src={photo.src} alt="" style={{ objectPosition: photo.pos }} fetchPriority="high" />
      <div className="ph-shade" aria-hidden />
      <div className="ph-grain" aria-hidden />
      <div className="ph-body">
        <div>
          <div className="kicker">{kicker}</div>
          <RevealText as="h1" className="headline" delay={0.15} stagger={0.035} revealKey={titleKey}>{title}</RevealText>
          {dek && <p className="dek">{dek}</p>}
        </div>
        {aside && <div className="ph-aside">{aside}</div>}
      </div>
    </header>
  )
}

export function Section({ idx, title, note, right, children }: { idx?: string; title: string; note?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const seen = useInView(ref)
  return (
    <section ref={ref} className={`section rise${seen ? ' in' : ''}`} data-idx={idx}>
      <div className="section-head">
        <div>
          <h2 className="section-title">{title}</h2>
          {note && <div className="section-note">{note}</div>}
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Skeleton({ h = 16, w = '100%', style }: { h?: number; w?: number | string; style?: CSSProperties }) {
  return <div className="skel" style={{ height: h, width: w, ...style }} aria-hidden />
}

export function Loading({ rows = 3, chart = false }: { rows?: number; chart?: boolean }) {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: 10, padding: '8px 0' }}>
      {chart && <Skeleton h={220} />}
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} h={14} w={`${90 - i * 12}%`} />)}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state fade-in">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

const FRIENDLY: Record<string, string> = {
  OFFLINE: 'The analytics service is not responding.',
  FORBIDDEN: 'Your role does not include this view.',
  UNAUTHORIZED: 'Your session has ended. Sign in again.',
  INSUFFICIENT_DATA: 'There is not enough completed-season data for this analysis yet.',
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error instanceof ApiError ? error : new ApiError(0, 'CLIENT_ERROR', String(error))
  return (
    <div className="state fade-in" role="alert">
      <h3>{FRIENDLY[e.code] ?? 'Something went wrong.'}</h3>
      <p>{e.message}</p>
      <div className="meta">
        {e.code}{e.status ? ` · HTTP ${e.status}` : ''}{e.requestId ? ` · request ${e.requestId}` : ''}
      </div>
      {retry && e.code !== 'FORBIDDEN' && <button className="btn sm" style={{ marginTop: 14 }} onClick={retry}>Try again</button>}
    </div>
  )
}

export function FieldErrors({ error }: { error: unknown }) {
  if (!(error instanceof ApiError)) return null
  const details = Array.isArray(error.details) ? (error.details as { loc: string[]; msg: string }[]) : []
  return (
    <div className="note" role="alert" style={{ marginTop: 12 }}>
      <b>{error.code === 'VALIDATION_ERROR' ? 'Please check the highlighted values.' : error.message}</b>
      {details.length > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {details.map((d, i) => <li key={i}><span className="mono">{d.loc[d.loc.length - 1]}</span>: {d.msg}</li>)}
        </ul>
      )}
      {error.requestId && <div className="mono faint" style={{ marginTop: 6 }}>request {error.requestId}</div>}
    </div>
  )
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return
    const t = setTimeout(onDone, 3600)
    return () => clearTimeout(t)
  }, [message, onDone])
  if (!message) return null
  return (
    <div role="status" className="fade-in" style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 30, background: 'var(--ink)', color: 'var(--paper)', padding: '10px 16px', borderRadius: 3, boxShadow: 'var(--shadow)', fontSize: 13 }}>
      {message}
    </div>
  )
}

export function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T | ''; options: { value: T | ''; label: string }[]; onChange: (v: T | '') => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select className="select" value={value} onChange={(e) => {
        const raw = e.target.value
        const opt = options.find((o) => String(o.value) === raw)
        onChange(opt ? opt.value : '')
      }}>
        {options.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function useMeasure<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export function Drawer({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={label} data-lenis-prevent>
        <button className="btn ghost sm" onClick={onClose} style={{ float: 'right' }} aria-label="Close">Close <span className="kbd">Esc</span></button>
        {children}
      </aside>
    </>
  )
}

export function Pager({ total, limit, offset, onChange }: { total: number; limit: number; offset: number; onChange: (o: number) => void }) {
  const page = Math.floor(offset / limit) + 1
  const pages = Math.max(1, Math.ceil(total / limit))
  return (
    <div className="pager">
      <span className="num">{total === 0 ? 'No rows' : `${offset + 1}–${Math.min(offset + limit, total)} of ${total.toLocaleString('en-IN')}`}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button className="btn sm" disabled={page <= 1} onClick={() => onChange(offset - limit)}>Previous</button>
        <span className="num">Page {page} / {pages}</span>
        <button className="btn sm" disabled={page >= pages} onClick={() => onChange(offset + limit)}>Next</button>
      </span>
    </div>
  )
}
