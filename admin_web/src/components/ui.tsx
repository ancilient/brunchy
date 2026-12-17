import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { humanize, toneOf } from '../lib/labels'

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle && <p className="text-sm text-[var(--muted)]">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-end gap-2">{children}</div>}
    </header>
  )
}

export function Badge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge tone-${toneOf(status)}`}>{label ?? humanize(status)}</span>
}

/** Tabs kept in the URL (?tab=); switching tab clears the other tab's filters. */
export function useTab<T extends string>(tabs: readonly T[]): [T, (t: T) => void] {
  const [sp, setSp] = useSearchParams()
  const tab = (tabs.includes(sp.get('tab') as T) ? sp.get('tab') : tabs[0]) as T
  return [tab, (t) => setSp(new URLSearchParams({ tab: t }), { replace: true })]
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 border-b border-[var(--border)]">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${value === t.id ? 'border-[var(--accent)] font-medium text-[var(--accent)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-[var(--muted)]">{children}</p>
}

export function ErrorText({ error }: { error: Error | null }) {
  return error ? <p role="alert" className="text-sm text-[var(--danger)]">{error.message}</p> : null
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="card">
      <div className="text-xs text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  )
}

/** Shown on pages where the account may look but not change (e.g. read-only money access). */
export function ReadOnlyNote({ show, what = 'this section' }: { show: boolean; what?: string }) {
  return show ? <p role="status" className="mb-4 rounded-md bg-[var(--hover)] px-3 py-2 text-sm text-[var(--muted)]">Read-only: your account can view {what} but not change it.</p> : null
}
