import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTilt } from './fx'

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Counts a number up from 0 when it first appears. Text stays correct for screen readers throughout. */
export function CountUp({ value, format, duration = 900 }: { value: number; format: (v: number) => string; duration?: number }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0))
  const from = useRef(0)
  useEffect(() => {
    if (prefersReducedMotion()) { setShown(value); return }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - k, 3)
      setShown(a + (value - a) * eased)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <span><span className="sr-only">{format(value)}</span><span aria-hidden>{format(shown)}</span></span>
}

/** Adds the `in` class once the element scrolls into view; CSS does the rest. */
export function Reveal({ children, className = '', delay = 0, as: Tag = 'div', tilt = false }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'section'; tilt?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useTilt(ref, 5, tilt)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) { setSeen(true); return }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: '0px 0px -8% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return <Tag ref={ref} className={`reveal${seen ? ' in' : ''}${tilt ? ' tilt' : ''} ${className}`.trim()} style={{ transitionDelay: `${delay}ms` }}>{children}</Tag>
}
