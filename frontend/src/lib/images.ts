/**
 * Page photographs. WebP, max 1600 px on the long side.
 */
import aerial from '../assets/img/campus-aerial.webp'
import walk from '../assets/img/campus-walk.webp'
import corridor from '../assets/img/drive-corridor.webp'
import handshake from '../assets/img/offer-handshake.webp'
import graduates from '../assets/img/graduates.webp'
import interview from '../assets/img/interview.webp'
import codingLab from '../assets/img/coding-lab.webp'
import library from '../assets/img/library.webp'
import auditorium from '../assets/img/auditorium.webp'
import hackathon from '../assets/img/hackathon.webp'
import robotics from '../assets/img/robotics.webp'
import techPark from '../assets/img/tech-park.webp'
import offerLetter from '../assets/img/offer-letter.webp'
import portrait from '../assets/img/graduate-portrait.webp'

export const PHOTOS = {
  aerial, walk, corridor, handshake, graduates, interview, codingLab, library,
  auditorium, hackathon, robotics, techPark, offerLetter, portrait,
}

/** Banner photo for each page. */
const BY_PATH: Record<string, { src: string; pos?: string }> = {
  '/': { src: graduates, pos: 'center 30%' },
  '/cohorts': { src: walk, pos: 'center 35%' },
  '/evidence': { src: library, pos: 'center 45%' },
  '/outlook': { src: techPark, pos: 'center 55%' },
  '/reports': { src: auditorium, pos: 'center 40%' },
  '/support': { src: portrait, pos: 'center 30%' },
  '/students': { src: hackathon, pos: 'center 40%' },
  '/intake': { src: codingLab, pos: 'center 45%' },
  '/controls': { src: robotics, pos: 'center 40%' },
  '/feedback': { src: interview, pos: 'center 55%' },
  '/about': { src: aerial, pos: 'center 40%' },
  '/me': { src: graduates, pos: 'center 45%' },
}
export const bannerFor = (path: string) => BY_PATH[path] ?? BY_PATH['/']
