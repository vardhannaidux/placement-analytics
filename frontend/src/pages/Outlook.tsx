import { useState } from 'react'
import { useApi, DEPARTMENTS, DEPT_NAMES, type Forecast } from '../lib/api'
import { pct, titleCase } from '../lib/format'
import { Empty, ErrorState, Loading, PageHead, Section, Select } from '../components/ui'
import { BarList, ForecastChart } from '../components/charts'

const METHOD: Record<string, string> = {
  naive_last_year: 'Same as last year', historical_mean: 'Average of past years', linear_trend: 'Straight-line trend',
}

export default function Outlook() {
  const [dept, setDept] = useState<string | ''>('')
  const f = useApi<Forecast>('/api/v1/analytics/forecast', { department: dept || undefined })
  const d = f.data

  return (
    <>
      <PageHead kicker="Outlook" title={d?.available ? <>Batch {d.target_batch} is on course for about {pct(d.forecast_rate, 0)}</> : 'Forecast for the current batch'}
        dek="Three simple methods were tried on past years. The one that guessed best is used for this year's forecast."
        aside={<Select label="Department" value={dept} onChange={(v) => setDept(v as string)}
          options={[{ value: '', label: 'Whole institute' }, ...DEPARTMENTS.map((x) => ({ value: x, label: DEPT_NAMES[x] }))]} />} />

      {f.isPending ? <Loading chart rows={2} /> : f.isError && !d ? <ErrorState error={f.error} retry={() => f.refetch()} /> :
        !d?.available ? <Empty title="Not enough seasons to forecast yet.">{d?.reason}</Empty> : (
          <>
            <Section idx="01" title={`Placement rate, history and forecast${dept ? ` · ${DEPT_NAMES[dept]}` : ''}`}
              note={`Red: forecast for ${d.target_batch}, likely between ${pct(d.interval_approx_95![0])} and ${pct(d.interval_approx_95![1])}.`}>
              <ForecastChart label="Placement rate history and forecast" history={d.history} target={d.target_batch!} value={d.forecast_rate!}
                lo={d.interval_approx_95![0]} hi={d.interval_approx_95![1]} />
            </Section>
            <div className="cols-2">
              <Section idx="02" title="How each method would have done" note="Average miss on past years, in percentage points. Shorter is better.">
                <BarList label="Backtest error by method" format={(v) => `${(v * 100).toFixed(1)} pts`}
                  data={Object.entries(d.scores!).sort((a, b) => a[1].mae - b[1].mae).map(([k, v]) => ({ key: k, label: `${METHOD[k] ?? titleCase(k)}${k === d.selected_method ? ' ✓' : ''}`, value: v.mae, note: `RMSE ${(v.rmse * 100).toFixed(1)} pts` }))} />
              </Section>
              <Section idx="03" title="Past years, method by method">
                <table className="data">
                  <thead><tr><th>Batch</th><th className="r">Actual</th>{Object.keys(METHOD).map((m) => <th key={m} className="r">{METHOD[m]}</th>)}</tr></thead>
                  <tbody>{d.backtest!.map((r) => (
                    <tr key={r.batch_year}>
                      <td className="num">{r.batch_year}</td><td className="r num"><b>{pct(r.actual)}</b></td>
                      {Object.keys(METHOD).map((m) => <td key={m} className="r num muted">{pct(r[m])}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </Section>
            </div>
            <div className="note neutral"><b>Read with care.</b> {d.note} The forecast assumes the recruiting market behaves like recent years. A turn like the 2024 IT-services hiring slowdown will not be foreseen.</div>
          </>
        )}
    </>
  )
}
