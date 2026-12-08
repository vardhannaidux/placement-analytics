import { useRef, useState, type CSSProperties } from 'react'
import { ApiError, useApi } from '../lib/api'
import { useAuth } from '../lib/auth'
import { PHOTOS } from '../lib/images'
import { gsap, useGSAP, ScrollTrigger, finePointer, motionOK } from '../lib/gsap'
import { scrollToTarget } from '../components/SmoothScroll'
import { Logo } from '../components/Logo'
import { Cursor, Magnetic, ParallaxImage, Preloader, RevealText, RollingNumber, RotatingWord, Tilt, VelocityMarquee } from '../components/fx'

const ROLE_COPY: Record<string, string> = {
  analyst: 'Upload results, make reports and see which students need help.',
  viewer: 'See trends, branches and reports. No single-student details.',
  admin: 'Everything, plus access keys, settings and the activity log.',
  student: 'See your own offers, your record and tips to get placed.',
}

const RECRUITERS = ['Microsoft', 'Amazon', 'PayPal', 'Texas Instruments', 'Qualcomm', 'Zoho', 'Tiger Analytics', 'Caterpillar',
  'Bosch Global Software', 'Schneider Electric', 'L&T Construction', 'Biocon Biologics', 'Accenture', 'Capgemini', 'Cognizant', 'TCS', 'Infosys', 'Wipro']

const FRAMES = [
  { n: '01', t: 'Company talk', d: 'A company visits and explains the job, who can apply and what it pays.', src: PHOTOS.auditorium, pos: 'center 45%' },
  { n: '02', t: 'Practice and tests', d: 'Students take aptitude and coding tests. The scores come in as a sheet.', src: PHOTOS.codingLab, pos: 'center 50%' },
  { n: '03', t: 'Interviews', d: 'Shortlisted students meet the panel. Every result is checked before it is saved.', src: PHOTOS.interview, pos: 'center 55%' },
  { n: '04', t: 'The offer', d: 'Company, offer type and salary are saved once, so no offer is counted twice.', src: PHOTOS.offerLetter, pos: 'center 40%' },
  { n: '05', t: 'Graduation', d: 'The batch finishes. Its final placement rate is kept for future comparison.', src: PHOTOS.graduates, pos: 'center 45%' },
  { n: '06', t: 'Next year', d: 'What happened before helps predict how the current batch will do.', src: PHOTOS.techPark, pos: 'center 50%' },
]

const STEPS = [
  { n: '01', t: 'Upload the results', d: 'After each drive, upload the results sheet. Rows with mistakes are shown with the reason, and repeated rows are skipped.', src: PHOTOS.corridor, pos: 'center 50%' },
  { n: '02', t: 'See the full picture', d: 'Compare branches, CGPA, internships and backlogs side by side, and see what to expect for the current batch.', src: PHOTOS.walk, pos: 'center 50%' },
  { n: '03', t: 'Take action', d: 'Share a simple report at the placement meeting and plan extra help for students who need it. People decide, not the computer.', src: PHOTOS.handshake, pos: 'center 50%' },
]

export default function Login() {
  const { signIn } = useAuth()
  const [key, setKey] = useState('')
  const [err, setErr] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const [intro] = useState(() => motionOK() && !sessionStorage.getItem('pa-intro'))
  const demo = useApi<{ items: { label: string; role: string; key: string }[] }>('/api/v1/demo/accounts', undefined, { retry: false })
  const root = useRef<HTMLDivElement>(null)
  const start = intro ? 1.55 : 0.1

  const go = async (k: string) => {
    setBusy(true)
    setErr(null)
    try { await signIn(k.trim()) } catch (e) { setErr(e as ApiError) } finally { setBusy(false) }
  }
  const toSignIn = () => {
    scrollToTarget(0)
    window.setTimeout(() => root.current?.querySelector<HTMLElement>('.role-pick button, #access-key')?.focus({ preventScroll: true }), 700)
  }

  useGSAP(() => {
    const nav = root.current?.querySelector('.lp-nav')
    ScrollTrigger.create({
      start: 0, end: 'max',
      onUpdate: (self) => {
        nav?.classList.toggle('solid', self.scroll() > 40)
        nav?.classList.toggle('hide', self.direction === 1 && self.scroll() > 320)
      },
    })
    if (!motionOK()) return

    // Hero entrance, after the intro curtain if there is one.
    const tl = gsap.timeline({ delay: start })
    tl.from('.lp-hero-bg img', { scale: 1.3, duration: 2.2, ease: 'out-x' }, 0)
      .from('.lp-float', { y: 120, autoAlpha: 0, rotate: (i) => [-6, 5, -3][i] ?? 0, duration: 1.4, ease: 'out-x', stagger: 0.12 }, 0.2)
      .from('.lp-card', { y: 50, autoAlpha: 0, duration: 1.1 }, 0.35)
      .from('.lp-hero .kicker, .lp-lede, .lp-hero-stats > div, .lp-cue', { y: 24, autoAlpha: 0, duration: 0.9, stagger: 0.07 }, 0.45)

    // Hero drifts away as you scroll (multi-layer parallax: background, floats and copy at different speeds).
    gsap.to('.lp-hero-bg img', { yPercent: 18, ease: 'none', scrollTrigger: { trigger: '.lp-hero', start: 'top top', end: 'bottom top', scrub: true } })
    gsap.to('.lp-copy', { yPercent: -22, autoAlpha: 0.15, ease: 'none', scrollTrigger: { trigger: '.lp-hero', start: 'top top', end: 'bottom top', scrub: true } })
    gsap.utils.toArray<HTMLElement>('.lp-float').forEach((el) => {
      gsap.to(el, { yPercent: -Number(el.dataset.depth ?? 1) * 40, ease: 'none', scrollTrigger: { trigger: '.lp-hero', start: 'top top', end: 'bottom top', scrub: true } })
    })

    // Floats lean towards the pointer.
    const hero = root.current?.querySelector<HTMLElement>('.lp-hero')
    if (hero && finePointer()) {
      const movers = gsap.utils.toArray<HTMLElement>('.lp-float-in').map((el) => ({
        d: Number(el.parentElement?.dataset.depth ?? 1),
        x: gsap.quickTo(el, 'x', { duration: 0.9, ease: 'out' }),
        y: gsap.quickTo(el, 'y', { duration: 0.9, ease: 'out' }),
      }))
      hero.addEventListener('pointermove', (e) => {
        const nx = e.clientX / window.innerWidth - 0.5
        const ny = e.clientY / window.innerHeight - 0.5
        movers.forEach((m) => { m.x(nx * 36 * m.d); m.y(ny * 28 * m.d) })
      })
    }

    // Pinned horizontal story on wide screens; a swipeable row everywhere else.
    const mm = gsap.matchMedia()
    mm.add('(min-width: 900px)', () => {
      const track = root.current?.querySelector<HTMLElement>('.lp-track')
      if (!track) return
      const dist = () => track.scrollWidth - window.innerWidth
      const h = gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: { trigger: '.lp-story', start: 'top top', end: () => `+=${dist()}`, pin: true, scrub: 0.8, invalidateOnRefresh: true },
      })
      gsap.to('.lp-progress > span', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '.lp-story', start: 'top top', end: () => `+=${dist()}`, scrub: true } })
      gsap.utils.toArray<HTMLElement>('.lp-frame img').forEach((img) => {
        gsap.fromTo(img, { xPercent: -8 }, { xPercent: 8, ease: 'none', scrollTrigger: { trigger: img.parentElement!, containerAnimation: h, start: 'left right', end: 'right left', scrub: true } })
      })
      gsap.utils.toArray<HTMLElement>('.lp-frame-copy').forEach((c) => {
        gsap.from(c.children, { y: 40, autoAlpha: 0, stagger: 0.08, duration: 0.8, scrollTrigger: { trigger: c, containerAnimation: h, start: 'left 85%' } })
      })
    })

    // Bento cards rise in a stagger; their little charts draw themselves.
    gsap.from('.lp-bento > *', { y: 70, autoAlpha: 0, duration: 1, stagger: 0.08, ease: 'out-x', scrollTrigger: { trigger: '.lp-bento', start: 'top 80%' } })
    gsap.utils.toArray<SVGPathElement>('.lp-draw').forEach((p) => {
      const len = p.getTotalLength()
      gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.6, ease: 'in-out', scrollTrigger: { trigger: p, start: 'top 90%' } })
    })
    gsap.from('.lp-dot', { scale: 0.4, autoAlpha: 0, transformOrigin: 'center', stagger: 0.05, duration: 0.5, scrollTrigger: { trigger: '.lp-bento', start: 'top 70%' } })

    // Sticky stack: each card settles back as the next one slides over it.
    gsap.utils.toArray<HTMLElement>('.lp-step').forEach((card, i, all) => {
      const next = all[i + 1]
      if (!next) return
      gsap.to(card, { scale: 0.92, filter: 'brightness(0.6)', ease: 'none', scrollTrigger: { trigger: next, start: 'top bottom', end: 'top 20%', scrub: true } })
    })
  }, { scope: root })

  return (
    <div className="lp" ref={root}>
      <Preloader onDone={() => {}} />
      <Cursor />
      <div className="lp-scrollbar" aria-hidden />

      <header className="lp-nav">
        <a href="#top" className="wordmark" onClick={(e) => { e.preventDefault(); scrollToTarget(0) }}>
          <Logo size={34} />
        </a>
        <nav aria-label="Sections">
          <a href="#story" onClick={(e) => { e.preventDefault(); scrollToTarget('#story') }}>The journey</a>
          <a href="#platform" onClick={(e) => { e.preventDefault(); scrollToTarget('#platform') }}>Features</a>
          <a href="#how" onClick={(e) => { e.preventDefault(); scrollToTarget('#how') }}>How it works</a>
        </nav>
        <button type="button" className="btn sm lp-nav-cta" onClick={toSignIn}>Get started</button>
      </header>

      <main id="top">
        {/* ---------- hero ---------- */}
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-hero-bg" aria-hidden><img src={PHOTOS.graduates} alt="" fetchPriority="high" style={{ objectPosition: 'center 45%' }} /></div>
          <div className="lp-hero-shade" aria-hidden />
          <div className="lp-float f1" data-depth="1.4" aria-hidden><div className="lp-float-in"><img src={PHOTOS.portrait} alt="" /><span>Final-year student</span></div></div>
          <div className="lp-float f2" data-depth="0.8" aria-hidden><div className="lp-float-in"><img src={PHOTOS.interview} alt="" /><span>Interview day</span></div></div>
          <div className="lp-float f3" data-depth="1.9" aria-hidden><div className="lp-float-in"><img src={PHOTOS.offerLetter} alt="" /><span>Offer received</span></div></div>

          <div className="lp-hero-grid">
            <div className="lp-copy">
              <div className="kicker">Career Development Centre · SRM KTR</div>
              <RevealText as="h1" className="lp-title" delay={start + 0.25}>
                Every <RotatingWord words={['drive', 'offer', 'batch', 'branch']} label="drive, offer, batch and branch" /><br />in one place.
              </RevealText>
              <p className="lp-lede">
                Upload drive results, see who got placed, and find out what really helps students get offers,
                all in one simple dashboard for the placement team.
              </p>
              <dl className="lp-hero-stats">
                <div><dd><RollingNumber text="9" /></dd><dt>B.Tech branches</dt></div>
                <div><dd><RollingNumber text="18" /></dd><dt>top companies</dt></div>
                <div><dd><RollingNumber text="3" /></dd><dt>offer types</dt></div>
              </dl>
            </div>

            <div className="lp-card" id="signin">
              <h2 className="login-title">Sign in</h2>
              <p className="lp-card-sub">Choose an account to explore, or enter your access key.</p>
              {demo.data && demo.data.items.length > 0 && (
                <div className="role-pick">
                  {demo.data.items.map((a) => (
                    <button key={a.role} onClick={() => go(a.key)} disabled={busy}>
                      <span className="rp-t">{a.label}</span>
                      <span className="rp-d">{ROLE_COPY[a.role]}</span>
                      <span className="rp-a" aria-hidden>→</span>
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={(e) => { e.preventDefault(); if (key) go(key) }} className="lp-form">
                <label className="field">
                  <span>{demo.data?.items.length ? 'Or use your access key' : 'Access key'}</span>
                  <input id="access-key" className={`input${err ? ' invalid' : ''}`} type="password" autoComplete="off" value={key}
                    onChange={(e) => setKey(e.target.value)} placeholder="pa_…" aria-invalid={!!err} />
                  {err && <span className="err">{err.code === 'UNAUTHORIZED' ? 'That key was not recognised, or it has been deactivated.' : err.message}</span>}
                </label>
                <button className="btn primary" disabled={!key || busy}>{busy ? 'Checking…' : 'Sign in'}</button>
              </form>
            </div>
          </div>
          <div className="lp-cue" aria-hidden><span />Scroll</div>
        </section>

        {/* ---------- recruiters ---------- */}
        <section className="lp-marquee" aria-label="Companies">
          <VelocityMarquee seconds={55}>
            {RECRUITERS.map((r) => <span key={r} className="lp-mq-item">{r}<i aria-hidden>✦</i></span>)}
          </VelocityMarquee>
        </section>

        {/* ---------- the season, frame by frame ---------- */}
        <section className="lp-story" id="story" aria-labelledby="story-title">
          <div className="lp-track">
            <div className="lp-story-intro">
              <div className="kicker">The journey</div>
              <RevealText className="lp-h2" trigger="scroll"><span id="story-title">From first talk to final offer.</span></RevealText>
              <p>Every step of the placement season, saved and easy to follow.</p>
              <div className="lp-progress" aria-hidden><span /></div>
            </div>
            {FRAMES.map((f) => (
              <article className="lp-frame" key={f.n}>
                <div className="lp-frame-img"><img src={f.src} alt="" loading="lazy" style={{ objectPosition: f.pos }} /></div>
                <div className="lp-frame-copy">
                  <span className="lp-frame-n">{f.n}</span>
                  <h3>{f.t}</h3>
                  <p>{f.d}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ---------- platform ---------- */}
        <section className="lp-platform" id="platform" aria-labelledby="platform-title">
          <div className="lp-head">
            <div className="kicker">Features</div>
            <RevealText className="lp-h2" trigger="scroll"><span id="platform-title">Everything the placement team needs.</span></RevealText>
          </div>
          <div className="lp-bento">
            <Tilt className="bento b-evidence" max={4}>
              <img src={PHOTOS.library} alt="" loading="lazy" className="bento-img" />
              <div className="bento-copy">
                <span className="bento-k">What helps</span>
                <h3>Find what really helps.</h3>
                <p>Do internships, CGPA or backlogs change the chance of an offer? Clear yes or no answers.</p>
              </div>
            </Tilt>
            <Tilt className="bento b-cohorts" max={5}>
              <span className="bento-k">Branches</span>
              <h3>Compare every branch with the average.</h3>
              <svg viewBox="0 0 300 130" className="bento-svg" aria-hidden>
                <line x1="168" y1="4" x2="168" y2="126" className="lp-ref" />
                {[212, 196, 180, 152, 118, 96].map((x, i) => {
                  const row = 14 + i * 20
                  const lo = x - 28, hi = x + 28
                  const cls = hi < 168 ? 'below' : lo > 168 ? 'above' : 'mid'
                  return (
                    <g key={i}>
                      <path className={`lp-draw lp-whisk ${cls}`} d={`M${lo} ${row} L${hi} ${row}`} />
                      <circle className={`lp-dot ${cls}`} cx={x} cy={row} r="5" />
                    </g>
                  )
                })}
              </svg>
            </Tilt>
            <Tilt className="bento b-outlook" max={5}>
              <span className="bento-k">Outlook</span>
              <h3>Know what to expect.</h3>
              <p>A forecast for the current batch, based on how past batches did.</p>
              <svg viewBox="0 0 300 110" className="bento-svg" aria-hidden>
                <path className="lp-band" d="M200 52 L290 30 L290 86 L200 60 Z" />
                <path className="lp-draw lp-line" d="M10 40 L60 52 L110 80 L160 66 L200 56" />
                <path className="lp-draw lp-line dash" d="M200 56 L290 58" />
                {[[10, 40], [60, 52], [110, 80], [160, 66], [200, 56]].map(([x, y], i) => <circle key={i} className="lp-dot above" cx={x} cy={y} r="4.5" />)}
              </svg>
            </Tilt>
            <Tilt className="bento b-intake" max={4}>
              <img src={PHOTOS.robotics} alt="" loading="lazy" className="bento-img" />
              <div className="bento-copy">
                <span className="bento-k">Upload</span>
                <h3>Clean data, every time.</h3>
                <p>Mistakes are caught with a clear reason, and nothing is counted twice.</p>
              </div>
            </Tilt>
            <Tilt className="bento b-support" max={5}>
              <span className="bento-k">Support</span>
              <h3>Help students in time.</h3>
              <p>See which students may need extra help and why, early enough to make a difference.</p>
            </Tilt>
            <Tilt className="bento b-audit" max={5}>
              <span className="bento-k">Activity</span>
              <h3>Every action is recorded.</h3>
              <ul className="lp-log">
                <li><b>Results uploaded</b><span>38 rows</span></li>
                <li><b>Report created</b><span>10 points</span></li>
                <li><b>Support list opened</b><span>officer</span></li>
              </ul>
            </Tilt>
          </div>
        </section>

        {/* ---------- numbers ---------- */}
        <section className="lp-numbers" aria-label="In numbers">
          <ParallaxImage src={PHOTOS.hackathon} className="lp-numbers-bg" speed={14} reveal={false} />
          <div className="lp-numbers-grid">
            {[['9', 'B.Tech branches in one view'], ['3', 'offer types: Super Dream, Dream and Mass'], ['1', 'place for every drive result'], ['0', 'decisions made by the computer']].map(([v, l]) => (
              <div key={l}><div className="lp-num"><RollingNumber text={v} /></div><p>{l}</p></div>
            ))}
          </div>
        </section>

        {/* ---------- how it works: sticky stack ---------- */}
        <section className="lp-how" id="how" aria-labelledby="how-title">
          <div className="lp-head">
            <div className="kicker">How it works</div>
            <RevealText className="lp-h2" trigger="scroll"><span id="how-title">Three simple steps after every drive.</span></RevealText>
          </div>
          <div className="lp-stack">
            {STEPS.map((s, i) => (
              <article className="lp-step" key={s.n} style={{ '--i': i } as CSSProperties}>
                <div className="lp-step-copy">
                  <span className="lp-frame-n">{s.n}</span>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </div>
                <div className="lp-step-img"><img src={s.src} alt="" loading="lazy" style={{ objectPosition: s.pos }} /></div>
              </article>
            ))}
          </div>
        </section>

        {/* ---------- closing ---------- */}
        <section className="lp-cta" aria-labelledby="cta-title">
          <ParallaxImage src={PHOTOS.aerial} className="lp-cta-bg" speed={12} />
          <div className="lp-cta-in">
            <RevealText className="lp-cta-title" trigger="scroll"><span id="cta-title">Ready for the next drive?</span></RevealText>
            <Magnetic><button type="button" className="btn primary lg" data-cursor="Go" onClick={toSignIn}>Open the dashboard <span aria-hidden>↑</span></button></Magnetic>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <Logo size={28} />
        <span>Career Development Centre · SRM KTR</span>
      </footer>
    </div>
  )
}
