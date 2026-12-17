import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { DateRange, SearchBox, Select } from '../components/Filters'
import { PageHeader } from '../components/ui'
import { api, qs } from '../lib/api'
import { formatIST } from '../lib/format'
import type { AuditRow, Paged } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const ACTIONS = [
  'payment_success', 'payment_failed', 'payment_amount_mismatch', 'duplicate_payment', 'late_payment_refund', 'hold_expired',
  'bill_cancelled', 'bill_undo_ready', 'handover', 'handover_wrong_code', 'product_update', 'checkout', 'checkout_cancelled',
  'confirm_partial', 'stall_pause', 'stall_close', 'stall_resume', 'stall_emergency', 'export',
  'admin_bill_cancel', 'admin_bill_collect', 'admin_refund_approve', 'admin_refund_reject', 'admin_refund_complete',
  'admin_canteen_create', 'admin_canteen_update', 'admin_stall_create', 'admin_stall_update', 'admin_stall_pause', 'admin_stall_close',
  'admin_stall_resume', 'admin_stall_emergency', 'admin_product_create', 'admin_product_update', 'admin_product_approve',
  'admin_product_reject', 'admin_daily_menu', 'admin_user_update', 'admin_vendor_create', 'admin_vendor_update',
  'admin_manager_create', 'admin_revoke_sessions', 'admin_settings_update',
  'admin_team_create', 'admin_team_update', 'admin_vendor_reset_access', 'admin_bill_note', 'admin_bill_status', 'admin_bill_mark_refunded',
  'admin_refund_create', 'admin_settlement_prepare', 'admin_settlement_approve', 'admin_settlement_paid', 'admin_settlement_adjustment',
  'admin_canteen_delete', 'admin_stall_delete', 'admin_college_create', 'admin_product_delete', 'admin_product_bulk',
  'admin_category_create', 'admin_category_update', 'admin_category_reorder', 'admin_category_delete',
  'admin_ad_create', 'admin_ad_update', 'admin_ad_delete', 'admin_ad_fallback', 'admin_coupon_create', 'admin_coupon_update',
  'admin_push_send', 'admin_template_update', 'admin_announcement_create', 'admin_announcement_update', 'admin_announcement_delete',
  'admin_ticket_update', 'admin_review_hide', 'admin_review_unhide', 'admin_webhook_retry', 'admin_block_create', 'admin_block_delete',
  'admin_backup_run', 'admin_test_order',
]
const TABLES = [
  'orders', 'stall_orders', 'payments', 'refunds', 'products', 'categories', 'stalls', 'canteens', 'colleges', 'daily_menu', 'users', 'settings',
  'settlements', 'ads', 'coupons', 'notifications', 'notification_templates', 'announcements', 'tickets', 'reviews', 'webhooks', 'blocks', 'backups',
]

/** old → new as a list of changed keys. */
function Diff({ old, neu }: { old: unknown; neu: unknown }) {
  const o = (old && typeof old === 'object' ? old : {}) as Record<string, unknown>
  const n = (neu && typeof neu === 'object' ? neu : {}) as Record<string, unknown>
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])]
  if (!keys.length) return <span className="text-[var(--muted)]">—</span>
  const show = (v: unknown) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v))
  return (
    <ul className="space-y-0.5 font-mono text-xs">
      {keys.slice(0, 6).map((k) => (
        <li key={k}>
          <span className="text-[var(--muted)]">{k}:</span>{' '}
          {k in o && <span className="diff-old">{show(o[k])}</span>}
          {k in o && k in n && ' → '}
          {k in n && <span className="diff-new">{show(n[k])}</span>}
        </li>
      ))}
      {keys.length > 6 && <li className="text-[var(--muted)]">+{keys.length - 6} more</li>}
    </ul>
  )
}

const c = createColumnHelper<AuditRow>()

export default function Audit() {
  const { can } = useAuth()
  const { values: f, set, page, sort } = useUrlState({ from: '', to: '', actor: '', actorId: '', action: '', table: '', recordId: '' })
  const params = { ...f, page, sort }
  const [raw, setRaw] = useState<AuditRow | null>(null)
  const q = useQuery({ queryKey: ['audit', params], queryFn: () => api<Paged<AuditRow>>(`/admin/audit${qs(params)}`), placeholderData: keepPreviousData })

  const columns = [
    c.accessor('at', { header: 'Time', cell: (i) => <span className="whitespace-nowrap">{formatIST(i.getValue())}</span> }),
    c.accessor('actorName', { header: 'Actor', cell: (i) => <div>{i.getValue()}{i.row.original.actorRole && <div className="text-xs capitalize text-[var(--muted)]">{i.row.original.actorRole}</div>}</div> }),
    c.accessor('action', { header: 'Action', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    c.accessor('table', { header: 'Table', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    c.accessor('recordId', {
      header: 'Record',
      cell: (i) => (i.getValue() != null ? <button className="link" onClick={() => set({ table: i.row.original.table, recordId: String(i.getValue()) })}>{i.getValue()}</button> : '—'),
    }),
    c.display({ id: 'diff', header: 'Old → new', cell: ({ row: { original: a } }) => <button className="text-left" onClick={() => setRaw(a)} aria-label="Show full JSON"><Diff old={a.old} neu={a.new} /></button> }),
  ]

  return (
    <>
      <PageHeader title="Audit log" subtitle="Read-only record of every admin and vendor change: who, what, when. Click a record id to see its full history." />
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset={can('settings') ? 'audit_log' : undefined} exportParams={f}
        toolbar={
          <>
            <SearchBox label="Actor" value={f.actor} onChange={(actor) => set({ actor })} placeholder="Name" />
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <Select label="Action" value={f.action} onChange={(action) => set({ action })} options={ACTIONS.map((a) => ({ value: a, label: a }))} />
            <Select label="Table" value={f.table} onChange={(table) => set({ table })} options={TABLES.map((t) => ({ value: t, label: t }))} />
            <label className="field w-28"><span>Record id</span><input value={f.recordId} inputMode="numeric" onChange={(e) => set({ recordId: e.target.value.replace(/\D/g, '') })} /></label>
            {f.actorId && <span className="badge tone-info self-center normal-case">Actor #{f.actorId}</span>}
            {Object.values(f).some(Boolean) && <button className="btn" onClick={() => set({ from: '', to: '', actor: '', actorId: '', action: '', table: '', recordId: '' })}>Clear filters</button>}
          </>
        }
      />
      {raw && (
        <div className="card mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="card-title mb-0">Entry #{raw.id} · {raw.action}</h2>
            <button className="btn btn-sm" onClick={() => setRaw(null)}>Close</button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div><div className="text-xs text-[var(--muted)]">Old</div><pre className="json">{JSON.stringify(raw.old, null, 2)}</pre></div>
            <div><div className="text-xs text-[var(--muted)]">New</div><pre className="json">{JSON.stringify(raw.new, null, 2)}</pre></div>
          </div>
        </div>
      )}
    </>
  )
}
