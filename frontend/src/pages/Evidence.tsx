import { useApi, type Model } from '../lib/api'
import { feature, pct } from '../lib/format'
import { ErrorState, Loading, PageHead, Section, Empty } from '../components/ui'
import { OddsChart } from '../components/charts'

type Test = Record<string, number | string | number[] | null> & { test: string; p_value: number | null }

const READOUT: Record<string, (t: Test) => string> = {
  department_vs_placement: (t) => `Placement rates differ by department more than chance would explain (Cramér's V ${t.cramers_v}, a ${Number(t.cramers_v) < 0.1 ? 'small' : Number(t.cramers_v) < 0.3 ? 'modest' : 'large'} association).`,
  cgpa_placed_vs_unplaced: (t) => `Placed students had a median CGPA of ${t.median_placed} against ${t.median_unplaced} for those not placed.`,
  aptitude_score_placed_vs_unplaced: (t) => `Median aptitude score ${t.median_placed} for placed students, ${t.median_unplaced} for the rest.`,
  communication_score_placed_vs_unplaced: (t) => `Median communication score ${t.median_placed} versus ${t.median_unplaced}.`,
  internship_effect: (t) => `With an internship: ${pct(Number(t.rate_1))} placed; without: ${pct(Number(t.rate_2))}.`,
  backlog_effect: (t) => `With backlogs: ${pct(Number(t.rate_1))} placed; without: ${pct(Number(t.rate_2))}.`,
  cgpa_vs_package: (t) => `Among placed students, higher CGPA goes with higher packages (Spearman ρ ${t.rho}).`,
}
const QUESTION: Record<string, string> = {
  department_vs_placement: 'Does department matter?',
  cgpa_placed_vs_unplaced: 'Do placed students have higher CGPA?',
  aptitude_score_placed_vs_unplaced: 'Does the aptitude test separate them?',
  communication_score_placed_vs_unplaced: 'And communication scores?',
  internship_effect: 'Do internships help?',
  backlog_effect: 'Do backlogs hurt?',
  cgpa_vs_package: 'Does CGPA track package size?',
}

function pLabel(p: number | null) {
  if (p === null) return '–'
  return p < 0.001 ? '< 0.001' : p.toFixed(3)
}

export default function Evidence() {
  const tests = useApi<Record<string, Test>>('/api/v1/analytics/stat-tests')
  const model = useApi<Model>('/api/v1/analytics/model')

  return (
    <>
      <PageHead kicker="Evidence" title="What drives placement"
        dek="Each question is checked against the data. A small p-value means the pattern is real, not luck. It shows a link, not the cause." />

      <Section idx="01" title="Seven questions, answered">
        {tests.isPending ? <Loading rows={7} /> : tests.isError && !tests.data ? <ErrorState error={tests.error} retry={() => tests.refetch()} /> : (
          <div className="table-wrap" tabIndex={0}>
            <table className="data">
              <thead><tr><th style={{ width: '24%' }}>Question</th><th>What the data shows</th><th>Test</th><th className="r">p-value</th><th className="r">Verdict</th></tr></thead>
              <tbody>
                {Object.entries(tests.data!).map(([k, t]) => {
                  const sig = t.p_value !== null && t.p_value < 0.05
                  return (
                    <tr key={k}>
                      <td style={{ fontFamily: 'var(--serif)', fontSize: 16 }}>{QUESTION[k] ?? k}</td>
                      <td className="muted">{READOUT[k]?.(t) ?? ''}</td>
                      <td className="faint" style={{ fontSize: 12 }}>{t.test}</td>
                      <td className="r num">{pLabel(t.p_value)}</td>
                      <td className="r"><span className={`tag ${sig ? 'high' : 'info'}`}>{sig ? 'Real pattern' : 'Could be chance'}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section idx="02" title="All factors together" note="All factors looked at together. Longer bars to the right mean the factor raises the chance of an offer; to the left, it lowers it.">
        {model.isPending ? <Loading chart rows={0} /> : model.isError && !model.data ? <ErrorState error={model.error} retry={() => model.refetch()} /> :
          !model.data?.available ? <Empty title="The model needs more data.">{model.data?.reason}</Empty> : (
            <div className="cols-3-2">
              <OddsChart label="Odds ratio per standard deviation, by factor"
                data={model.data.importance!.filter((f) => !f.feature.startsWith('dept_')).map((f) => ({ key: f.feature, label: feature(f.feature), or: f.odds_ratio_per_sd }))} />
              <div>
                <div className="hero-label">How well does it rank students?</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: '1px solid var(--rule-strong)' }}>
                  <div className="stat"><div className="label">This model</div><div className="value">{model.data.cv_auc?.toFixed(3)}</div><div className="foot">AUC, 5-fold cross-validated</div></div>
                  <div className="stat"><div className="label">Simple baseline</div><div className="value faint">{model.data.baseline_auc?.toFixed(3)}</div><div className="foot">{model.data.baseline}</div></div>
                  <div className="stat"><div className="label">Brier score</div><div className="value">{model.data.cv_brier?.toFixed(3)}</div><div className="foot">lower is better</div></div>
                  <div className="stat"><div className="label">Baseline Brier</div><div className="value faint">{model.data.baseline_brier?.toFixed(3)}</div><div className="foot">{model.data.n_train} students trained on</div></div>
                </div>
                <p className="muted" style={{ marginTop: 18 }}>
                  An AUC of 0.5 is a coin toss; 1.0 would rank every placed student above every unplaced one.
                  The model is only worth using because it clearly beats the baseline. It still misjudges individuals, which is why its output is a
                  conversation starter for counsellors, not a decision.
                </p>
              </div>
            </div>
          )}
      </Section>
    </>
  )
}
