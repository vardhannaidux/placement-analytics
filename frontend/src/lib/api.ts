// Typed client for the FastAPI backend (/api/v1). Keys live in sessionStorage only.
import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'

const KEY = 'pl-key'
export const getKey = () => sessionStorage.getItem(KEY)
export const setKey = (k: string | null) => (k ? sessionStorage.setItem(KEY, k) : sessionStorage.removeItem(KEY))

export class ApiError extends Error {
  status: number
  code: string
  requestId?: string
  details?: unknown
  constructor(status: number, code: string, message: string, requestId?: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
  }
}

export type Params = Record<string, string | number | boolean | null | undefined>

function qs(params?: Params) {
  if (!params) return ''
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export async function request<T>(method: string, path: string, opts: { params?: Params; body?: unknown; form?: FormData; key?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  const key = opts.key ?? getKey()
  if (key) headers['X-API-Key'] = key
  let body: BodyInit | undefined
  if (opts.form) body = opts.form
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  let res: Response
  try {
    res = await fetch(`${path}${qs(opts.params)}`, { method, headers, body })
  } catch {
    throw new ApiError(0, 'OFFLINE', 'The analytics service could not be reached.')
  }
  const rid = res.headers.get('X-Request-ID') ?? undefined
  if (!res.ok) {
    let err: { code?: string; message?: string; request_id?: string; details?: unknown } = {}
    try { err = (await res.json()).error ?? {} } catch { /* non-JSON */ }
    if (res.status === 401 && path !== '/api/v1/me') window.dispatchEvent(new Event('pl:unauthorized'))
    throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? res.statusText, err.request_id ?? rid, err.details)
  }
  return res.json() as Promise<T>
}

export function useApi<T>(path: string | null, params?: Params, opts?: Partial<UseQueryOptions<T, ApiError>>) {
  return useQuery<T, ApiError>({
    queryKey: [path, params],
    queryFn: () => request<T>('GET', path!, { params }),
    enabled: !!path,
    ...opts,
  })
}

export function useMutate<T, V = unknown>(fn: (v: V) => Promise<T>, invalidate: string[] = []) {
  const qc = useQueryClient()
  return useMutation<T, ApiError, V>({
    mutationFn: fn,
    onSuccess: () => {
      if (invalidate.length === 0) qc.invalidateQueries()
      else invalidate.forEach((p) => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(p) }))
    },
  })
}

// ---------------------------------------------------------------- shapes
export type Me = { username: string; role: 'admin' | 'analyst' | 'viewer' | 'student'; permissions: string[] }
export type Summary = {
  students: number; placed: number; placement_rate: number | null; placement_rate_ci95: [number, number] | null
  median_package_lpa: number | null; mean_package_lpa: number | null; max_package_lpa: number | null
  total_offers: number; multi_offer_students: number; recruiters?: number
  current_batch: { batch_year: number; students: number; placed_so_far: number }
}
export type Group = {
  group: string; students: number; suppressed: boolean; placed?: number; placement_rate?: number
  ci95_low?: number; ci95_high?: number; median_package_lpa?: number | null; avg_cgpa?: number
}
export type Breakdown = { by: string; min_cell_size: number; groups: Group[] }
export type TrendPoint = { batch_year: number; students: number; suppressed: boolean; rate?: number; ci95_low?: number; ci95_high?: number }
export type TrendBy = { by: string; overall_rate: number | null; groups: { group: string; students: number; rate: number; points: TrendPoint[] }[] }
export type Forecast = {
  available: boolean; reason?: string; target_batch?: number
  history: { batch_year: number; rate: number; students?: number }[]
  backtest?: Record<string, number>[]; scores?: Record<string, { mae: number; rmse: number }>
  selected_method?: string; forecast_rate?: number; interval_approx_95?: [number, number]; baseline_method?: string; note?: string
}
export type Model = {
  available: boolean; reason?: string; n_train?: number; cv_auc?: number; cv_brier?: number; baseline_auc?: number
  baseline_brier?: number; baseline?: string; importance?: { feature: string; odds_ratio_per_sd: number; coef_std: number }[]
}
export type Insight = { category: string; severity: 'high' | 'medium' | 'info'; title: string; finding: string; recommendation: string; evidence: unknown }
export type InsightReport = {
  id: number; created_at?: string; created_by?: string; insights: Insight[]; caveat?: string; warning?: string
  overall?: Summary; model?: Model; duration_ms?: number; params?: { note?: string | null }
  generated_for?: { completed_batches: number[]; current_batch: number; students: number }
}
export type Page<T> = { items: T[]; total: number; limit: number; offset: number }
export type Student = {
  id: number; student_ref: string; batch_year: number; department: string; cgpa: number; tenth_pct: number | null
  twelfth_pct: number | null; backlogs: number; internships: number; certifications: number; projects: number
  aptitude_score: number | null; communication_score: number | null; n_offers?: number; best_package?: number | null
  created_at: string; updated_at: string
  offers?: { id: number; company: string; tier: string; package_lpa: number; offer_date: string | null }[]
}
export type RiskRow = {
  student_ref: string; department: string; probability: number; flag: boolean; weakest_factors: string[]
  cgpa: number; internships: number; backlogs: number; aptitude_score: number | null
}
export type UploadResult = {
  job_id: number; filename: string; rows_received: number; students_new: number; students_updated: number
  offers_new: number; rows_duplicate: number; rows_rejected: number
}

export const DEPARTMENTS = ['CSE', 'AIML', 'DS', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL', 'BIOTECH'] as const
export const DEPT_NAMES: Record<string, string> = {
  CSE: 'Computer Science & Engg.', AIML: 'CSE (AI & ML)', DS: 'CSE (Data Science)', IT: 'Information Technology',
  ECE: 'Electronics & Communication', EEE: 'Electrical & Electronics', MECH: 'Mechanical', CIVIL: 'Civil',
  BIOTECH: 'Biotechnology',
}
/** Graduating batches in the dataset; the last one is the season in progress. */
export const BATCHES = [2022, 2023, 2024, 2025, 2026, 2027]
export const COMPLETED_BATCHES = BATCHES.slice(0, -1)
