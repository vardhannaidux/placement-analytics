// Hand-built SVG charts. Mark specs: 2px lines, r>=4 dots with a 2px surface ring,
// <=24px bars with a 4px rounded data-end, hairline solid grid, sparing direct labels.
import { useState, type ReactNode } from 'react'
import { scaleBand, scaleLinear, scaleLog, scalePoint } from 'd3-scale'
import { area, line, curveMonotoneX } from 'd3-shape'
import { useMeasure } from './ui'
import { pct } from '../lib/format'

type Tip = { x: number; y: number; content: ReactNode } | null

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null
  return <div className="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.content}</div>
}

/** Status of a group against a reference: CI entirely above / below / overlapping. */
export function standing(lo: number, hi: number, ref: number): 'above' | 'below' | 'within' {
  if (lo > ref) return 'above'
  if (hi < ref) return 'below'
  return 'within'
}
const STANDING_COLOR = { above: 'var(--series)', below: 'var(--accent)', within: 'var(--neutral)' }

function niceRateDomain(values: number[], pad = 0.06): [number, number] {
  const lo = Math.max(0, Math.floor((Math.min(...values) - pad) * 10) / 10)
  const hi = Math.min(1, Math.ceil((Math.max(...values) + pad) * 10) / 10)
  return [lo, hi]
}

// ---------------------------------------------------------------- trend with CI band
export type TrendDatum = { x: number; y: number; lo?: number; hi?: number; n?: number }

export function TrendChart({ data, height = 260, reference, referenceLabel, annotateMin = true, label }: {
  data: TrendDatum[]; height?: number; reference?: number; referenceLabel?: string; annotateMin?: boolean; label: string
}) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const [hover, setHover] = useState<number | null>(null)
  const m = { t: 16, r: 64, b: 28, l: 40 }
  const w = Math.max(0, width - m.l - m.r)
  const h = height - m.t - m.b
  const vals = data.flatMap((d) => [d.y, d.lo ?? d.y, d.hi ?? d.y, ...(reference !== undefined ? [reference] : [])])
  const x = scalePoint<number>().domain(data.map((d) => d.x)).range([0, w]).padding(0.25)
  const y = scaleLinear().domain(vals.length ? niceRateDomain(vals) : [0, 1]).range([h, 0])
  const band = area<TrendDatum>().x((d) => x(d.x)!).y0((d) => y(d.lo ?? d.y)).y1((d) => y(d.hi ?? d.y)).curve(curveMonotoneX)
  const ln = line<TrendDatum>().x((d) => x(d.x)!).y((d) => y(d.y)).curve(curveMonotoneX)
  const min = data.length ? data.reduce((a, b) => (b.y < a.y ? b : a)) : null
  const last = data[data.length - 1]

  return (
    <div className="chart" ref={ref} onMouseLeave={() => { setTip(null); setHover(null) }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            <g className="grid">{y.ticks(4).map((t) => <line key={t} x1={0} x2={w} y1={y(t)} y2={y(t)} />)}</g>
            <g className="tick">{y.ticks(4).map((t) => <text key={t} x={-10} y={y(t)} dy="0.32em" textAnchor="end">{Math.round(t * 100)}%</text>)}</g>
            <g className="tick">{data.map((d) => <text key={d.x} x={x(d.x)} y={h + 20} textAnchor="middle" style={hover === d.x ? { fill: 'var(--ink)', fontWeight: 600 } : undefined}>{d.x}</text>)}</g>
            {reference !== undefined && (
              <g>
                <line x1={0} x2={w} y1={y(reference)} y2={y(reference)} stroke="var(--ink)" strokeWidth={1} opacity={0.55} />
                <text x={4} y={y(reference) - 7} className="annot">{referenceLabel ?? pct(reference)}</text>
              </g>
            )}
            {data.some((d) => d.lo !== undefined) && <path className="fade-late" d={band(data) ?? ''} fill="var(--series-wash)" />}
            <path className="draw" pathLength={1} d={ln(data) ?? ''} fill="none" stroke="var(--series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={h} stroke="var(--ink-3)" strokeWidth={1} />}
            {data.map((d) => (
              <circle key={d.x} className="pop" style={{ animationDelay: `${300 + data.indexOf(d) * 90}ms` }} cx={x(d.x)} cy={y(d.y)} r={hover === d.x ? 5.5 : 4} fill="var(--series)" stroke="var(--paper)" strokeWidth={2} />
            ))}
            {last && <text x={x(last.x)! + 10} y={y(last.y)} dy="0.32em" className="annot-strong">{pct(last.y)}</text>}
            {annotateMin && min && min !== last && (
              <text x={x(min.x)} y={y(min.lo ?? min.y) + 18} textAnchor="middle" className="annot">low · {pct(min.y)}</text>
            )}
            {data.map((d) => {
              const step = data.length > 1 ? w / data.length : w
              return (
                <rect key={d.x} x={x(d.x)! - step / 2} y={0} width={step} height={h} fill="transparent"
                  onMouseMove={() => {
                    setHover(d.x)
                    setTip({ x: m.l + x(d.x)!, y: m.t + y(d.y), content: (
                      <>
                        <b>Batch {d.x}</b><br />
                        <span className="t-k">Placed</span> {pct(d.y)}<br />
                        {d.lo !== undefined && <><span className="t-k">Likely range</span> {pct(d.lo)}–{pct(d.hi)}<br /></>}
                        {d.n !== undefined && <><span className="t-k">Students</span> {d.n}</>}
                      </>
                    ) })
                  }} />
              )
            })}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- ranked dot + CI whisker vs reference
export type RangeDatum = { key: string; label: string; value: number; lo: number; hi: number; n: number; extra?: ReactNode }

export function RangeChart({ data, reference, referenceLabel = 'Institute', label, onSelect, keepOrder = false }: {
  data: RangeDatum[]; reference: number; referenceLabel?: string; label: string; onSelect?: (k: string) => void; keepOrder?: boolean
}) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const sorted = keepOrder ? data : [...data].sort((a, b) => b.value - a.value)
  const row = 34
  const m = { t: 30, r: 56, b: 24, l: 150 }
  const w = Math.max(0, width - m.l - m.r)
  const h = sorted.length * row
  const x = scaleLinear().domain(niceRateDomain(sorted.flatMap((d) => [d.lo, d.hi]).concat(reference), 0.04)).range([0, w])
  const y = scaleBand().domain(sorted.map((d) => d.key)).range([0, h])

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={h + m.t + m.b} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            <g className="grid">{x.ticks(5).map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={h} />)}</g>
            <g className="tick">{x.ticks(5).map((t) => <text key={t} x={x(t)} y={h + 18} textAnchor="middle">{Math.round(t * 100)}%</text>)}</g>
            <line x1={x(reference)} x2={x(reference)} y1={-8} y2={h} stroke="var(--ink)" strokeWidth={1} />
            <text x={x(reference)} y={-14} textAnchor="middle" className="annot-strong">{referenceLabel} {pct(reference)}</text>
            {sorted.map((d) => {
              const s = standing(d.lo, d.hi, reference)
              const cy = y(d.key)! + y.bandwidth() / 2
              return (
                <g key={d.key} style={{ cursor: onSelect ? 'pointer' : undefined }}
                  onClick={() => onSelect?.(d.key)}
                  onMouseMove={() => setTip({ x: m.l + x(d.value), y: m.t + cy - 6, content: (
                    <>
                      <b>{d.label}</b><br />
                      <span className="t-k">Placed</span> {pct(d.value)} <span className="t-k">of</span> {d.n}<br />
                      <span className="t-k">Likely range</span> {pct(d.lo)}–{pct(d.hi)}<br />
                      <span className="t-k">vs {referenceLabel.toLowerCase()}</span> {s === 'within' ? 'not distinguishable' : s}
                      {d.extra && <><br />{d.extra}</>}
                    </>
                  ) })}>
                  <rect x={-m.l} y={y(d.key)} width={width} height={y.bandwidth()} fill="transparent" />
                  <text x={-14} y={cy} dy="0.32em" textAnchor="end" style={{ fill: 'var(--ink)', fontSize: 12.5 }}>{d.label}</text>
                  <line className="grow-x" style={{ animationDelay: `${sorted.indexOf(d) * 60}ms` }} x1={x(d.lo)} x2={x(d.hi)} y1={cy} y2={cy} stroke={STANDING_COLOR[s]} strokeWidth={2} strokeLinecap="round" opacity={0.55} />
                  <circle className="pop" style={{ animationDelay: `${200 + sorted.indexOf(d) * 60}ms` }} cx={x(d.value)} cy={cy} r={5.5} fill={STANDING_COLOR[s]} stroke="var(--paper)" strokeWidth={2} />
                  <text x={w + 10} y={cy} dy="0.32em" className="num" style={{ fill: 'var(--ink)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{pct(d.value)}</text>
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

export function StandingLegend() {
  return (
    <div className="legend">
      <span><i style={{ background: 'var(--series)' }} />Clearly above average</span>
      <span><i style={{ background: 'var(--accent)' }} />Clearly below average</span>
      <span><i style={{ background: 'var(--neutral)' }} />Close to average</span>
    </div>
  )
}

// ---------------------------------------------------------------- small multiple (mini trend)
export function MiniTrend({ points, overall, domain, label }: {
  points: { x: number; y: number; lo?: number; hi?: number }[]; overall: number; domain: [number, number]; label: string
}) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const height = 110
  const m = { t: 8, r: 34, b: 18, l: 2 }
  const w = Math.max(0, width - m.l - m.r)
  const h = height - m.t - m.b
  const x = scalePoint<number>().domain(points.map((p) => p.x)).range([0, w]).padding(0.1)
  const y = scaleLinear().domain(domain).range([h, 0])
  const ln = line<{ x: number; y: number }>().x((d) => x(d.x)!).y((d) => y(d.y)).curve(curveMonotoneX)
  const bd = area<{ x: number; lo?: number; hi?: number; y: number }>().x((d) => x(d.x)!).y0((d) => y(d.lo ?? d.y)).y1((d) => y(d.hi ?? d.y)).curve(curveMonotoneX)
  const last = points[points.length - 1]
  const below = last && last.hi !== undefined && last.hi < overall
  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      {width > 0 && last && (
        <svg width={width} height={height} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            <line x1={0} x2={w} y1={y(overall)} y2={y(overall)} stroke="var(--ink-3)" strokeWidth={1} />
            <path d={bd(points) ?? ''} fill="var(--series-wash)" />
            <path className="draw" pathLength={1} d={ln(points) ?? ''} fill="none" stroke="var(--series)" strokeWidth={2} />
            <circle cx={x(last.x)} cy={y(last.y)} r={4} fill={below ? 'var(--accent)' : 'var(--series)'} stroke="var(--paper)" strokeWidth={2} />
            <text x={x(last.x)! + 8} y={y(last.y)} dy="0.32em" className="annot-strong" style={{ fontSize: 11 }}>{pct(last.y, 0)}</text>
            <text x={0} y={h + 14} className="tick" style={{ fill: 'var(--ink-3)', fontSize: 10.5 }}>{points[0].x}</text>
            <text x={w} y={h + 14} textAnchor="end" style={{ fill: 'var(--ink-3)', fontSize: 10.5 }}>{last.x}</text>
            {points.map((p) => (
              <rect key={p.x} x={x(p.x)! - w / points.length / 2} y={0} width={w / points.length} height={h} fill="transparent"
                onMouseMove={() => setTip({ x: m.l + x(p.x)!, y: m.t + y(p.y), content: <><b>{p.x}</b> · {pct(p.y)}{p.lo !== undefined && <><br /><span className="t-k">CI</span> {pct(p.lo)}–{pct(p.hi)}</>}</> })} />
            ))}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- sparkline
export function Sparkline({ values, width = 120, height = 32 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null
  const x = scaleLinear().domain([0, values.length - 1]).range([2, width - 6])
  const y = scaleLinear().domain([Math.min(...values), Math.max(...values)]).range([height - 4, 4])
  const d = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX)(values) ?? ''
  return (
    <svg width={width} height={height} aria-hidden style={{ display: 'block', overflow: 'visible' }}>
      <path className="draw" pathLength={1} d={d} fill="none" stroke="var(--series)" strokeWidth={1.75} strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3} fill="var(--accent)" />
    </svg>
  )
}

// ---------------------------------------------------------------- forecast
export function ForecastChart({ history, target, value, lo, hi, label }: {
  history: { batch_year: number; rate: number }[]; target: number; value: number; lo: number; hi: number; label: string
}) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const height = 300
  const m = { t: 20, r: 110, b: 28, l: 40 }
  const w = Math.max(0, width - m.l - m.r)
  const h = height - m.t - m.b
  const years = [...history.map((d) => d.batch_year), target]
  const x = scalePoint<number>().domain(years).range([0, w]).padding(0.3)
  const y = scaleLinear().domain(niceRateDomain([...history.map((d) => d.rate), lo, hi])).range([h, 0])
  const ln = line<{ batch_year: number; rate: number }>().x((d) => x(d.batch_year)!).y((d) => y(d.rate))
  const last = history[history.length - 1]
  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            <rect x={x(target)! - 26} y={0} width={52} height={h} fill="var(--surface-2)" />
            <text x={x(target)} y={-6} textAnchor="middle" style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.1em', fill: 'var(--ink-3)' }}>FORECAST</text>
            <g className="grid">{y.ticks(5).map((t) => <line key={t} x1={0} x2={w} y1={y(t)} y2={y(t)} />)}</g>
            <g className="tick">{y.ticks(5).map((t) => <text key={t} x={-10} y={y(t)} dy="0.32em" textAnchor="end">{Math.round(t * 100)}%</text>)}</g>
            <g className="tick">{years.map((yr) => <text key={yr} x={x(yr)} y={h + 20} textAnchor="middle">{yr}</text>)}</g>
            <path className="draw" pathLength={1} d={ln(history) ?? ''} fill="none" stroke="var(--series)" strokeWidth={2} strokeLinejoin="round" />
            <line x1={x(last.batch_year)} y1={y(last.rate)} x2={x(target)} y2={y(value)} stroke="var(--accent)" strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
            {history.map((d) => (
              <circle key={d.batch_year} cx={x(d.batch_year)} cy={y(d.rate)} r={4} fill="var(--series)" stroke="var(--paper)" strokeWidth={2}
                onMouseMove={() => setTip({ x: m.l + x(d.batch_year)!, y: m.t + y(d.rate), content: <><b>Batch {d.batch_year}</b><br />Actual {pct(d.rate)}</> })} />
            ))}
            <line x1={x(target)} x2={x(target)} y1={y(lo)} y2={y(hi)} stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" />
            {[lo, hi].map((v) => <line key={v} x1={x(target)! - 8} x2={x(target)! + 8} y1={y(v)} y2={y(v)} stroke="var(--accent)" strokeWidth={2} />)}
            <rect x={x(target)! - 6} y={y(value) - 6} width={12} height={12} transform={`rotate(45 ${x(target)} ${y(value)})`} fill="var(--accent)" stroke="var(--paper)" strokeWidth={2}
              onMouseMove={() => setTip({ x: m.l + x(target)!, y: m.t + y(value), content: <><b>Batch {target} · forecast</b><br />{pct(value)}<br /><span className="t-k">approx. 95%</span> {pct(lo)}–{pct(hi)}</> })} />
            <text x={x(target)! + 34} y={y(value)} dy="0.32em" className="annot-strong">{pct(value)}</text>
            <text x={x(target)! + 34} y={y(hi)} dy="0.32em" className="annot">{pct(hi)}</text>
            <text x={x(target)! + 34} y={y(lo)} dy="0.32em" className="annot">{pct(lo)}</text>
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- coefficient (odds ratio) plot
export function OddsChart({ data, label }: { data: { key: string; label: string; or: number }[]; label: string }) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const row = 30
  const m = { t: 26, r: 52, b: 26, l: 160 }
  const w = Math.max(0, width - m.l - m.r)
  const h = data.length * row
  const ext = Math.max(...data.map((d) => Math.max(d.or, 1 / d.or)), 1.5) * 1.08
  const x = scaleLog().domain([1 / ext, ext]).range([0, w])
  const y = scaleBand().domain(data.map((d) => d.key)).range([0, h])
  const ticks = [0.5, 0.67, 1, 1.5, 2].filter((t) => t >= 1 / ext && t <= ext)
  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={h + m.t + m.b} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            <g className="grid">{ticks.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={h} />)}</g>
            <g className="tick">{ticks.map((t) => <text key={t} x={x(t)} y={h + 18} textAnchor="middle">×{t}</text>)}</g>
            <line x1={x(1)} x2={x(1)} y1={-6} y2={h} stroke="var(--ink)" strokeWidth={1} />
            <text x={x(1) - 8} y={-10} textAnchor="end" className="annot">← lower odds</text>
            <text x={x(1) + 8} y={-10} className="annot">higher odds →</text>
            {data.map((d) => {
              const cy = y(d.key)! + y.bandwidth() / 2
              const c = Math.abs(Math.log(d.or)) < 0.05 ? 'var(--neutral)' : d.or > 1 ? 'var(--series)' : 'var(--accent)'
              return (
                <g key={d.key} onMouseMove={() => setTip({ x: m.l + x(d.or), y: m.t + cy - 6, content: <><b>{d.label}</b><br />Odds × {d.or.toFixed(2)} per 1 SD increase</> })}>
                  <rect x={-m.l} y={y(d.key)} width={width} height={y.bandwidth()} fill="transparent" />
                  <text x={-14} y={cy} dy="0.32em" textAnchor="end" style={{ fill: 'var(--ink)', fontSize: 12.5 }}>{d.label}</text>
                  <line className="grow-x" style={{ animationDelay: `${data.indexOf(d) * 60}ms` }} x1={x(1)} x2={x(d.or)} y1={cy} y2={cy} stroke={c} strokeWidth={2} />
                  <circle cx={x(d.or)} cy={cy} r={5} fill={c} stroke="var(--paper)" strokeWidth={2} />
                  <text x={w + 10} y={cy} dy="0.32em" style={{ fill: 'var(--ink)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>×{d.or.toFixed(2)}</text>
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- ranked bars (single series)
export function BarList({ data, format, label, max }: { data: { key: string; label: string; value: number; note?: string }[]; format: (v: number) => string; label: string; max?: number }) {
  const [ref, width] = useMeasure<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const row = 30
  const m = { t: 2, r: 64, b: 2, l: 170 }
  const w = Math.max(0, width - m.l - m.r)
  const x = scaleLinear().domain([0, max ?? Math.max(...data.map((d) => d.value), 1)]).range([0, w])
  const bh = 10
  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      {width > 0 && (
        <svg width={width} height={data.length * row + m.t + m.b} role="img" aria-label={label}>
          <g transform={`translate(${m.l},${m.t})`}>
            {data.map((d, i) => {
              const cy = i * row + row / 2
              const bw = Math.max(2, x(d.value))
              const r = Math.min(4, bw / 2)
              const p = `M0,${cy - bh / 2} H${bw - r} Q${bw},${cy - bh / 2} ${bw},${cy - bh / 2 + r} V${cy + bh / 2 - r} Q${bw},${cy + bh / 2} ${bw - r},${cy + bh / 2} H0 Z`
              return (
                <g key={d.key} onMouseMove={() => setTip({ x: m.l + bw, y: m.t + cy - 4, content: <><b>{d.label}</b><br />{format(d.value)}{d.note && <><br /><span className="t-k">{d.note}</span></>}</> })}>
                  <rect x={-m.l} y={i * row} width={width} height={row} fill="transparent" />
                  <text x={-14} y={cy} dy="0.32em" textAnchor="end" style={{ fill: 'var(--ink)', fontSize: 12.5 }}>{d.label}</text>
                  <path className="grow-x" style={{ animationDelay: `${i * 50}ms` }} d={p} fill="var(--series)" />
                  <text x={bw + 8} y={cy} dy="0.32em" style={{ fill: 'var(--ink-2)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{format(d.value)}</text>
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  )
}

// ---------------------------------------------------------------- tall segmented bar (part-to-whole)
const TIER_ORDER = ['Super Dream', 'Dream', 'Mass']
const TIER_FILL: Record<string, { bg: string; fg: string }> = {
  'Super Dream': { bg: '#e8a317', fg: '#121212' }, Dream: { bg: '#15803d', fg: '#ffffff' },
  Mass: { bg: '#d4d4d4', fg: '#121212' },
}
export function TierBar({ tiers }: { tiers: { tier: string; offers: number; median_package: number }[] }) {
  const [tip, setTip] = useState<Tip>(null)
  const [ref, width] = useMeasure<HTMLDivElement>()
  const total = tiers.reduce((a, t) => a + t.offers, 0)
  const ordered = TIER_ORDER.map((k) => tiers.find((t) => t.tier === k)).filter(Boolean) as typeof tiers
  const starts = ordered.map((_, i) => ordered.slice(0, i).reduce((a, t) => a + t.offers / total, 0))
  return (
    <div>
      <div className="legend">{ordered.map((t) => <span key={t.tier}><i style={{ background: TIER_FILL[t.tier].bg, borderRadius: 2 }} />{t.tier}</span>)}</div>
      <div className="chart" ref={ref} style={{ height: 28 }} onMouseLeave={() => setTip(null)}
        role="img" aria-label={`Offers by tier: ${ordered.map((t) => `${t.tier} ${Math.round((t.offers / total) * 100)}%`).join(', ')}`}>
        {width > 0 && ordered.map((t, i) => {
          const share = t.offers / total
          const left = starts[i] * width
          const segW = share * width - 2
          return (
            <div key={t.tier} style={{ position: 'absolute', left, width: Math.max(0, segW), height: 28, background: TIER_FILL[t.tier].bg, borderRadius: 4, color: TIER_FILL[t.tier].fg, fontSize: 12, fontWeight: 600, lineHeight: '28px', paddingLeft: 8, overflow: 'hidden', whiteSpace: 'nowrap' }}
              onMouseMove={() => setTip({ x: left + segW / 2, y: 0, content: <><b>{t.tier}</b><br />{t.offers} offers · {Math.round(share * 100)}%<br /><span className="t-k">median</span> ₹{t.median_package} L</> })}>
              {segW > 44 ? `${Math.round(share * 100)}%` : ''}
            </div>
          )
        })}
        <Tooltip tip={tip} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- probability meter for tables
export function ProbMeter({ p, threshold }: { p: number; threshold: number }) {
  const below = p < threshold
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 150 }}>
      <div style={{ position: 'relative', flex: 1, height: 6, background: 'var(--surface-2)', borderRadius: 3 }}>
        <div style={{ width: `${p * 100}%`, height: '100%', background: below ? 'var(--accent)' : 'var(--series)', borderRadius: 3 }} />
        <div style={{ position: 'absolute', left: `${threshold * 100}%`, top: -3, bottom: -3, width: 1, background: 'var(--ink)' }} />
      </div>
      <span className="num" style={{ width: 40, textAlign: 'right' }}>{pct(p, 0)}</span>
    </div>
  )
}
