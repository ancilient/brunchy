import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { History, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, Drawer, type ActionSpec, type Field } from '../components/Dialog'
import { CanteenSelect, SearchBox, Select, useCanteens, useStalls } from '../components/Filters'
import { Badge, Empty, PageHeader, Tabs, useTab } from '../components/ui'
import { api, patch, post, qs } from '../lib/api'
import { formatINR, formatIST } from '../lib/format'
import { humanize } from '../lib/labels'
import type { LoginEntry, Paged, StaffRow, StudentRow, VendorPermissions } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const TABS = ['students', 'vendors'] as const
const when = (v: string | null | undefined) => (v ? formatIST(v) : '—')

const VENDOR_PERMS: { key: keyof VendorPermissions; label: string }[] = [
  { key: 'acceptOrders', label: 'Accept / reject orders' },
  { key: 'editMenu', label: 'Edit menu' },
  { key: 'changePrices', label: 'Change prices' },
  { key: 'uploadPhotos', label: 'Upload photos' },
  { key: 'viewEarnings', label: 'View earnings' },
]

export default function People() {
  const { can, user } = useAuth()
  const tabs = [
    ...(can('users') ? [{ id: 'students' as const, label: 'Users (students)' }] : []),
    ...(can('vendors') ? [{ id: 'vendors' as const, label: 'Vendor accounts' }] : []),
  ]
  const [picked, setTab] = useTab(TABS)
  const tab = tabs.some((t) => t.id === picked) ? picked : tabs[0]?.id
  return (
    <>
      <PageHeader
        title="Users & vendors"
        subtitle={<>Login is Google Sign-In or email OTP, so no passwords exist or are shown. {user?.contactAccess ? 'You can see contact data.' : 'Phone and email are masked for your account.'} Panel accounts are under Team & access.</>}
      />
      <Tabs tabs={tabs} value={tab!} onChange={setTab} />
      {tab === 'students' && <Students />}
      {tab === 'vendors' && <Vendors />}
    </>
  )
}

/** Login history: time, device, app version, failed attempts (PDF 4). */
function LoginHistory({ user, onClose }: { user: { id: number; name: string } | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['logins', user?.id], queryFn: () => api<Paged<LoginEntry>>(`/admin/users/${user!.id}/logins`), enabled: !!user })
  const failed = q.data?.items.filter((l) => !l.success).length ?? 0
  return (
    <Drawer open={!!user} onClose={onClose} title={`Login history · ${user?.name ?? ''}`}>
      {q.isLoading && <Empty>Loading…</Empty>}
      {q.data && (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--muted)]">{q.data.total} sign-ins, <span className={failed ? 'text-[var(--danger)]' : ''}>{failed} failed</span>. OTPs and tokens are never stored here.</p>
          <table className="table">
            <thead><tr><th>Time</th><th>Device</th><th>App version</th><th>Result</th></tr></thead>
            <tbody>
              {q.data.items.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{formatIST(l.at)}</td>
                  <td>{l.device}</td>
                  <td>{l.appVersion}</td>
                  <td>{l.success ? <Badge status="success" /> : <Badge status="failed" label={l.failureReason ?? 'failed'} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link className="btn" to={`/audit${qs({ table: 'users', recordId: user!.id })}`}><History size={16} /> Account changes</Link>
        </div>
      )}
    </Drawer>
  )
}

function useAccountActions() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries()
  const reason: Field = { name: 'reason', label: 'Reason (saved in the audit log)', type: 'textarea', required: true }
  return {
    setStatus: (u: { id: number; name: string; status: string }, status: 'active' | 'blocked' | 'suspended'): ActionSpec => ({
      title: `${status === 'active' ? 'Unblock' : status === 'blocked' ? 'Block' : 'Suspend'} ${u.name}`,
      description: status === 'active' ? 'They can sign in and order again.' : status === 'blocked' ? 'Signed out everywhere. They cannot sign in until unblocked.' : 'Signed out everywhere. Use for a temporary hold while you investigate.',
      confirmLabel: status === 'active' ? 'Unblock' : status === 'blocked' ? 'Block' : 'Suspend', danger: status !== 'active',
      fields: [reason],
      onSubmit: (v) => patch(`/admin/users/${u.id}`, { status, reason: v.reason }).then(done),
    }),
    revoke: (u: { id: number; name: string }): ActionSpec => ({
      title: `Sign ${u.name} out everywhere`, confirmLabel: 'Sign out everywhere', danger: true,
      fields: [reason],
      onSubmit: (v) => post(`/admin/users/${u.id}/revoke-sessions`, v).then(done),
    }),
    done,
  }
}

const st = createColumnHelper<StudentRow>()

function Students() {
  const { can } = useAuth()
  const canEdit = can('users', 'edit')
  const { values: f, set, page, sort } = useUrlState({ tab: 'students', q: '', status: '' })
  const params = { role: 'student', q: f.q, status: f.status, page, sort }
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [history, setHistory] = useState<StudentRow | null>(null)
  const acts = useAccountActions()
  const q = useQuery({ queryKey: ['users', params], queryFn: () => api<Paged<StudentRow>>(`/admin/users${qs(params)}`), placeholderData: keepPreviousData })
  const clearPause = (u: StudentRow): ActionSpec => ({
    title: `Clear ordering pause for ${u.name}`, confirmLabel: 'Clear pause',
    description: `Paused until ${formatIST(u.orderingPausedUntil!)} (usually after repeated no-shows).`,
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }],
    onSubmit: (v) => patch(`/admin/users/${u.id}`, { orderingPausedUntil: null, reason: v.reason }).then(acts.done),
  })
  const columns = [
    st.accessor('name', { header: 'Name', cell: (i) => <div className="font-medium">{i.getValue()}<div className="text-xs font-normal text-[var(--muted)]">{i.row.original.registerNo}</div></div> }),
    st.accessor('email', { header: 'College email' }),
    st.accessor('phone', { header: 'Phone', cell: (i) => i.getValue() ?? '—' }),
    st.accessor('signInMethod', { header: 'Sign-in', cell: (i) => humanize(i.getValue()) }),
    st.accessor('createdAt', { header: 'Joined', cell: (i) => formatIST(i.getValue()).split(',')[0] }),
    st.accessor('lastLoginAt', { header: 'Last login', cell: (i) => when(i.getValue()) }),
    st.accessor('orders', { header: 'Orders' }),
    st.accessor('totalSpent', { header: 'Total spend', cell: (i) => formatINR(i.getValue()) }),
    st.accessor('failedLogins', { header: 'Failed logins', cell: (i) => <span className={i.getValue() ? 'text-[var(--danger)]' : ''}>{i.getValue()}</span> }),
    st.accessor('status', { header: 'Status', cell: (i) => <div><Badge status={i.getValue()} />{i.row.original.statusReason && <div className="max-w-40 truncate text-xs text-[var(--muted)]" title={i.row.original.statusReason}>{i.row.original.statusReason}</div>}{i.row.original.orderingPausedUntil && Date.parse(i.row.original.orderingPausedUntil) > Date.now() && <div className="text-xs text-[var(--warn)]">ordering paused</div>}</div> }),
    st.display({
      id: 'actions', header: '',
      cell: ({ row: { original: u } }) => (
        <div className="flex justify-end gap-1">
          {canEdit && u.orderingPausedUntil && Date.parse(u.orderingPausedUntil) > Date.now() && <button className="btn btn-sm" onClick={() => setAction(clearPause(u))}>Clear pause</button>}
          {canEdit && (u.status === 'active'
            ? <><button className="btn btn-sm btn-danger" onClick={() => setAction(acts.setStatus(u, 'blocked'))}>Block</button><button className="btn btn-sm" onClick={() => setAction(acts.setStatus(u, 'suspended'))}>Suspend</button></>
            : <button className="btn btn-sm" onClick={() => setAction(acts.setStatus(u, 'active'))}>Unblock</button>)}
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(acts.revoke(u))}>Sign out</button>}
          <button className="btn btn-sm" onClick={() => setHistory(u)}>Logins</button>
        </div>
      ),
    }),
  ]
  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset="students" exportParams={{ q: f.q, status: f.status }}
        toolbar={
          <>
            <SearchBox value={f.q} onChange={(v) => set({ q: v })} placeholder="Name, email or register no" />
            <Select label="Status" value={f.status} onChange={(status) => set({ status })} options={['active', 'blocked', 'suspended'].map((s) => ({ value: s, label: s }))} />
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
      <LoginHistory user={history} onClose={() => setHistory(null)} />
    </>
  )
}

const sf = createColumnHelper<StaffRow>()

function Vendors() {
  const { can } = useAuth()
  const canEdit = can('vendors', 'edit')
  const { values: f, set, page, sort } = useUrlState({ tab: 'vendors', q: '', canteenId: '' })
  const params = { role: 'vendor', q: f.q, canteenId: f.canteenId, page, sort }
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [history, setHistory] = useState<StaffRow | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const acts = useAccountActions()
  const canteens = useCanteens()
  const stalls = useStalls()
  const q = useQuery({ queryKey: ['users', params], queryFn: () => api<Paged<StaffRow>>(`/admin/users${qs(params)}`), placeholderData: keepPreviousData })
  const canteenName = (id: number) => canteens.data?.items.find((c) => c.id === id)?.name ?? ''
  const stallOptions = stalls.data?.items.map((s) => ({ value: String(s.id), label: `${s.name} (${canteenName(s.canteenId)})` })) ?? []
  const canteenOptions = canteens.data?.items.map((c) => ({ value: String(c.id), label: c.name })) ?? []
  const permFields = (p?: VendorPermissions): Field[] => VENDOR_PERMS.map((x) => ({ name: x.key, label: x.label, type: 'checkbox', defaultValue: p ? p[x.key] : x.key !== 'changePrices' }))
  const permBody = (v: Record<string, FormDataEntryValue | boolean>) => Object.fromEntries(VENDOR_PERMS.map((x) => [x.key, !!v[x.key]]))

  const add = (): ActionSpec => ({
    title: 'Create a vendor account', confirmLabel: 'Create',
    description: 'Links a Google email to a canteen or one stall. The vendor signs in with Google in the vendor app. No password is created.',
    fields: [
      { name: 'email', label: 'Google email', type: 'email', required: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'canteenId', label: 'Canteen', type: 'select', required: true, options: canteenOptions },
      { name: 'stallId', label: 'Stall (optional, leave empty for the whole canteen)', type: 'select', options: stallOptions },
      ...permFields(),
    ],
    onSubmit: (v) => post('/admin/vendors', { email: v.email, name: v.name, canteenId: Number(v.canteenId), stallId: v.stallId ? Number(v.stallId) : null, permissions: permBody(v) }).then(acts.done),
  })
  const perms = (u: StaffRow): ActionSpec => ({
    title: `What ${u.name} can do`, confirmLabel: 'Save',
    description: 'Each permission is enforced by the backend for the vendor app.',
    fields: [...permFields(u.permissions), { name: 'reason', label: 'Reason', type: 'textarea', required: true }],
    onSubmit: (v) => patch(`/admin/users/${u.id}`, { permissions: permBody(v), reason: v.reason }).then(acts.done),
  })
  const move = (u: StaffRow): ActionSpec => ({
    title: `Link ${u.name} to another canteen or stall`, confirmLabel: 'Move',
    fields: [
      { name: 'canteenId', label: 'Canteen', type: 'select', required: true, defaultValue: u.canteenId, options: canteenOptions },
      { name: 'stallId', label: 'Stall (optional, leave empty for the whole canteen)', type: 'select', defaultValue: u.stallId, options: stallOptions },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true },
    ],
    onSubmit: (v) => {
      const stall = v.stallId ? stalls.data?.items.find((s) => s.id === Number(v.stallId)) : null
      if (stall && stall.canteenId !== Number(v.canteenId)) return Promise.reject(new Error('That stall is in a different canteen.'))
      return patch(`/admin/users/${u.id}`, { canteenId: Number(v.canteenId), stallId: stall ? stall.id : null, reason: v.reason }).then(acts.done)
    },
  })
  const reset = (u: StaffRow): ActionSpec => ({
    title: `Reset access for ${u.name}`, confirmLabel: 'Send new sign-in link',
    description: 'Signs the vendor out everywhere and emails a fresh sign-in link. Passwords are never shown or stored.',
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, defaultValue: 'Vendor lost access to their phone' }],
    onSubmit: async (v) => { const r = await post<{ sentTo: string }>(`/admin/users/${u.id}/reset-access`, v); setSent(`New sign-in link sent to ${r.sentTo}.`); await acts.done() },
  })

  const columns = [
    sf.accessor('name', { header: 'Name', cell: (i) => <span className="font-medium">{i.getValue()}</span> }),
    sf.accessor('email', { header: 'Username / email' }),
    sf.accessor('canteenName', { header: 'Linked to', cell: (i) => <div>{i.getValue()}<div className="text-xs text-[var(--muted)]">{i.row.original.stallName ?? 'Whole canteen'}</div></div> }),
    sf.accessor('lastLoginAt', { header: 'Last login', cell: (i) => when(i.getValue()) }),
    sf.accessor('lastActiveAt', { header: 'Last active', cell: (i) => when(i.getValue()) }),
    sf.accessor('permissions', {
      header: 'Can do', enableSorting: false,
      cell: (i) => <div className="flex max-w-56 flex-wrap gap-1">{VENDOR_PERMS.filter((x) => i.getValue()?.[x.key]).map((x) => <span key={x.key} className="badge tone-neutral normal-case">{x.label}</span>)}</div>,
    }),
    sf.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue() ?? (i.row.original.active ? 'active' : 'suspended')} /> }),
    sf.display({
      id: 'actions', header: '',
      cell: ({ row: { original: u } }) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(perms(u))}>Permissions</button>}
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(move(u))}>Move</button>}
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(reset(u))}>Reset access</button>}
          {canEdit && (u.active
            ? <button className="btn btn-sm btn-danger" onClick={() => setAction(acts.setStatus(u, 'suspended'))}>Disable</button>
            : <button className="btn btn-sm" onClick={() => setAction(acts.setStatus(u, 'active'))}>Enable</button>)}
          <button className="btn btn-sm" onClick={() => setHistory(u)}>Logins</button>
          <Link className="icon-btn" to={`/audit${qs({ actorId: u.id })}`} aria-label={`Activity log of ${u.name}`} title="Activity log"><History size={16} /></Link>
        </div>
      ),
    }),
  ]
  return (
    <>
      {sent && <p role="status" className="mb-3 text-sm text-[var(--good)]">{sent}</p>}
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset="vendors" exportParams={{ q: f.q, canteenId: f.canteenId }}
        toolbar={
          <>
            <SearchBox value={f.q} onChange={(v) => set({ q: v })} placeholder="Name or email" />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
            {canEdit && <button className="btn btn-primary" onClick={() => setAction(add())}><Plus size={16} /> Create vendor account</button>}
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
      <LoginHistory user={history} onClose={() => setHistory(null)} />
    </>
  )
}
