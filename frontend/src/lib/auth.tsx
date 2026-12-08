import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, getKey, request, setKey, type Me } from './api'

type Auth = {
  me: Me | null
  ready: boolean
  can: (perm: string) => boolean
  signIn: (key: string) => Promise<void>
  signOut: () => void
}

const Ctx = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [ready, setReady] = useState(false)
  const qc = useQueryClient()

  useEffect(() => {
    const k = getKey()
    if (!k) { setReady(true); return }
    request<Me>('GET', '/api/v1/me')
      .then(setMe)
      .catch((e: ApiError) => { if (e.status === 401) setKey(null) })
      .finally(() => setReady(true))
  }, [])

  const signOut = useCallback(() => {
    setKey(null)
    setMe(null)
    qc.clear()
  }, [qc])

  useEffect(() => {
    const h = () => signOut()
    window.addEventListener('pl:unauthorized', h)
    return () => window.removeEventListener('pl:unauthorized', h)
  }, [signOut])

  const signIn = async (key: string) => {
    const m = await request<Me>('GET', '/api/v1/me', { key })
    setKey(key)
    qc.clear()
    setMe(m)
  }

  const can = (perm: string) => !!me?.permissions.includes(perm)
  return <Ctx.Provider value={{ me, ready, can, signIn, signOut }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside provider')
  return c
}

export const ROLE_LABEL: Record<string, string> = { admin: 'CDC administrator', analyst: 'Placement officer', viewer: 'Department coordinator', student: 'Student' }
