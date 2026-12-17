// Thin fetch wrapper. Access token lives in memory only; the refresh token is an
// httpOnly cookie set by the backend (PRD 8.1), so every call sends credentials.

import type { Permissions } from './types'

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1'

export type Role = 'admin' | 'manager'
export interface User {
  id: number; name: string; email: string | null; role: Role; canteenId: number | null
  /** Per-section access (PDF 1). The server enforces it; the UI only hides what would be refused. */
  permissions: Permissions
  /** May see students' phone and email unmasked. */
  contactAccess: boolean
  twoFactor: boolean
  /** Sign out after this many minutes without activity. */
  idleMinutes: number
}
export interface Session { accessToken: string; user: User }
/** Accounts with 2FA get an OTP challenge before a session. */
export interface OtpChallenge { otpRequired: true; challengeId: string; sentTo: string }
export type SignInResult = Session | OtpChallenge

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

let accessToken: string | null = null
let onSessionLost: () => void = () => {}

export function setAccessToken(t: string | null) { accessToken = t }
export function getAccessToken() { return accessToken }
export function setOnSessionLost(fn: () => void) { onSessionLost = fn }

async function raw(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json')
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
  const res = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' }).catch(() => {
    throw new ApiError(0, 'network', `Cannot reach the server at ${API_URL}. Check that the backend is running.`)
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new ApiError(res.status, body?.error?.code ?? 'http_error', body?.error?.message ?? res.statusText)
  }
  return res
}

// One in-flight refresh shared by all callers that hit 401 at the same time.
let refreshing: Promise<Session> | null = null
export function refreshSession(): Promise<Session> {
  refreshing ??= raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ app: 'admin' }) })
    .then((r) => r.json() as Promise<Session>)
    .then((s) => { setAccessToken(s.accessToken); return s })
    .finally(() => { refreshing = null })
  return refreshing
}

async function withRefresh(path: string, init: RequestInit): Promise<Response> {
  try {
    return await raw(path, init)
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || path.startsWith('/auth/')) throw e
    try {
      await refreshSession()
    } catch {
      setAccessToken(null)
      onSessionLost()
      throw e
    }
    return raw(path, init)
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await withRefresh(path, init)
  return res.status === 204 ? (undefined as T) : res.json()
}

/** Binary download (keeps the CSV BOM, which Response.text() would strip). */
export async function apiBlob(path: string): Promise<Blob> {
  return (await withRefresh(path, {})).blob()
}

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) })
export const patch = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) })
export const put = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) })
export const del = (path: string) => api<void>(path, { method: 'DELETE' })

/** Query string from an object, skipping empty values. */
export function qs(params: Record<string, string | number | null | undefined>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
