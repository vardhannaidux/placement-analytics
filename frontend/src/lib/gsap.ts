import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { CustomEase } from 'gsap/CustomEase'

/**
 * GSAP is registered once here. The eases are the motion tokens used everywhere:
 *  - "out"     entering / exiting (fast start, soft landing)
 *  - "out-x"   large reveals (images, curtains)
 *  - "in-out"  things that move from one place to another
 */
gsap.registerPlugin(useGSAP, ScrollTrigger, CustomEase)
CustomEase.create('out', '0.22, 1, 0.36, 1')
CustomEase.create('out-x', '0.16, 1, 0.3, 1')
CustomEase.create('in-out', '0.65, 0, 0.35, 1')
gsap.defaults({ ease: 'out', duration: 0.6 })

export const motionOK = () =>
  typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Mouse/trackpad only. Hover and pointer effects are skipped on touch screens. */
export const finePointer = () =>
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

export { gsap, useGSAP, ScrollTrigger }
