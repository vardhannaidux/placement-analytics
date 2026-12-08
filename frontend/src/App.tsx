import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import Shell from './components/Shell'
import Login from './pages/Login'
import { Loading } from './components/ui'
import { NAV } from './nav'

const pages = {
  briefing: lazy(() => import('./pages/Briefing')),
  cohorts: lazy(() => import('./pages/Cohorts')),
  evidence: lazy(() => import('./pages/Evidence')),
  outlook: lazy(() => import('./pages/Outlook')),
  reports: lazy(() => import('./pages/Reports')),
  support: lazy(() => import('./pages/Support')),
  students: lazy(() => import('./pages/Students')),
  intake: lazy(() => import('./pages/Intake')),
  controls: lazy(() => import('./pages/Controls')),
  feedback: lazy(() => import('./pages/Feedback')),
  about: lazy(() => import('./pages/About')),
  mystatus: lazy(() => import('./pages/MyStatus')),
}

export default function App() {
  const { me, ready, can } = useAuth()
  if (!ready) return <div className="page"><Loading rows={4} /></div>
  if (!me) return <Login />
  const allowed = NAV.flatMap((g) => g.items).filter((i) => !i.perm || can(i.perm))
  const home = allowed[0]?.path ?? '/about'
  return (
    <BrowserRouter>
      <Shell>
        <Suspense fallback={<div className="page"><Loading rows={5} chart /></div>}>
          <Routes>
            {allowed.map((i) => {
              const C = pages[i.id as keyof typeof pages]
              return <Route key={i.id} path={i.path} element={<C />} />
            })}
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </BrowserRouter>
  )
}
