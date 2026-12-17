import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { History, Plus, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec, type Field } from '../components/Dialog'
import { useCanteens } from '../components/Filters'
import { Badge, PageHeader, ReadOnlyNote } from '../components/ui'
import { api, patch, post, qs } from '../lib/api'
import { formatIST } from '../lib/format'
import { SECTION_LABELS, SECTIONS } from '../lib/labels'
import type { Paged, Permissions, TeamMember } from '../lib/types'

const c = createColumnHelper<TeamMember>()
const LEVEL_OPTIONS = [{ value: 'off', label: 'No access' }, { value: 'view', label: 'View only' }, { value: 'edit', label: 'View and edit' }]

/** Presets for common jobs; every section can still be changed one by one. */
const PRESETS: Record<string, Permissions> = {
  owner: { orders: 'edit', payments: 'edit', users: 'edit', vendors: 'edit', ads: 'edit', content: 'edit', settings: 'edit' },
  finance: { orders: 'view', payments: 'view', users: 'off', vendors: 'off', ads: 'off', content: 'off', settings: 'off' },
  operations: { orders: 'edit', payments: 'view', users: 'view', vendors: 'edit', ads: 'off', content: 'edit', settings: 'off' },
  marketing: { orders: 'off', payments: 'off', users: 'off', vendors: 'off', ads: 'edit', content: 'edit', settings: 'off' },
}

export default function Team() {
  const qc = useQueryClient()
  const { can, user: me } = useAuth()
  const canEdit = can('settings', 'edit')
  const canteens = useCanteens()
  const q = useQuery({ queryKey: ['team'], queryFn: () => api<Paged<TeamMember>>('/admin/team') })
  const [action, setAction] = useState<ActionSpec | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['team'] })

  const permFields = (p?: Permissions): Field[] => SECTIONS.map((s) => ({ name: `perm_${s}`, label: SECTION_LABELS[s], type: 'select', required: true, defaultValue: p?.[s] ?? 'off', options: LEVEL_OPTIONS }))
  const permBody = (v: Record<string, FormDataEntryValue | boolean>) => Object.fromEntries(SECTIONS.map((s) => [s, String(v[`perm_${s}`])]))
  const canteenOptions = canteens.data?.items.map((x) => ({ value: String(x.id), label: x.name })) ?? []

  const add = (): ActionSpec => ({
    title: 'Add a panel account', confirmLabel: 'Add account',
    description: 'They sign in with this Google account. Managers only ever see their own canteen. Pick a preset, then adjust sections if needed.',
    fields: [
      { name: 'email', label: 'Google email', type: 'email', required: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'role', label: 'Role', type: 'select', required: true, defaultValue: 'admin', options: [{ value: 'admin', label: 'Admin (all canteens)' }, { value: 'manager', label: 'Manager (one canteen)' }] },
      { name: 'canteenId', label: 'Canteen (managers only)', type: 'select', options: canteenOptions },
      { name: 'preset', label: 'Start from preset', type: 'select', required: true, defaultValue: 'finance', options: [{ value: 'owner', label: 'Owner (everything)' }, { value: 'finance', label: 'Finance (read-only money)' }, { value: 'operations', label: 'Operations' }, { value: 'marketing', label: 'Marketing (ads & content)' }, { value: 'custom', label: 'Custom (use the sections below)' }] },
      ...permFields(PRESETS.finance),
      { name: 'contactAccess', label: 'Can see students’ phone and email', type: 'checkbox', defaultValue: false },
      { name: 'twoFactor', label: 'Require OTP (2FA) at sign-in', type: 'checkbox', defaultValue: true },
    ],
    onSubmit: (v) => post('/admin/team', {
      email: v.email, name: v.name, role: v.role, canteenId: v.canteenId ? Number(v.canteenId) : null,
      permissions: v.preset === 'custom' ? permBody(v) : PRESETS[String(v.preset)], contactAccess: v.contactAccess, twoFactor: v.twoFactor,
    }).then(done),
  })
  const edit = (m: TeamMember): ActionSpec => ({
    title: `Access for ${m.name}`, confirmLabel: 'Save access',
    description: 'Money sections set to "View only" give read-only access to payments, settlements and reports. The server enforces every setting.',
    fields: [
      ...permFields(m.permissions),
      ...(m.role === 'manager' ? [{ name: 'canteenId', label: 'Canteen', type: 'select' as const, required: true, defaultValue: m.canteenId, options: canteenOptions }] : []),
      { name: 'contactAccess', label: 'Can see students’ phone and email', type: 'checkbox', defaultValue: m.contactAccess },
      { name: 'twoFactor', label: 'Require OTP (2FA) at sign-in', type: 'checkbox', defaultValue: m.twoFactor },
      { name: 'reason', label: 'Reason (saved in the audit log)', type: 'textarea', required: true },
    ],
    onSubmit: (v) => patch(`/admin/team/${m.id}`, {
      permissions: permBody(v), contactAccess: v.contactAccess, twoFactor: v.twoFactor, reason: v.reason,
      ...(v.canteenId ? { canteenId: Number(v.canteenId) } : {}),
    }).then(done),
  })
  const toggle = (m: TeamMember): ActionSpec => ({
    title: `${m.active ? 'Disable' : 'Enable'} ${m.name}`, danger: m.active, confirmLabel: m.active ? 'Disable' : 'Enable',
    description: m.active ? 'Signed out everywhere immediately. They cannot sign in until enabled.' : undefined,
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }],
    onSubmit: (v) => patch(`/admin/team/${m.id}`, { active: !m.active, reason: v.reason }).then(done),
  })

  const columns = [
    c.accessor('name', { header: 'Name', cell: (i) => <div className="font-medium">{i.getValue()}{i.row.original.id === me?.id && <span className="ml-1 text-xs text-[var(--muted)]">(you)</span>}<div className="text-xs font-normal text-[var(--muted)]">{i.row.original.email}</div></div> }),
    c.accessor('role', { header: 'Role', cell: (i) => <div className="capitalize">{i.getValue()}{i.row.original.canteenName && <div className="text-xs normal-case text-[var(--muted)]">{i.row.original.canteenName}</div>}</div> }),
    ...SECTIONS.map((s) => c.display({ id: s, header: s === 'payments' ? 'money' : s, cell: ({ row }) => <Badge status={row.original.permissions[s]} /> })),
    c.accessor('contactAccess', { header: 'Contacts', cell: (i) => (i.getValue() ? <Badge status="edit" label="visible" /> : <Badge status="off" label="masked" />) }),
    c.accessor('twoFactor', { header: '2FA', cell: (i) => (i.getValue() ? <Badge status="active" label="on" /> : <Badge status="failed" label="off" />) }),
    c.accessor('lastLoginAt', { header: 'Last login', cell: (i) => (i.getValue() ? formatIST(i.getValue()!) : 'never') }),
    c.accessor('active', { header: 'Status', cell: (i) => <Badge status={i.getValue() ? 'active' : 'suspended'} /> }),
    c.display({
      id: 'actions', header: '',
      cell: ({ row: { original: m } }) => (
        <div className="flex justify-end gap-1">
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(edit(m))}>Access</button>}
          {canEdit && m.id !== me?.id && <button className="btn btn-sm" onClick={() => setAction(toggle(m))}>{m.active ? 'Disable' : 'Enable'}</button>}
          <Link className="icon-btn" to={`/audit${qs({ actorId: m.id })}`} aria-label={`What ${m.name} changed`} title="What they changed"><History size={16} /></Link>
        </div>
      ),
    }),
  ]

  const items = q.data?.items ?? []
  const withContacts = items.filter((m) => m.active && m.contactAccess)
  const no2fa = items.filter((m) => m.active && !m.twoFactor)

  return (
    <div className="space-y-6">
      <PageHeader title="Team & access" subtitle="Panel accounts and what each one can view or edit. Every change here is audited.">
        {canEdit && <button className="btn btn-primary" onClick={() => setAction(add())}><Plus size={16} /> Add account</button>}
      </PageHeader>
      <ReadOnlyNote show={!canEdit} what="team access" />
      <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="card-title">Who can see student contact data</h2>
          <p className="mb-2 text-sm text-[var(--muted)]">Only these active accounts see phone numbers and emails unmasked, in the panel and in exports.</p>
          <ul className="space-y-1 text-sm">
            {withContacts.map((m) => <li key={m.id} className="flex justify-between"><span>{m.name}</span><span className="text-[var(--muted)]">{m.email}</span></li>)}
            {withContacts.length === 0 && <li className="text-[var(--muted)]">Nobody.</li>}
          </ul>
        </section>
        <section className="card">
          <h2 className="card-title">Security check</h2>
          {no2fa.length === 0 ? <p className="text-sm text-[var(--good)]">Every active account uses 2FA.</p> : (
            <ul className="space-y-1 text-sm">
              {no2fa.map((m) => <li key={m.id} className="flex items-center gap-2"><ShieldAlert size={16} className="text-[var(--warn)]" aria-hidden /> {m.name} signs in without 2FA.</li>)}
            </ul>
          )}
          <p className="mt-2 text-xs text-[var(--muted)]">Sessions end automatically after the idle time set in Fees & app settings.</p>
        </section>
      </div>
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}
