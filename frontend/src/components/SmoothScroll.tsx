import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ReactLenis, type LenisRef } from 'lenis/react'
import { gsap, ScrollTrigger, finePointer, motionOK } from '../lib/gsap'

/**
 * Lenis smooth scrolling, driven by GSAP's ticker so ScrollTrigger reads the same scroll position.
 * Off for reduced motion and for touch screens (native momentum scrolling is better there).
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const lenisRef = useRef<LenisRef>(null)
  const [enabled] = useState(() => motionOK() && finePointer())

  useEffect(() => {
    if (!enabled) return
    const update = (time: number) => lenisRef.current?.lenis?.raf(time * 1000)
    gsap.ticker.add(update)
    gsap.ticker.lagSmoothing(0)
    const lenis = lenisRef.current?.lenis
    lenis?.on('scroll', ScrollTrigger.update)
    ;(window as unknown as { __lenis?: unknown }).__lenis = lenis
    return () => {
      gsap.ticker.remove(update)
      lenis?.off('scroll', ScrollTrigger.update)
      delete (window as unknown as { __lenis?: unknown }).__lenis
    }
  }, [enabled])

  // Content arrives after data loads, so page height changes without a resize: keep triggers in step.
  useEffect(() => {
    let t = 0
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(() => ScrollTrigger.refresh(), 150) })
    ro.observe(document.body)
    document.fonts?.ready.then(() => ScrollTrigger.refresh())
    return () => { ro.disconnect(); clearTimeout(t) }
  }, [])

  if (!enabled) return <>{children}</>
  return (
    <ReactLenis root ref={lenisRef} options={{ autoRaf: false, lerp: 0.1, smoothWheel: true }}>
      {children}
    </ReactLenis>
  )
}

/** Scroll to the top (or an element) through Lenis when it is running, natively otherwise. */
export function scrollToTarget(target: number | string | HTMLElement, immediate = false) {
  const lenis = (window as unknown as { __lenis?: { scrollTo: (t: unknown, o?: unknown) => void } }).__lenis
  if (lenis) { lenis.scrollTo(target, { immediate, offset: typeof target === 'number' ? 0 : -24 }); return }
  if (typeof target === 'number') window.scrollTo({ top: target, behavior: immediate || !motionOK() ? 'auto' : 'smooth' })
  else {
    const el = typeof target === 'string' ? document.querySelector(target) : target
    el?.scrollIntoView({ behavior: immediate || !motionOK() ? 'auto' : 'smooth', block: 'start' })
  }
}
