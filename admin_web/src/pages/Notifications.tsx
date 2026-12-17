import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Send } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { useCanteens } from '../components/Filters'
import { Badge, Empty, PageHeader, ReadOnlyNote, Tabs, useTab } from '../components/ui'
import { api, del, patch, post } from '../lib/api'
import { formatCount, formatIST, IST_OFFSET_MS } from '../lib/format'
import type { Announcement, College, NotificationTemplate, Paged, PushNotification } from '../lib/types'

const TABS = ['push', 'templates', 'announcements'] as const
const fromLocal = (v: FormDataEntryValue | boolean | undefined) => (v ? new Date(Date.parse(`${v}:00Z`) - IST_OFFSET_MS).toISOString() : null)

export default function Notifications() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  return (
    <>
      <PageHeader title="Notifications" subtitle="Push messages to students, order message templates and the in-app announcement banner." />
      <ReadOnlyNote show={!can('content', 'edit')} what="notifications" />
      <Tabs tabs={[{ id: 'push', label: 'Send push' }, { id: 'templates', label: 'Order templates' }, { id: 'announcements', label: 'Announcement banner' }]} value={tab} onChange={setTab} />
      {tab === 'push' && <Push />}
      {tab === 'templates' && <Templates />}
      {tab === 'announcements' && <Announcements />}
    </>
  )
}

function Push() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canteens = useCanteens()
  const colleges = useQuery({ queryKey: ['colleges'], queryFn: () => api<Paged<College>>('/admin/colleges') })
  const history = useQuery({ queryKey: ['notifications'], queryFn: () => api<Paged<PushNotification>>('/admin/notifications') })
  const [audience, setAudience] = useState<'all' | 'college' | 'canteen'>('all')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    const target = audience === 'all' ? 'all students' : audience === 'college' ? colleges.data?.items.find((c) => String(c.id) === fd.get('targetId'))?.name : canteens.data?.items.find((c) => String(c.id) === fd.get('targetId'))?.name
    if (!window.confirm(`Send "${fd.get('title')}" to ${target}? This cannot be undone.`)) return
    setBusy(true); setMsg(null); setError(null)
    try {
      const n = await post<PushNotification>('/admin/notifications', { title: fd.get('title'), body: fd.get('body'), audience, targetId: fd.get('targetId') || null })
      setMsg(`Sent to ${formatCount(n.recipients)} students.`)
      form.reset()
      await qc.invalidateQueries({ queryKey: ['notifications'] })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
      <form onSubmit={send} className="card space-y-3 self-start">
        <h2 className="font-semibold">New push notification</h2>
        <fieldset disabled={!can('content', 'edit')} className="space-y-3">
          <label className="field">
            <span>Send to</span>
            <select value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)}>
              <option value="all">All users</option><option value="college">One college</option><option value="canteen">Customers of one canteen</option>
            </select>
          </label>
          {audience === 'college' && (
            <label className="field"><span>College *</span><select name="targetId" required>{colleges.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          )}
          {audience === 'canteen' && (
            <label className="field"><span>Canteen *</span><select name="targetId" required>{canteens.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          )}
          <label className="field"><span>Title * (max 60)</span><input name="title" required maxLength={60} /></label>
          <label className="field"><span>Message * (max 180)</span><textarea name="body" required maxLength={180} rows={3} /></label>
          <button className="btn btn-primary w-full" disabled={busy}><Send size={16} /> {busy ? 'Sending…' : 'Send now'}</button>
        </fieldset>
        {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      </form>
      <section className="card overflow-x-auto p-0">
        <h2 className="card-title px-4 pt-4">Sent</h2>
        <table className="table">
          <thead><tr><th>Time</th><th>Message</th><th>Audience</th><th className="text-right">Recipients</th><th>By</th></tr></thead>
          <tbody>
            {history.data?.items.map((n) => (
              <tr key={n.id}>
                <td className="whitespace-nowrap">{formatIST(n.sentAt)}</td>
                <td><div className="font-medium">{n.title}</div><div className="text-xs text-[var(--muted)]">{n.body}</div></td>
                <td>{n.audience === 'all' ? 'All users' : n.targetName}</td>
                <td className="text-right tabular-nums">{formatCount(n.recipients)}</td>
                <td>{n.sentByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {history.data?.items.length === 0 && <Empty>Nothing sent yet.</Empty>}
      </section>
    </div>
  )
}

const TEMPLATE_LABELS: Record<string, string> = { order_ready: 'Ready for pickup', order_delayed: 'Order delayed', order_cancelled: 'Order cancelled' }

function Templates() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const q = useQuery({ queryKey: ['templates'], queryFn: () => api<Paged<NotificationTemplate>>('/admin/notification-templates') })
  const [action, setAction] = useState<ActionSpec | null>(null)
  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--muted)]">Sent automatically on order events. Placeholders: {'{billNo} {stall} {pickupCode} {minutes} {amount}'}.</p>
      <div className="grid gap-4 lg:grid-cols-3">
        {q.data?.items.map((t) => (
          <div key={t.id} className="card space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">{TEMPLATE_LABELS[t.key] ?? t.key}</div>
            <div className="font-medium">{t.title}</div>
            <p className="text-sm">{t.body}</p>
            {can('content', 'edit') && (
              <button className="btn btn-sm" onClick={() => setAction({
                title: `Edit "${TEMPLATE_LABELS[t.key] ?? t.key}"`, confirmLabel: 'Save',
                fields: [{ name: 'title', label: 'Title', required: true, defaultValue: t.title }, { name: 'body', label: 'Message', type: 'textarea', required: true, defaultValue: t.body }],
                onSubmit: (v) => patch(`/admin/notification-templates/${t.id}`, v).then(() => qc.invalidateQueries({ queryKey: ['templates'] })),
              })}>Edit</button>
            )}
          </div>
        ))}
      </div>
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}

function Announcements() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('content', 'edit')
  const q = useQuery({ queryKey: ['announcements'], queryFn: () => api<Paged<Announcement>>('/admin/announcements') })
  const [action, setAction] = useState<ActionSpec | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['announcements'] })
  const create = (): ActionSpec => ({
    title: 'New announcement banner', confirmLabel: 'Publish',
    description: 'Shows as a strip at the top of the student app home screen.',
    fields: [
      { name: 'text', label: 'Text (max 120)', required: true },
      { name: 'startAt', label: 'Show from (IST, empty = now)', type: 'datetime-local' },
      { name: 'endAt', label: 'Show until (IST, empty = until turned off)', type: 'datetime-local' },
    ],
    onSubmit: (v) => post('/admin/announcements', { text: v.text, startAt: fromLocal(v.startAt), endAt: fromLocal(v.endAt) }).then(done),
  })
  return (
    <div className="max-w-3xl space-y-3">
      {canEdit && <button className="btn btn-primary" onClick={() => setAction(create())}><Plus size={16} /> New announcement</button>}
      <ul className="space-y-2">
        {q.data?.items.map((a) => (
          <li key={a.id} className="card flex flex-wrap items-center gap-3">
            <div className="min-w-60 flex-1">
              <div className="font-medium">{a.text}</div>
              <div className="text-xs text-[var(--muted)]">{a.startAt ? formatIST(a.startAt) : 'now'} → {a.endAt ? formatIST(a.endAt) : 'until turned off'}</div>
            </div>
            <Badge status={a.active ? 'active' : 'inactive'} label={a.active ? 'showing' : 'off'} />
            {canEdit && <button className="btn btn-sm" onClick={() => patch(`/admin/announcements/${a.id}`, { active: !a.active }).then(done)}>{a.active ? 'Turn off' : 'Turn on'}</button>}
            {canEdit && <button className="btn btn-sm btn-danger" onClick={() => window.confirm('Delete this announcement?') && del(`/admin/announcements/${a.id}`).then(done)}>Delete</button>}
          </li>
        ))}
      </ul>
      {q.data?.items.length === 0 && <Empty>No announcements.</Empty>}
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}
