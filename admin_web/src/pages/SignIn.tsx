import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { NO_ACCESS, useAuth } from '../auth/AuthContext'
import { api, ApiError } from '../lib/api'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

interface AuthOptions { devLogin: boolean; devAccounts?: { key: string; label: string }[] }

export default function SignIn() {
  const { user, challenge, notice, signInWithGoogle, devLogin, verifyOtp, cancelOtp } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const options = useQuery({ queryKey: ['auth-options'], queryFn: () => api<AuthOptions>('/auth/options') })

  if (user) return <Navigate to="/" replace />

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? NO_ACCESS : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const accounts = options.data?.devAccounts ?? [{ key: 'admin', label: 'admin' }, { key: 'manager', label: 'manager' }]

  return (
    <div className="grid min-h-screen place-items-center bg-[var(--bg)] p-4">
      <div className="w-full max-w-sm space-y-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold">Brunchy Admin</h1>
          <p className="text-sm text-[var(--muted)]">Canteen operations dashboard</p>
        </div>
        {notice && <p role="status" className="rounded-md bg-[var(--warn-soft)] px-3 py-2 text-sm">{notice}</p>}

        {challenge ? (
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); const code = String(new FormData(e.currentTarget).get('code')); void run(() => verifyOtp(code)) }}
          >
            <div className="flex items-center gap-2 font-medium"><ShieldCheck size={18} className="text-[var(--good)]" aria-hidden /> Two-step verification</div>
            <p className="text-sm text-[var(--muted)]">Enter the 6-digit code sent to {challenge.sentTo}.</p>
            <label className="field">
              <span>Verification code</span>
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus />
            </label>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={cancelOtp}>Back</button>
              <button className="btn btn-primary flex-1" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
            </div>
          </form>
        ) : (
          <>
            {CLIENT_ID ? (
              <GoogleOAuthProvider clientId={CLIENT_ID}>
                <GoogleLogin
                  onSuccess={(r) => r.credential && run(() => signInWithGoogle(r.credential!))}
                  onError={() => setError('Google sign-in failed.')}
                />
              </GoogleOAuthProvider>
            ) : (
              <p className="text-sm text-[var(--muted)]">Google sign-in not configured (set VITE_GOOGLE_CLIENT_ID).</p>
            )}

            {options.data?.devLogin && (
              <div className="space-y-2 border-t border-[var(--border)] pt-4">
                <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Development</p>
                {accounts.map((a) => (
                  <button key={a.key} onClick={() => run(() => devLogin(a.key))} className="btn w-full" disabled={busy}>
                    Dev sign-in as {a.key === 'admin' || a.key === 'manager' ? a.key : a.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {options.error && <p role="alert" className="text-sm text-[var(--danger)]">{options.error.message}</p>}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      </div>
    </div>
  )
}
