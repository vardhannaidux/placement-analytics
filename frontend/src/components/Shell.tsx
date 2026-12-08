import { Logo } from './Logo'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { NAV } from '../nav'
import { ROLE_LABEL, useAuth } from '../lib/auth'
import { useApi } from '../lib/api'
import { Icon } from './icons'
import { scrollToTarget } from './SmoothScroll'

function useTheme() {
  const [theme, setTheme] = useState<string>(() => document.documentElement.dataset.theme ?? 'auto')
  useEffect(() => {
    if (theme === 'auto') { delete document.documentElement.dataset.theme; localStorage.removeItem('pl-theme') }
    else { document.documentElement.dataset.theme = theme; localStorage.setItem('pl-theme', theme) }
  }, [theme])
  const next = () => setTheme((t) => (t === 'auto' ? 'dark' : t === 'dark' ? 'light' : 'auto'))
  return [theme, next] as const
}

function useOnline() {
  const h = useApi<{ status: string }>('/health', undefined, { refetchInterval: 20_000, retry: false, placeholderData: undefined })
  return !h.isError
}

export default function Shell({ children }: { children: ReactNode }) {
  const { me, can, signOut } = useAuth()
  const [theme, nextTheme] = useTheme()
  const [palette, setPalette] = useState(false)
  const loc = useLocation()
  const fetching = useIsFetching()
  const online = useOnline()
  const qc = useQueryClient()
  const items = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(i.perm)) })).filter((g) => g.items.length)
  const flat = items.flatMap((g) => g.items)
  const current = flat.find((i) => i.path === loc.pathname) ?? flat[0]

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  useEffect(() => {
    const active = document.querySelector<HTMLElement>('.nav-link.active')
    const row = active?.closest<HTMLElement>('.nav-groups')
    if (active && row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: active.offsetLeft - row.clientWidth / 2 + active.offsetWidth / 2 })
    scrollToTarget(0, true)
    document.title = `${current?.label ?? 'Overview'} · Placement Analytics` }, [loc.pathname, current])

  // Active-page marker slides between links (ease-in-out: it is moving, not entering).
  const groupsRef = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<CSSProperties>({ opacity: 0 })
  useLayoutEffect(() => {
    const place = () => {
      const a = groupsRef.current?.querySelector<HTMLElement>('.nav-link.active')
      const box = groupsRef.current
      if (!a || !box) { setPill({ opacity: 0 }); return }
      const r = a.getBoundingClientRect(), b = box.getBoundingClientRect()
      setPill({ opacity: 1, transform: `translate(${r.left - b.left + box.scrollLeft}px, ${r.top - b.top}px)`, width: r.width, height: r.height })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [loc.pathname])

  const [today] = useState(() => new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
  const initials = (me?.username ?? '?').slice(0, 2).toUpperCase()
  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <NavLink to="/" className="masthead">
          <Logo size={36} sub="SRM KTR · Placement Cell" />
        </NavLink>
        <div className="nav-groups" ref={groupsRef}>
        <span className="nav-pill" aria-hidden style={pill} />
        {items.map((g) => (
          <div className="nav-group" key={g.group}>
            <h6>{g.group}</h6>
            <ul>
              {g.items.map((i) => (
                <li key={i.id}>
                  <NavLink to={i.path} end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                    <Icon name={i.id} />{i.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        </div>
        <div className="rail-foot">
          <div className="who">
            <span className="avatar" aria-hidden>{initials}</span>
            <span><b>{me?.username}</b><span className="role-tag">{ROLE_LABEL[me?.role ?? '']}</span></span>
          </div>
          <div className="rail-actions">
            <button className="btn sm on-navy" onClick={nextTheme} title="Cycle theme: system, dark, light">
              <span className="icon-swap" key={theme}><Icon name={theme === 'auto' ? 'monitor' : theme === 'dark' ? 'moon' : 'sun'} size={15} /></span>
              Theme: {theme === 'auto' ? 'System' : theme === 'dark' ? 'Dark' : 'Light'}
            </button>
            <button className="btn sm on-navy ghost" onClick={signOut}><Icon name="logout" size={15} />Sign out</button>
          </div>
        </div>
      </nav>
      <div className="main">
        {!online && (
          <div className="banner" role="status">
            <b>Connection lost.</b> Showing the figures last loaded in this session; they may be out of date.
            <button className="btn sm" onClick={() => qc.invalidateQueries()}>Retry now</button>
          </div>
        )}
        <div className="app-progress" aria-hidden />
        <div className="topbar">
          <div className="crumb">{current?.label}<span className="faint"> · {today}</span>{fetching > 0 && <span className="sync" aria-label="Updating" />}</div>
          <button className="btn sm search-btn" onClick={() => setPalette(true)} aria-keyshortcuts="Control+K">
            <Icon name="search" size={15} /> {can('read:students') ? 'Search pages or a register number' : 'Search pages'} <span className="kbd">Ctrl K</span>
          </button>
        </div>
        <main className="page" key={loc.pathname}>{children}</main>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  )
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const { can } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const results = useMemo(() => {
    const pages = NAV.flatMap((g) => g.items).filter((i) => !i.perm || can(i.perm))
      .map((i) => ({ key: i.id, label: i.label, hint: i.hint, go: () => nav(i.path) }))
    const s = q.trim().toLowerCase()
    const list = pages.filter((p) => !s || p.label.toLowerCase().includes(s) || p.hint.toLowerCase().includes(s))
    if (s.length >= 3 && can('read:students') && /^[a-z0-9_-]+$/i.test(s)) {
      const ref = q.trim().toUpperCase()
      const item = { key: 'stu', label: `Open student ${ref}`, hint: 'Student records', go: () => nav(`/students?ref=${encodeURIComponent(ref)}`) }
      // a ref has digits (RA2211003010042); a plain word is more likely a page name, so pages come first
      if (/\d/.test(s) || list.length === 0) list.unshift(item)
      else list.push(item)
    }
    return list
  }, [q, can, nav])
  const run = (i: number) => { results[i]?.go(); onClose() }
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Jump to" data-lenis-prevent>
        <input ref={input} value={q} placeholder={can('read:students') ? 'Go to a page, or type a register number…' : 'Go to a page…'} aria-label="Search"
          onChange={(e) => { setQ(e.target.value); setSel(0) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
            if (e.key === 'Enter') run(sel)
          }} />
        <ul role="listbox">
          {results.length === 0 && <li style={{ padding: '10px 18px' }} className="faint">Nothing matches “{q}”.</li>}
          {results.map((r, i) => (
            <li key={r.key}>
              <button role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => run(i)}>
                <span>{r.label}</span><span className="k">{r.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
