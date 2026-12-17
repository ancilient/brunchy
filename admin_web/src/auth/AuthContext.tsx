import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import {
  api, ApiError, refreshSession, setAccessToken, setOnSessionLost,
  type OtpChallenge, type Session, type SignInResult, type User,
} from '../lib/api'
import type { Level, Section } from '../lib/types'

interface AuthState {
  user: User | null
  loading: boolean
  /** Set while an account with 2FA waits for its OTP. */
  challenge: OtpChallenge | null
  /** Why the last session ended (e.g. idle timeout), shown on the sign-in page. */
  notice: string | null
  signInWithGoogle(idToken: string): Promise<void>
  devLogin(account: string): Promise<void>
  verifyOtp(code: string): Promise<void>
  cancelOtp(): void
  signOut(reason?: string): Promise<void>
  /** Section access: can('payments') = may view, can('payments', 'edit') = may change. */
  can(section: Section, level?: Exclude<Level, 'off'>): boolean
}

const AuthContext = createContext<AuthState | null>(null)

export const NO_ACCESS = 'This account does not have dashboard access.'

function checkRole(s: Session): Session {
  // The backend refuses student/vendor for app "admin"; double-check so a misconfigured
  // backend never lets them into the UI.
  if (s.user.role !== 'admin' && s.user.role !== 'manager') throw new ApiError(403, 'forbidden', NO_ACCESS)
  return s
}

/** Signs the user out after `minutes` with no mouse, key or touch input (PDF 1: auto logout). */
function useIdleLogout(active: boolean, minutes: number, onIdle: () => void) {
  useEffect(() => {
    if (!active || !minutes) return
    let timer = setTimeout(onIdle, minutes * 60_000)
    const reset = () => { clearTimeout(timer); timer = setTimeout(onIdle, minutes * 60_000) }
    const events = ['mousedown', 'keydown', 'touchstart', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)) }
  }, [active, minutes, onIdle])
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const accept = (s: Session) => {
    checkRole(s)
    setAccessToken(s.accessToken)
    setUser(s.user)
    setChallenge(null)
    setNotice(null)
  }
  const handle = (r: SignInResult) => ('otpRequired' in r ? setChallenge(r) : accept(r))

  useEffect(() => {
    setOnSessionLost(() => setUser(null))
    // Silent sign-in from the refresh cookie on page load.
    refreshSession().then(accept).catch(() => setAccessToken(null)).finally(() => setLoading(false))
  }, [])

  const signOut = async (reason?: string) => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    setAccessToken(null)
    setUser(null)
    setNotice(reason ?? null)
  }
  const [onIdle] = useState(() => () => { void signOut('You were signed out after a period of inactivity.') })
  useIdleLogout(!!user, user?.idleMinutes ?? 15, onIdle)

  const value: AuthState = {
    user,
    loading,
    challenge,
    notice,
    async signInWithGoogle(idToken) {
      handle(await api<SignInResult>('/auth/google', { method: 'POST', body: JSON.stringify({ idToken, app: 'admin' }) }))
    },
    async devLogin(account) {
      handle(await api<SignInResult>('/auth/dev-login', { method: 'POST', body: JSON.stringify({ app: 'admin', role: account }) }))
    },
    async verifyOtp(code) {
      if (!challenge) return
      try {
        accept(await api<Session>('/auth/otp', { method: 'POST', body: JSON.stringify({ challengeId: challenge.challengeId, code }) }))
      } catch (e) {
        if (e instanceof ApiError && e.code === 'otp_expired') setChallenge(null)
        throw e
      }
    },
    cancelOtp: () => setChallenge(null),
    signOut,
    can(section, level = 'view') {
      const have = user?.permissions?.[section] ?? 'off'
      return level === 'edit' ? have === 'edit' : have !== 'off'
    },
  }

  return <AuthContext value={value}>{children}</AuthContext>
}

export function useAuth(): AuthState {
  const ctx = use(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
