import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { Star } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { Select } from '../components/Filters'
import { Badge, PageHeader, ReadOnlyNote, Tabs, useTab } from '../components/ui'
import { api, patch, qs } from '../lib/api'
import { formatIST } from '../lib/format'
import type { Paged, Review, TeamMember, Ticket } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { BillDrawer } from './Bills'

const TABS = ['inbox', 'reviews'] as const

export default function Support() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  return (
    <>
      <PageHeader title="Support & reviews" subtitle="Complaints linked to orders, and ratings with moderation." />
      <ReadOnlyNote show={!can('users', 'edit')} what="support" />
      <Tabs tabs={[{ id: 'inbox', label: 'Support inbox' }, { id: 'reviews', label: 'Ratings & reviews' }]} value={tab} onChange={setTab} />
      {tab === 'inbox' ? <Inbox /> : <Reviews />}
    </>
  )
}

const tc = createColumnHelper<Ticket>()

function Inbox() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('users', 'edit')
  const { values: f, set, page, sort } = useUrlState({ tab: 'inbox', status: 'open' })
  const params = { status: f.status, page, sort }
  const q = useQuery({ queryKey: ['tickets', params], queryFn: () => api<Paged<Ticket>>(`/admin/tickets${qs(params)}`), placeholderData: keepPreviousData })
  // Assignees: panel accounts (needs settings view); falls back to "me" only.
  const team = useQuery({ queryKey: ['team'], queryFn: () => api<Paged<TeamMember>>('/admin/team'), enabled: can('settings'), retry: false })
  const { user } = useAuth()
  const people = team.data?.items.filter((m) => m.active) ?? (user ? [{ id: user.id, name: user.name }] : [])
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [billId, setBillId] = useState<number | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['tickets'] })

  const assign = (t: Ticket): ActionSpec => ({
    title: `Assign "${t.subject}"`, confirmLabel: 'Assign',
    fields: [{ name: 'assigneeId', label: 'Assigned person', type: 'select', defaultValue: t.assigneeId, options: people.map((p) => ({ value: String(p.id), label: p.name })) }],
    onSubmit: (v) => patch(`/admin/tickets/${t.id}`, { assigneeId: v.assigneeId || null }).then(done),
  })
  const setStatus = (t: Ticket, status: 'open' | 'resolved'): ActionSpec => ({
    title: `${status === 'resolved' ? 'Resolve' : 'Reopen'} "${t.subject}"`, confirmLabel: status === 'resolved' ? 'Mark resolved' : 'Reopen',
    fields: [{ name: 'note', label: 'Note (what was done)', type: 'textarea', required: status === 'resolved' }],
    onSubmit: (v) => patch(`/admin/tickets/${t.id}`, { status, note: v.note }).then(done),
  })

  const columns = [
    tc.accessor('createdAt', { header: 'Opened', cell: (i) => <span className="whitespace-nowrap">{formatIST(i.getValue())}</span> }),
    tc.accessor('subject', { header: 'Issue', cell: (i) => <div><div className="font-medium">{i.getValue()}</div><div className="max-w-80 text-xs text-[var(--muted)]">{i.row.original.message}</div></div> }),
    tc.accessor('userName', { header: 'Student' }),
    tc.accessor('billNo', { header: 'Order', cell: (i) => (i.row.original.billId ? <button className="link" onClick={() => setBillId(i.row.original.billId)}>{i.getValue()}</button> : `#${i.row.original.orderId}`) }),
    tc.accessor('assigneeName', { header: 'Assigned to', cell: (i) => i.getValue() ?? <span className="text-[var(--warn)]">Unassigned</span> }),
    tc.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
    tc.display({
      id: 'actions', header: '',
      cell: ({ row: { original: t } }) => canEdit && (
        <div className="flex justify-end gap-1">
          <button className="btn btn-sm" onClick={() => setAction(assign(t))}>Assign</button>
          {t.status === 'open'
            ? <button className="btn btn-sm btn-primary" onClick={() => setAction(setStatus(t, 'resolved'))}>Resolve</button>
            : <button className="btn btn-sm" onClick={() => setAction(setStatus(t, 'open'))}>Reopen</button>}
        </div>
      ),
    }),
  ]
  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        empty="No tickets here."
        toolbar={<Select label="Status" value={f.status} onChange={(status) => set({ status })} options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }]} />}
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
      <BillDrawer id={billId} onClose={() => setBillId(null)} />
    </>
  )
}

const rc = createColumnHelper<Review>()

function Stars({ n }: { n: number }) {
  return <span className="inline-flex" aria-label={`${n} of 5 stars`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={14} className={i <= n ? 'fill-[var(--warn)] text-[var(--warn)]' : 'text-[var(--border)]'} aria-hidden />)}</span>
}

function Reviews() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const { values: f, set, page, sort } = useUrlState({ tab: 'reviews', maxRating: '', hidden: '' })
  const params = { ...f, tab: undefined, page, sort }
  const q = useQuery({ queryKey: ['reviews', params], queryFn: () => api<Paged<Review>>(`/admin/reviews${qs(params)}`), placeholderData: keepPreviousData })
  const [action, setAction] = useState<ActionSpec | null>(null)
  const toggle = (r: Review): ActionSpec => ({
    title: r.hidden ? 'Show this review again' : 'Hide this review', confirmLabel: r.hidden ? 'Show' : 'Hide', danger: !r.hidden,
    description: r.hidden ? undefined : 'Hidden reviews stay in the record but students and vendors no longer see them.',
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, defaultValue: r.hidden ? '' : 'Abusive language' }],
    onSubmit: (v) => patch(`/admin/reviews/${r.id}`, { hidden: !r.hidden, reason: v.reason }).then(() => qc.invalidateQueries({ queryKey: ['reviews'] })),
  })
  const columns = [
    rc.accessor('createdAt', { header: 'Time', cell: (i) => <span className="whitespace-nowrap">{formatIST(i.getValue())}</span> }),
    rc.accessor('rating', { header: 'Rating', cell: (i) => <Stars n={i.getValue()} /> }),
    rc.accessor('text', { header: 'Review', cell: (i) => <span className={i.row.original.hidden ? 'text-[var(--muted)] line-through' : ''}>{i.getValue()}</span> }),
    rc.accessor('stallName', { header: 'Stall' }),
    rc.accessor('userName', { header: 'Student' }),
    rc.accessor('hidden', { header: 'Visibility', cell: (i) => <Badge status={i.getValue() ? 'hidden' : 'published'} label={i.getValue() ? 'hidden' : 'visible'} /> }),
    rc.display({ id: 'actions', header: '', cell: ({ row: { original: r } }) => can('users', 'edit') && <button className="btn btn-sm" onClick={() => setAction(toggle(r))}>{r.hidden ? 'Show' : 'Hide'}</button> }),
  ]
  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        toolbar={
          <>
            <Select label="Rating" value={f.maxRating} onChange={(maxRating) => set({ maxRating })} allLabel="Any" options={[{ value: '2', label: '2 stars or less' }, { value: '3', label: '3 stars or less' }]} />
            <Select label="Visibility" value={f.hidden} onChange={(hidden) => set({ hidden })} allLabel="All" options={[{ value: 'true', label: 'Hidden only' }]} />
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </>
  )
}
