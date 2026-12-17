import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { ErrorText, PageHeader, ReadOnlyNote } from '../components/ui'
import { api, patch } from '../lib/api'
import { FESTIVALS, themeStatus, usualDates, type FestivalDef, type ThemeStatus } from '../lib/festivals'
import { IST_OFFSET_MS } from '../lib/format'
import type { FestivalTheme, Settings } from '../lib/types'

/** IST datetime-local ↔ ISO. */
const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 16) : '')
const fromLocal = (v: string) => (v ? new Date(Date.parse(`${v}:00Z`) - IST_OFFSET_MS).toISOString() : null)

const when = (iso: string | null, year = true) =>
  iso
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}),
        hour: 'numeric', minute: '2-digit', hour12: true,
      }).format(new Date(iso)).replace(/\b(am|pm)\b/, (m) => m.toUpperCase())
    : 'no date'

function daysLeft(iso: string | null): string {
  if (!iso) return ''
  const d = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000)
  return d <= 1 ? 'ends today' : `ends in ${d} days`
}

const STATUS_LABEL: Record<ThemeStatus, string> = { live: 'Live', scheduled: 'Scheduled', ended: 'Ended', off: 'Off' }

export default function Festivals() {
  const { can } = useAuth()
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/admin/settings') })
  const saved = q.data?.festivalTheme
  const savedDef = saved ? FESTIVALS.find((f) => f.matches(saved.name)) : undefined
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000 * 30)
    return () => window.clearInterval(timer)
  }, [])
  const status = saved ? themeStatus(saved, now) : 'off'

  return (
    <div className="festival-page">
      <PageHeader title="Festival themes" subtitle="Themes built into the student app. Pick the dates, save, and turn one on. No app update needed." />
      <ReadOnlyNote show={!can('settings', 'edit')} what="festival themes" />
      <ErrorText error={q.error} />
      {saved && (
        <>
          <NowCard saved={saved} status={status} known={!!savedDef} />
          <div className="max-w-3xl space-y-4">
            {FESTIVALS.map((f) => (
              <ThemeCard key={f.key} f={f} saved={saved} isSaved={savedDef?.key === f.key} blockedBy={savedDef?.key !== f.key && (status === 'live' || status === 'scheduled') ? saved.name : null} />
            ))}
            <p className="fest-empty">More festivals (Pongal, Diwali…) show up here once they're built into the app.</p>
          </div>
        </>
      )}
    </div>
  )
}

function NowCard({ saved, status, known }: { saved: FestivalTheme; status: ThemeStatus; known: boolean }) {
  const on = status === 'live'
  const { can } = useAuth()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<ActionSpec | null>(null)
  return (
    <section className={`fest-now ${on ? 'is-live' : ''}`} aria-label="Now in the app">
      <div className="fest-eyebrow">Now in the app</div>
      <div className="mt-0.5 flex items-center gap-2 text-lg font-semibold">
        <span className={`fest-dot ${on ? 'is-live' : ''}`} aria-hidden />
        {on ? saved.name : 'Normal look'}
      </div>
      <div className="text-sm text-[var(--muted)]">
        {on && `${when(saved.startAt, false)} to ${when(saved.endAt, false)}${saved.endAt ? ` · ${daysLeft(saved.endAt)}` : ''}`}
        {status === 'scheduled' && `${saved.name} starts ${when(saved.startAt)}`}
        {status === 'ended' && `${saved.name} ended ${when(saved.endAt)}`}
        {status === 'off' && 'No festival theme is on'}
        {on && !known && ' · the app has no decorations for this name, so students see the normal look'}
      </div>
      {!known && (on || status === 'scheduled') && can('settings', 'edit') && (
        <button className="btn" onClick={() => setDialog({
          title: `Turn off ${saved.name}?`, confirmLabel: 'Turn off', danger: true,
          onSubmit: async () => {
            await patch('/admin/settings', { festivalTheme: { ...saved, enabled: false } })
            await qc.invalidateQueries({ queryKey: ['settings'] })
          },
        })}>Turn off {saved.name}</button>
      )}
      <ActionDialog spec={dialog} onClose={() => setDialog(null)} />
    </section>
  )
}

function ThemeCard({ f, saved, isSaved, blockedBy }: { f: FestivalDef; saved: FestivalTheme; isSaved: boolean; blockedBy: string | null }) {
  const qc = useQueryClient()
  const { can } = useAuth()
  const editable = can('settings', 'edit') && !blockedBy
  const status: ThemeStatus = isSaved ? themeStatus(saved) : 'off'
  // Saved dates are reused only while they are still ahead or running; after they pass, suggest next year's.
  const initial = isSaved && saved.endAt && Date.parse(saved.endAt) > Date.now() && saved.startAt ? { startAt: saved.startAt, endAt: saved.endAt } : usualDates(f)
  const [start, setStart] = useState(toLocal(initial.startAt))
  const [end, setEnd] = useState(toLocal(initial.endAt))
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<ActionSpec | null>(null)

  const startAt = fromLocal(start)
  const endAt = fromLocal(end)
  const datesError = !startAt || !endAt ? 'Pick a start and an end.' : Date.parse(endAt) <= Date.parse(startAt) ? 'The end must be after the start.' : null
  const running = status === 'live' || status === 'scheduled'

  const save = async (enabled: boolean, okMsg: string) => {
    const body: FestivalTheme = { enabled, name: f.name, primaryColor: f.primaryColor, bannerUrl: isSaved ? saved.bannerUrl : null, startAt, endAt }
    await persist(body, okMsg)
  }
  const persist = async (body: FestivalTheme, okMsg: string) => {
    setSaving(true)
    try {
      await patch('/admin/settings', { festivalTheme: body })
      await qc.invalidateQueries({ queryKey: ['settings'] })
      setError(null)
      setMsg(okMsg)
    } finally { setSaving(false) }
  }
  const run = (fn: () => Promise<void>) => { setMsg(null); setError(null); fn().catch((e: Error) => setError(e.message)) }

  const onSaveDates = () => run(() => save(running, running ? 'Dates saved. The app picks them up on its next refresh.' : 'Dates saved. Press Activate to turn it on.'))
  const onActivate = () => {
    if (datesError) return setError(datesError)
    if (endAt && Date.parse(endAt) <= Date.now()) return setError('The end date has already passed. Pick dates ahead.')
    const later = startAt && Date.parse(startAt) > Date.now()
    setDialog({
      title: `Activate ${f.name}?`,
      description: later
        ? `Students see the ${f.name} look from ${when(startAt)} until ${when(endAt)}.`
        : `Students see the ${f.name} look from now until ${when(endAt)}, on their next app refresh.`,
      confirmLabel: 'Activate',
      onSubmit: () => save(true, later ? `Scheduled. ${f.name} starts ${when(startAt)}.` : `${f.name} is live.`),
    })
  }
  const onEnd = () =>
    setDialog({
      title: status === 'scheduled' ? `Cancel ${f.name}?` : `End ${f.name} now?`,
      description: 'The app goes back to its normal look on its next refresh. The dates stay saved, so you can turn it on again later.',
      confirmLabel: status === 'scheduled' ? 'Cancel theme' : 'End now',
      danger: true,
      onSubmit: () => persist({ ...saved, enabled: false }, `${f.name} is off.`),
    })

  return (
    <section className="card space-y-4" aria-label={f.name}>
      <div className="flex items-center gap-3">
        <div className="fest-thumb" aria-hidden>{f.emoji}</div>
        <div>
          <h2 className="font-semibold">{f.name}</h2>
          <p className="text-sm text-[var(--muted)]">{f.description}</p>
        </div>
        <span className={`fest-badge is-${status} ml-auto`}>{STATUS_LABEL[status]}</span>
      </div>
      <fieldset disabled={!editable || saving} className="grid gap-4 sm:grid-cols-2">
        <label className="field"><span>Starts (IST)</span><input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required /></label>
        <label className="field"><span>Ends (IST)</span><input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
      </fieldset>
      {blockedBy && <p className="text-sm text-[var(--muted)]">{blockedBy} is on. End it first to use this theme.</p>}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={saving} className="btn" onClick={() => (datesError ? setError(datesError) : onSaveDates())}>Save dates</button>
          {running
            ? <button disabled={saving} className="btn fest-btn-brown" onClick={onEnd}>{status === 'scheduled' ? 'Cancel' : 'End now'}</button>
            : <button disabled={saving} className="btn btn-primary" onClick={onActivate}>Activate</button>}
          <span className="ml-auto text-xs text-[var(--muted)]">Times in IST</span>
        </div>
      )}
      {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      <ActionDialog spec={dialog} onClose={() => setDialog(null)} />
    </section>
  )
}
