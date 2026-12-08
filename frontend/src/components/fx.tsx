/**
 * Motion and interaction primitives. Each one:
 *  - leaves the content readable and correct for screen readers,
 *  - does nothing under prefers-reduced-motion,
 *  - keeps pointer effects (tilt, magnet, cursor) to mouse/trackpad users.
 */
import { LogoMark } from './Logo'
import {
  Children, cloneElement, isValidElement, useEffect, useRef, useState,
  type CSSProperties, type ElementType, type ReactElement, type ReactNode, type RefObject,
} from 'react'
import { gsap, useGSAP, ScrollTrigger, finePointer, motionOK } from '../lib/gsap'

/* ---------- helpers ---------- */

export function useInView<T extends Element>(ref: RefObject<T | null>, rootMargin = '0px 0px -10% 0px') {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!motionOK() || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, rootMargin])
  return seen
}

/** Wraps every word of a ReactNode in a mask so it can slide up into view. Nested elements keep their tags. */
function splitWords(node: ReactNode, key = 'w'): ReactNode {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node).split(/(\s+)/).map((part, i) =>
      /^\s+$/.test(part) || part === '' ? part : (
        <span className="sw" key={`${key}-${i}`}><span className="sw-i">{part}</span></span>
      ))
  }
  if (Array.isArray(node)) return node.map((n, i) => splitWords(n, `${key}-${i}`))
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>
    if (el.type === 'br') return el
    return cloneElement(el, { key: el.key ?? key }, splitWords(el.props.children, key))
  }
  return node
}

/** Plain text of a ReactNode, used to re-run an animation when a heading's words change. */
export function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join('')
  if (isValidElement(node)) return nodeText((node as ReactElement<{ children?: ReactNode }>).props.children)
  return ''
}

/* ---------- text ---------- */

/** Headline whose words rise out of a mask, staggered. `trigger="scroll"` waits until it is on screen. */
export function RevealText({ as: Tag = 'h2', children, className, delay = 0, trigger = 'mount', stagger = 0.05, revealKey }: {
  as?: ElementType; children: ReactNode; className?: string; delay?: number; trigger?: 'mount' | 'scroll'; stagger?: number; revealKey?: string | number
}) {
  const ref = useRef<HTMLElement>(null)
  useGSAP(() => {
    if (!motionOK() || !ref.current) return
    gsap.from(ref.current.querySelectorAll('.sw-i'), {
      yPercent: 115, rotate: 3, duration: 1, ease: 'out-x', stagger, delay,
      scrollTrigger: trigger === 'scroll' ? { trigger: ref.current, start: 'top 88%', once: true } : undefined,
    })
  }, { scope: ref, dependencies: [revealKey], revertOnUpdate: true })
  return <Tag ref={ref} className={className}>{splitWords(Children.toArray(children))}</Tag>
}

/** A word that swaps in place every few seconds, with a short blur between words. */
export function RotatingWord({ words, interval = 2400, label }: { words: string[]; interval?: number; label?: string }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (!motionOK()) return
    const t = setInterval(() => setI((n) => (n + 1) % words.length), interval)
    return () => clearInterval(t)
  }, [words.length, interval])
  return (
    <span className="rot">
      <span className="sr-only">{label ?? words[0]}</span>
      <span className="rot-stack" aria-hidden>
        {words.map((w, k) => (
          <span key={w} className={`rot-w${k === i ? ' on' : k === (i - 1 + words.length) % words.length ? ' out' : ''}`}>{w}</span>
        ))}
      </span>
    </span>
  )
}

/** Digits roll to their value like an odometer instead of being swapped. */
export function RollingNumber({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seen = useInView(ref)
  const chars = [...text]
  let col = 0
  return (
    <span ref={ref} className={`roll ${className ?? ''}`.trim()}>
      <span className="sr-only">{text}</span>
      <span className="roll-vis" aria-hidden>
        {chars.map((c, k) => {
          if (!/\d/.test(c)) return <span key={k} className="roll-ch">{c === ' ' ? ' ' : c}</span>
          const d = seen ? Number(c) : 0
          const i = col++
          return (
            <span key={k} className="roll-col">
              <span className="roll-strip" style={{ '--d': d, '--i': i } as CSSProperties}>
                {'0123456789'.split('').map((n) => <span key={n}>{n}</span>)}
              </span>
            </span>
          )
        })}
      </span>
    </span>
  )
}

/* ---------- pointer ---------- */

/** Pulls its child gently towards the pointer and springs back when the pointer leaves. */
export function Magnetic({ children, strength = 0.28 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !finePointer() || !motionOK()) return
    const xTo = gsap.quickTo(el, 'x', { duration: 0.4, ease: 'out' })
    const yTo = gsap.quickTo(el, 'y', { duration: 0.4, ease: 'out' })
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      xTo((e.clientX - (r.left + r.width / 2)) * strength)
      yTo((e.clientY - (r.top + r.height / 2)) * strength)
    }
    const leave = () => gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.45)' })
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [strength])
  return <span ref={ref} className="magnetic">{children}</span>
}

/** 3D tilt towards the pointer plus a soft spotlight that follows it (CSS vars --rx --ry --mx --my). */
export function useTilt<T extends HTMLElement>(ref: RefObject<T | null>, max = 6, enabled = true) {
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el || !finePointer()) return
    const tilt = motionOK()
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const px = (e.clientX - r.left) / r.width
      const py = (e.clientY - r.top) / r.height
      el.style.setProperty('--mx', `${px * 100}%`)
      el.style.setProperty('--my', `${py * 100}%`)
      if (tilt) {
        el.style.setProperty('--rx', `${(0.5 - py) * max}deg`)
        el.style.setProperty('--ry', `${(px - 0.5) * max}deg`)
      }
      el.classList.add('is-tilt')
    }
    const leave = () => {
      el.style.setProperty('--rx', '0deg')
      el.style.setProperty('--ry', '0deg')
      el.classList.remove('is-tilt')
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [ref, max, enabled])
}

export function Tilt({ children, className, max, style }: { children: ReactNode; className?: string; max?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null)
  useTilt(ref, max)
  return <div ref={ref} className={`tilt ${className ?? ''}`.trim()} style={style}>{children}</div>
}

/** Small ring that trails the pointer and grows over anything clickable. The normal cursor stays. */
export function Cursor() {
  const ring = useRef<HTMLDivElement>(null)
  const [on] = useState(() => finePointer() && motionOK())
  useEffect(() => {
    const el = ring.current
    if (!on || !el) return
    const xTo = gsap.quickTo(el, 'x', { duration: 0.45, ease: 'out' })
    const yTo = gsap.quickTo(el, 'y', { duration: 0.45, ease: 'out' })
    const move = (e: PointerEvent) => {
      xTo(e.clientX); yTo(e.clientY)
      const t = (e.target as Element | null)?.closest?.('a, button, [data-cursor]')
      el.classList.toggle('is-hover', !!t)
      el.dataset.label = (t as HTMLElement | null)?.dataset?.cursor ?? ''
    }
    const out = () => el.classList.add('is-gone')
    const back = () => el.classList.remove('is-gone')
    window.addEventListener('pointermove', move)
    document.addEventListener('pointerleave', out)
    document.addEventListener('pointerenter', back)
    return () => {
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerleave', out)
      document.removeEventListener('pointerenter', back)
    }
  }, [on])
  if (!on) return null
  return <div ref={ring} className="cursor-ring" aria-hidden />
}

/* ---------- images ---------- */

/** Image that is unmasked when it scrolls in and drifts slower than the page (parallax). */
export function ParallaxImage({ src, alt = '', className, speed = 9, pos, reveal = true, eager = false, children }: {
  src: string; alt?: string; className?: string; speed?: number; pos?: string; reveal?: boolean; eager?: boolean; children?: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  useGSAP(() => {
    const fig = ref.current
    if (!motionOK() || !fig) return
    const img = fig.querySelector('.px-img')
    gsap.fromTo(img, { yPercent: -speed }, {
      yPercent: speed, ease: 'none',
      scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true },
    })
    if (reveal) {
      gsap.fromTo(fig, { clipPath: 'inset(16% 10% 16% 10%)' }, {
        clipPath: 'inset(0% 0% 0% 0%)', duration: 1.5, ease: 'out-x',
        scrollTrigger: { trigger: fig, start: 'top 90%', once: true },
      })
      gsap.from(img, { scale: 1.25, duration: 1.8, ease: 'out-x', scrollTrigger: { trigger: fig, start: 'top 90%', once: true } })
    }
  }, { scope: ref })
  return (
    <figure ref={ref} className={`px ${className ?? ''}`.trim()}>
      <img className="px-img" src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" style={pos ? { objectPosition: pos } : undefined} />
      {children}
    </figure>
  )
}

/* ---------- marquee ---------- */

/** Endless row that speeds up and leans with scroll velocity, then settles back. */
export function VelocityMarquee({ children, seconds = 40, className, label }: { children: ReactNode; seconds?: number; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useGSAP(() => {
    const track = ref.current?.querySelector('.vm-track')
    if (!track || !motionOK()) return
    const loop = gsap.to(track, { xPercent: -50, repeat: -1, duration: seconds, ease: 'none' })
    const skew = gsap.quickTo(track, 'skewX', { duration: 0.5, ease: 'out' })
    let settle: gsap.core.Tween | null = null
    ScrollTrigger.create({
      trigger: ref.current, start: 'top bottom', end: 'bottom top',
      onUpdate: (self) => {
        const v = self.getVelocity()
        const boost = 1 + Math.min(5, Math.abs(v) / 350)
        loop.timeScale(boost * (self.direction < 0 ? -1 : 1))
        skew(gsap.utils.clamp(-8, 8, v / -260))
        settle?.kill()
        settle = gsap.to(loop, { timeScale: self.direction < 0 ? -1 : 1, duration: 1.2, delay: 0.1, ease: 'out' })
        gsap.delayedCall(0.15, () => skew(0))
      },
    })
  }, { scope: ref })
  return (
    <div ref={ref} className={`vm ${className ?? ''}`.trim()} aria-label={label} role={label ? 'region' : undefined}>
      <div className="vm-track">
        <div className="vm-set">{children}</div>
        <div className="vm-set" aria-hidden>{children}</div>
      </div>
    </div>
  )
}

/* ---------- intro ---------- */

/** First-visit intro: a counter fills, then a curtain lifts. Never blocks clicks; skipped for reduced motion. */
export function Preloader({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [show] = useState(() => motionOK() && !sessionStorage.getItem('pa-intro'))
  useGSAP(() => {
    if (!show || !ref.current) { onDone(); return }
    sessionStorage.setItem('pa-intro', '1')
    const n = { v: 0 }
    const num = ref.current.querySelector('.pre-n')
    const tl = gsap.timeline({ onComplete: onDone })
    tl.to(n, { v: 100, duration: 1.1, ease: 'in-out', onUpdate: () => { if (num) num.textContent = String(Math.round(n.v)).padStart(3, '0') } })
      .to('.pre-bar > span', { scaleX: 1, duration: 1.1, ease: 'in-out' }, 0)
      .to('.pre-word .sw-i', { yPercent: -110, duration: 0.5, stagger: 0.03, ease: 'in-out' }, '>-0.1')
      .to(ref.current, { yPercent: -100, duration: 1, ease: 'out-x' }, '<0.15')
      .set(ref.current, { display: 'none' })
  }, { scope: ref })
  if (!show) return null
  return (
    <div ref={ref} className="preloader" aria-hidden>
      <div className="pre-logo"><LogoMark size={56} /></div>
      <div className="pre-word">{splitWords('Placement Analytics')}</div>
      <div className="pre-bar"><span /></div>
      <div className="pre-n">000</div>
    </div>
  )
}
