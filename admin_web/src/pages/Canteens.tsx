import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { History, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec, type Field } from '../components/Dialog'
import { CanteenSelect, useCanteens, useStalls } from '../components/Filters'
import { Badge, PageHeader, ReadOnlyNote } from '../components/ui'
import { api, del, patch, post, qs } from '../lib/api'
import { formatINR, formatISTTime, IST_OFFSET_MS } from '../lib/format'
import { uploadImage } from '../lib/image'
import type { Canteen, College, Paged, Settings, Stall } from '../lib/types'

const cc = createColumnHelper<Canteen>()
const sc = createColumnHelper<Stall>()

/** datetime-local value (IST wall clock) → ISO UTC. */
const istLocalToIso = (v: string) => new Date(Date.parse(`${v}:00Z`) - IST_OFFSET_MS).toISOString()
const istLocalNow = (plusMin: number) => new Date(Date.now() + IST_OFFSET_MS + plusMin * 60_000).toISOString().slice(0, 16)

function Thumb({ src }: { src: string | null }) {
  return src ? <img src={src} alt="" className="h-9 w-12 rounded object-cover" /> : <div className="h-9 w-12 rounded bg-[var(--hover)]" />
}

export default function Canteens() {
  const { user, can } = useAuth()
  // Creating, deleting and editing canteen details is for admins with content edit access.
  const isAdmin = user?.role === 'admin' && can('content', 'edit')
  const canOperate = can('content', 'edit')
  const qc = useQueryClient()
  const canteens = useCanteens()
  const colleges = useQuery({ queryKey: ['colleges'], queryFn: () => api<Paged<College>>('/admin/colleges') })
  // Global minimum order pre-fills new canteens; accounts without settings access just get an empty field.
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/admin/settings'), retry: false })
  const [canteenFilter, setCanteenFilter] = useState('')
  const stalls = useStalls(canteenFilter)
  const [action, setAction] = useState<ActionSpec | null>(null)
  const done = () => qc.invalidateQueries()
  const collegeName = (id: number) => colleges.data?.items.find((c) => c.id === id)?.name ?? ''

  const canteenFields = (x?: Canteen): Field[] => [
    { name: 'name', label: 'Name', required: true, defaultValue: x?.name },
    { name: 'collegeId', label: 'College', type: 'select', required: true, defaultValue: x?.collegeId ?? colleges.data?.items[0]?.id, options: colleges.data?.items.map((c) => ({ value: String(c.id), label: c.name })) ?? [] },
    { name: 'location', label: 'Location', defaultValue: x?.location },
    { name: 'photo', label: x?.photoUrl ? 'Replace photo (resized automatically)' : 'Photo (resized automatically)', type: 'file' },
    { name: 'openingTime', label: 'Opening time', type: 'time', required: true, defaultValue: x?.openingTime ?? '08:00' },
    { name: 'closingTime', label: 'Closing time', type: 'time', required: true, defaultValue: x?.closingTime ?? '18:00' },
    { name: 'lastOrderMinutes', label: 'Last order (minutes before closing)', type: 'number', min: 0, defaultValue: x?.lastOrderMinutes ?? 15 },
    { name: 'avgPrepMinutes', label: 'Average prep time (minutes)', type: 'number', min: 1, defaultValue: x?.avgPrepMinutes ?? 8 },
    { name: 'minOrder', label: 'Minimum order (₹)', type: 'number', min: 0, defaultValue: x?.minOrder ?? settings.data?.minOrderValue },
    { name: 'status', label: 'Status', type: 'select', required: true, defaultValue: x?.status ?? 'open', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] },
    { name: 'requiresApproval', label: 'Vendor menu changes need manager approval', type: 'checkbox', defaultValue: x?.requiresApproval ?? true },
    { name: 'hidden', label: 'Hidden from the student app', type: 'checkbox', defaultValue: x?.hidden ?? false },
  ]
  const canteenBody = async (v: Record<string, FormDataEntryValue | boolean>) => {
    const photoUrl = await uploadImage(v.photo)
    const rest = { ...v }
    delete rest.photo
    return {
      ...rest, lastOrderMinutes: Number(v.lastOrderMinutes), avgPrepMinutes: Number(v.avgPrepMinutes), minOrder: Number(v.minOrder),
      collegeId: Number(v.collegeId), ...(photoUrl ? { photoUrl } : {}),
    }
  }

  const stallFields = (x?: Stall): Field[] => [
    ...(x ? [] : [{ name: 'canteenId', label: 'Canteen', type: 'select' as const, required: true, options: canteens.data?.items.map((c) => ({ value: String(c.id), label: c.name })) ?? [] }]),
    { name: 'name', label: 'Name', required: true, defaultValue: x?.name },
    { name: 'billPrefix', label: 'Bill prefix (unique in the canteen)', required: true, defaultValue: x?.billPrefix, placeholder: 'e.g. SI' },
    { name: 'gstRate', label: 'GST rate (%)', type: 'select', required: true, defaultValue: x?.gstRate ?? 5, options: [0, 5, 12, 18].map((r) => ({ value: String(r), label: `${r}%` })) },
    { name: 'category', label: 'Category', defaultValue: x?.category },
    { name: 'avgPrepMinutes', label: 'Average prep minutes', type: 'number', min: 1, defaultValue: x?.avgPrepMinutes ?? 5 },
    { name: 'photo', label: x?.photoUrl ? 'Replace photo' : 'Photo', type: 'file' },
    { name: 'colour', label: 'Colour', type: 'color', defaultValue: x?.colour ?? '#c2410c' },
    { name: 'icon', label: 'Icon name (lucide)', defaultValue: x?.icon ?? 'store' },
  ]
  const stallBody = async (v: Record<string, FormDataEntryValue | boolean>) => {
    const photoUrl = await uploadImage(v.photo)
    const rest = { ...v }
    delete rest.photo
    return {
      ...rest, billPrefix: String(v.billPrefix).toUpperCase(), gstRate: Number(v.gstRate), avgPrepMinutes: Number(v.avgPrepMinutes),
      ...(v.canteenId ? { canteenId: Number(v.canteenId) } : {}), ...(photoUrl ? { photoUrl } : {}),
    }
  }

  const status = (s: Stall, act: 'pause' | 'close' | 'reopen' | 'emergency'): ActionSpec => {
    const reason: Field = { name: 'reason', label: 'Reason (saved in the audit log)', type: 'textarea', required: true }
    const send = (body: object) => patch(`/admin/stalls/${s.id}/status`, { action: act, ...body }).then(done)
    switch (act) {
      case 'pause': return { title: `Pause ${s.name}`, description: 'Students cannot order from this stall until the time below (IST).', confirmLabel: 'Pause', fields: [{ name: 'until', label: 'Paused until (IST)', type: 'datetime-local', required: true, defaultValue: istLocalNow(15) }, reason], onSubmit: (v) => send({ until: istLocalToIso(String(v.until)), reason: v.reason }) }
      case 'close': return { title: `Close ${s.name} for today`, confirmLabel: 'Close', fields: [reason], onSubmit: (v) => send(v) }
      case 'reopen': return { title: `Reopen ${s.name}`, confirmLabel: 'Reopen', fields: [{ ...reason, required: false, defaultValue: 'Reopened' }], onSubmit: (v) => send({ reason: v.reason || 'Reopened' }) }
      case 'emergency': return {
        title: `Emergency stop: ${s.name}`, danger: true, confirmLabel: 'Stop and refund',
        description: 'Closes the stall now. Every bill not yet accepted is cancelled with reason "Stall emergency" and a refund is requested.',
        fields: [reason], confirmText: s.name, onSubmit: (v) => send({ reason: v.reason, confirmName: s.name }),
      }
    }
  }
  const toggleCanteen = (x: Canteen): ActionSpec => ({
    title: `${x.status === 'open' ? 'Close' : 'Open'} ${x.name}`,
    description: x.status === 'open' ? 'Students cannot order from any stall here until it is opened again.' : 'Students can order again during opening hours.',
    confirmLabel: x.status === 'open' ? 'Close canteen' : 'Open canteen', danger: x.status === 'open',
    onSubmit: () => patch(`/admin/canteens/${x.id}`, { status: x.status === 'open' ? 'closed' : 'open' }).then(done),
  })
  const removeCanteen = (x: Canteen): ActionSpec => ({
    title: `Delete ${x.name}`, danger: true, confirmLabel: 'Delete', confirmText: x.name,
    description: 'Only canteens with no stalls and no order history can be deleted. Otherwise hide it.',
    onSubmit: () => del(`/admin/canteens/${x.id}`).then(done),
  })
  const removeStall = (s: Stall): ActionSpec => ({
    title: `Remove ${s.name}`, danger: true, confirmLabel: 'Remove', confirmText: s.name,
    description: 'Only stalls with no order history can be removed (their products are removed too). Otherwise close it.',
    onSubmit: () => del(`/admin/stalls/${s.id}`).then(done),
  })

  const canteenColumns = [
    cc.accessor('photoUrl', { header: '', enableSorting: false, cell: (i) => <Thumb src={i.getValue()} /> }),
    cc.accessor('name', { header: 'Name', cell: (i) => <div className="font-medium">{i.getValue()}<div className="text-xs font-normal text-[var(--muted)]">{collegeName(i.row.original.collegeId)}</div></div> }),
    cc.accessor('location', { header: 'Location' }),
    cc.display({ id: 'hours', header: 'Hours', cell: ({ row: { original: x } }) => `${x.openingTime}–${x.closingTime}` }),
    cc.accessor('avgPrepMinutes', { header: 'Avg prep', cell: (i) => `${i.getValue()} min` }),
    cc.accessor('minOrder', { header: 'Min order', cell: (i) => formatINR(i.getValue()) }),
    cc.accessor('requiresApproval', { header: 'Approval needed', cell: (i) => (i.getValue() ? 'Yes' : 'No') }),
    cc.accessor('status', { header: 'Status', cell: (i) => <><Badge status={i.getValue()} />{i.row.original.hidden && <span className="ml-1"><Badge status="hidden" /></span>}</> }),
    cc.display({
      id: 'actions', header: '',
      cell: ({ row: { original: x } }) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canOperate && <button className="btn btn-sm" onClick={() => setAction(toggleCanteen(x))}>{x.status === 'open' ? 'Close' : 'Open'}</button>}
          {isAdmin && <button className="btn btn-sm" onClick={() => setAction({ title: `${x.hidden ? 'Show' : 'Hide'} ${x.name}`, confirmLabel: x.hidden ? 'Show in app' : 'Hide from app', description: x.hidden ? undefined : 'Hidden canteens keep their data and reports but disappear from the student app.', onSubmit: () => patch(`/admin/canteens/${x.id}`, { hidden: !x.hidden }).then(done) })}>{x.hidden ? 'Show' : 'Hide'}</button>}
          {isAdmin && <button className="btn btn-sm" onClick={() => setAction({ title: `Edit ${x.name}`, confirmLabel: 'Save', fields: canteenFields(x), onSubmit: async (v) => patch(`/admin/canteens/${x.id}`, await canteenBody(v)).then(done) })}>Edit</button>}
          {isAdmin && <button className="btn btn-sm btn-danger" onClick={() => setAction(removeCanteen(x))}>Delete</button>}
          <Link className="icon-btn" to={`/audit${qs({ table: 'canteens', recordId: x.id })}`} aria-label={`History of ${x.name}`}><History size={16} /></Link>
        </div>
      ),
    }),
  ]
  const canteenName = (id: number) => canteens.data?.items.find((c) => c.id === id)?.name ?? ''
  const stallColumns = [
    sc.accessor('photoUrl', { header: '', enableSorting: false, cell: (i) => (i.getValue() ? <Thumb src={i.getValue()} /> : <span className="inline-block h-3 w-3 rounded-full" style={{ background: i.row.original.colour }} />) }),
    sc.accessor('name', { header: 'Stall', cell: (i) => <span className="font-medium">{i.getValue()}</span> }),
    sc.accessor('canteenId', { header: 'Canteen', cell: (i) => canteenName(i.getValue()) }),
    sc.accessor('billPrefix', { header: 'Bill prefix' }),
    sc.accessor('gstRate', { header: 'GST', cell: (i) => `${i.getValue()}%` }),
    sc.accessor('category', { header: 'Category' }),
    sc.accessor('avgPrepMinutes', { header: 'Avg prep', cell: (i) => `${i.getValue()} min` }),
    sc.accessor('status', { header: 'Status', cell: (i) => <>{<Badge status={i.getValue()} />}{i.row.original.pausedUntil && i.getValue() === 'paused' && <span className="ml-1 text-xs text-[var(--muted)]">until {formatISTTime(i.row.original.pausedUntil)}</span>}</> }),
    sc.display({
      id: 'actions', header: '',
      cell: ({ row: { original: s } }) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canOperate && s.status === 'open' && <button className="btn btn-sm" onClick={() => setAction(status(s, 'pause'))}>Pause</button>}
          {canOperate && s.status !== 'closed' && <button className="btn btn-sm" onClick={() => setAction(status(s, 'close'))}>Close today</button>}
          {canOperate && s.status !== 'open' && <button className="btn btn-sm" onClick={() => setAction(status(s, 'reopen'))}>Reopen</button>}
          {canOperate && s.status !== 'closed' && <button className="btn btn-sm btn-danger" onClick={() => setAction(status(s, 'emergency'))}>Emergency stop</button>}
          {isAdmin && <button className="btn btn-sm" onClick={() => setAction({ title: `Edit ${s.name}`, confirmLabel: 'Save', fields: stallFields(s), onSubmit: async (v) => patch(`/admin/stalls/${s.id}`, await stallBody(v)).then(done) })}>Edit</button>}
          {isAdmin && <button className="btn btn-sm btn-danger" onClick={() => setAction(removeStall(s))}>Remove</button>}
          <Link className="icon-btn" to={`/audit${qs({ table: 'stalls', recordId: s.id })}`} aria-label={`History of ${s.name}`}><History size={16} /></Link>
        </div>
      ),
    }),
  ]

  return (
    <div className="space-y-8">
      <ReadOnlyNote show={!canOperate} what="canteens and stalls" />
      <section>
        <PageHeader title="Canteens" subtitle="Everything shown in the app for each outlet. Changes apply without an app release.">
          {isAdmin && <button className="btn" onClick={() => setAction({ title: 'Add a college', description: 'Canteens belong to a college, so Brunchy can run several campuses from one panel.', confirmLabel: 'Add college', fields: [{ name: 'name', label: 'College name', required: true }], onSubmit: (v) => post('/admin/colleges', v).then(done) })}>Add college</button>}
          {isAdmin && <button className="btn btn-primary" onClick={() => setAction({ title: 'New canteen', confirmLabel: 'Create', fields: canteenFields(), onSubmit: async (v) => post('/admin/canteens', await canteenBody(v)).then(done) })}><Plus size={16} /> New canteen</button>}
        </PageHeader>
        <DataTable columns={canteenColumns} data={canteens.data} loading={canteens.isLoading} error={canteens.error} />
      </section>
      <section>
        <PageHeader title="Stalls" subtitle="Same controls as the vendor app. Every change needs a reason and is audited.">
          <CanteenSelect value={canteenFilter} onChange={setCanteenFilter} />
          {isAdmin && <button className="btn btn-primary" onClick={() => setAction({ title: 'New stall', description: 'New stalls start closed. Reopen when ready.', confirmLabel: 'Create', fields: stallFields(), onSubmit: async (v) => post('/admin/stalls', await stallBody(v)).then(done) })}><Plus size={16} /> New stall</button>}
        </PageHeader>
        <DataTable columns={stallColumns} data={stalls.data} loading={stalls.isLoading} error={stalls.error} />
      </section>
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}
