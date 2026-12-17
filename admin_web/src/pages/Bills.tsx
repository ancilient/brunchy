import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { History } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, Drawer, type ActionSpec } from '../components/Dialog'
import { CanteenSelect, DateRange, SearchBox, Select, StallSelect } from '../components/Filters'
import { Badge, PageHeader, ReadOnlyNote } from '../components/ui'
import { api, post, qs } from '../lib/api'
import { formatDuration, formatINR, formatIST, formatISTTime, istDate } from '../lib/format'
import { BILL_STATUSES, humanize, OFFER_LABELS, REASON_LABELS, REASON_OPTIONS } from '../lib/labels'
import type { BillDetail, BillRow, Paged } from '../lib/types'
import { useLive } from '../lib/useLive'
import { useUrlState } from '../lib/useUrlState'

const c = createColumnHelper<BillRow>()
const time = (v: string | null) => (v ? formatISTTime(v) : '—')
const dur = (v: number | null) => (v == null ? '—' : formatDuration(v))

const columns = [
  c.accessor('billNo', { header: 'Bill no', cell: (i) => <span className="font-medium whitespace-nowrap">{i.getValue()}{i.row.original.test && <> <Badge status="test" /></>}</span> }),
  c.accessor('stallName', { header: 'Stall' }),
  c.accessor('canteenName', { header: 'Canteen' }),
  c.accessor('studentName', { header: 'Student', cell: (i) => <div>{i.getValue()}<div className="text-xs text-[var(--muted)]">{i.row.original.registerNo}</div></div> }),
  c.accessor('itemCount', { header: 'Items' }),
  c.accessor('total', { header: 'Total', cell: (i) => formatINR(i.getValue()) }),
  c.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
  c.accessor('paymentStatus', { header: 'Payment', cell: (i) => <Badge status={i.getValue()} /> }),
  c.accessor('paidAt', { header: 'Paid at', cell: (i) => time(i.getValue()) }),
  c.accessor('acceptedAt', { header: 'Accepted', cell: (i) => time(i.getValue()) }),
  c.accessor('readyAt', { header: 'Ready', cell: (i) => time(i.getValue()) }),
  c.accessor('collectedAt', { header: 'Picked up', cell: (i) => time(i.getValue()) }),
  c.accessor('prepSec', { header: 'Prep time', cell: (i) => dur(i.getValue()) }),
  c.accessor('waitSec', { header: 'Wait time', cell: (i) => dur(i.getValue()) }),
  c.accessor('cancelReason', { header: 'Cancel reason', cell: (i) => (i.getValue() ? REASON_LABELS[i.getValue()!] : '') }),
]

export default function Bills() {
  const { can } = useAuth()
  const today = istDate()
  const { values: f, set, page, sort } = useUrlState({ from: today, to: today, canteenId: '', stallId: '', status: '', paymentStatus: '', cancelReason: '', user: '', test: '', q: '' })
  const [openId, setOpenId] = useState<number | null>(null)
  const params = { ...f, page, sort, pageSize: 50 }
  const live = useLive([['bills'], ['bill']])
  const bills = useQuery({
    queryKey: ['bills', params],
    queryFn: () => api<Paged<BillRow>>(`/admin/bills${qs(params)}`),
    placeholderData: keepPreviousData,
    refetchInterval: live ? false : 30_000,
  })

  return (
    <>
      <PageHeader title="Orders & bills" subtitle={<>One row per stall bill. Times in IST. {live ? 'Live: updates by itself.' : 'Live updates paused, refreshing every 30 s.'}</>} />
      <ReadOnlyNote show={!can('orders', 'edit')} what="orders" />
      <DataTable
        columns={columns}
        data={bills.data}
        loading={bills.isLoading}
        error={bills.error}
        page={page}
        onPage={(p) => set({ page: String(p) })}
        sort={sort}
        onSort={(s) => set({ sort: s })}
        onRowClick={(b) => setOpenId(b.id)}
        getRowId={(b) => String(b.id)}
        exportDataset="bills"
        exportParams={f}
        toolbar={
          <>
            <SearchBox value={f.q} onChange={(q) => set({ q })} placeholder="Bill no, pickup code, order id, payment ID" />
            <SearchBox label="User" value={f.user} onChange={(user) => set({ user })} placeholder="Student name or register no" />
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId, stallId: '' })} />
            <StallSelect canteenId={f.canteenId} value={f.stallId} onChange={(stallId) => set({ stallId })} />
            <Select label="Status" value={f.status} onChange={(status) => set({ status })} options={BILL_STATUSES.map((s) => ({ value: s, label: humanize(s) }))} />
            <Select label="Payment status" value={f.paymentStatus} onChange={(paymentStatus) => set({ paymentStatus })} options={['paid', 'pending', 'failed', 'refunded'].map((s) => ({ value: s, label: humanize(s) }))} />
            <Select label="Cancel reason" value={f.cancelReason} onChange={(cancelReason) => set({ cancelReason })} options={REASON_OPTIONS} />
            <Select label="Test orders" value={f.test} onChange={(test) => set({ test })} allLabel="Include" options={[{ value: 'only', label: 'Only test orders' }]} />
          </>
        }
      />
      <BillDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  )
}

export function BillDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('orders', 'edit')
  // Refund actions move money, so they also need edit on payments (read-only money, PDF 1).
  const canRefund = canEdit && can('payments', 'edit')
  const [action, setAction] = useState<ActionSpec | null>(null)
  const detail = useQuery({ queryKey: ['bill', id], queryFn: () => api<BillDetail>(`/admin/bills/${id}`), enabled: id != null })
  const d = detail.data
  const done = () => qc.invalidateQueries()

  const cancel = (): ActionSpec => ({
    title: `Cancel and refund ${d!.bill.billNo}`,
    description: `Refund of ${formatINR(d!.bill.total)} is recorded as requested and needs approval under Payments & refunds.`,
    confirmLabel: 'Cancel bill',
    danger: true,
    fields: [
      { name: 'reasonCode', label: 'Reason code', type: 'select', required: true, options: REASON_OPTIONS.filter((o) => ['OUT_OF_STOCK', 'ITEM_UNAVAILABLE', 'KITCHEN_ISSUE', 'STALL_EMERGENCY', 'CANCELLED_BY_USER'].includes(o.value)) },
      { name: 'reason', label: 'Reason (saved in the audit log)', type: 'textarea', required: true },
    ],
    onSubmit: (v) => post(`/admin/bills/${id}/cancel`, v).then(done),
  })
  const collect = (): ActionSpec => ({
    title: `Mark ${d!.bill.billNo} picked up`,
    description: 'Use this when the vendor app was offline at handover. Ask the student for their pickup code.',
    confirmLabel: 'Mark picked up',
    fields: [
      { name: 'code', label: 'Pickup code from the student', required: true, placeholder: '3 digits' },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true, defaultValue: 'Vendor app offline at handover' },
    ],
    onSubmit: (v) => post(`/admin/bills/${id}/collect`, v).then(done),
  })
  const reassign = (): ActionSpec => ({
    title: `Change status of ${d!.bill.billNo}`,
    description: 'Fixes a bill stuck in the wrong state (for example when the vendor app was offline). Times for skipped steps are filled with now.',
    confirmLabel: 'Change status',
    fields: [
      { name: 'status', label: 'New status', type: 'select', required: true, defaultValue: d!.bill.status, options: ['new', 'accepted', 'preparing', 'ready', 'collected'].map((s) => ({ value: s, label: humanize(s) })) },
      { name: 'reason', label: 'Reason (saved in the audit log)', type: 'textarea', required: true },
    ],
    onSubmit: (v) => post(`/admin/bills/${id}/status`, v).then(done),
  })
  const markRefunded = (): ActionSpec => ({
    title: `Mark ${d!.bill.billNo} refunded`,
    description: `Use after the ${formatINR(d!.bill.total)} was returned outside the app (Razorpay dashboard, UPI or cash). Any open refund request is closed as completed.`,
    confirmLabel: 'Mark refunded', danger: true,
    fields: [
      { name: 'reference', label: 'Refund reference', required: true, placeholder: 'Razorpay refund ID or UPI reference' },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true },
    ],
    onSubmit: (v) => post(`/admin/bills/${id}/mark-refunded`, v).then(done),
  })
  const note = (): ActionSpec => ({
    title: `Add a note to ${d!.bill.billNo}`,
    description: 'Notes are internal: the student and vendor do not see them.',
    confirmLabel: 'Add note',
    fields: [{ name: 'text', label: 'Note', type: 'textarea', required: true }],
    onSubmit: (v) => post(`/admin/bills/${id}/notes`, v).then(done),
  })

  const closed = d && ['cancelled', 'rejected', 'refunded', 'expired', 'awaiting_payment'].includes(d.bill.status)
  const b = d?.breakdown

  return (
    <Drawer open={id != null} onClose={onClose} title={d ? <>Bill {d.bill.billNo} <Badge status={d.bill.status} />{d.bill.test && <> <Badge status="test" /></>}</> : 'Bill'}>
      {detail.isLoading && <p className="text-[var(--muted)]">Loading…</p>}
      {detail.error && <p role="alert" className="text-[var(--danger)]">{detail.error.message}</p>}
      {d && (
        <div className="space-y-6 text-sm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            <dt className="text-[var(--muted)]">Stall</dt><dd>{d.bill.stallName}, {d.bill.canteenName}</dd>
            <dt className="text-[var(--muted)]">Student</dt><dd>{d.bill.studentName} · {d.bill.registerNo}{d.bill.studentEmail && <div className="text-[var(--muted)]">{d.bill.studentEmail}</div>}</dd>
            <dt className="text-[var(--muted)]">Pickup code</dt><dd className="font-mono">{d.bill.pickupCode}</dd>
            <dt className="text-[var(--muted)]">Pickup time</dt><dd>{d.bill.pickupAt ? formatIST(d.bill.pickupAt) : '—'}</dd>
            <dt className="text-[var(--muted)]">Order</dt><dd>#{d.order.id} · <Badge status={d.order.status} /> · payment <Badge status={d.bill.paymentStatus} /></dd>
            <dt className="text-[var(--muted)]">Offer applied</dt><dd>{d.order.offer ? OFFER_LABELS[d.order.offer] ?? d.order.offer : 'None'}</dd>
            <dt className="text-[var(--muted)]">Payment ID</dt><dd className="font-mono text-xs">{d.payments.find((p) => p.status === 'success')?.gatewayRef ?? '—'}</dd>
            {d.bill.cancelReason && <><dt className="text-[var(--muted)]">Cancel reason</dt><dd>{REASON_LABELS[d.bill.cancelReason]}</dd></>}
          </dl>

          <div className="flex flex-wrap gap-2">
            {canRefund && ['new', 'accepted', 'preparing'].includes(d.bill.status) && <button className="btn btn-danger" onClick={() => setAction(cancel())}>Cancel and refund</button>}
            {canEdit && ['accepted', 'preparing', 'ready'].includes(d.bill.status) && <button className="btn" onClick={() => setAction(collect())}>Mark picked up</button>}
            {canEdit && !closed && <button className="btn" onClick={() => setAction(reassign())}>Change status</button>}
            {canRefund && d.order.paidAt && d.bill.status !== 'refunded' && <button className="btn" onClick={() => setAction(markRefunded())}>Mark refunded</button>}
            {canEdit && <button className="btn" onClick={() => setAction(note())}>Add note</button>}
            <Link className="btn" to={`/audit${qs({ table: 'stall_orders', recordId: d.bill.id })}`}><History size={16} /> Audit history</Link>
          </div>

          <section>
            <h3 className="card-title">Items</h3>
            <table className="table">
              <thead><tr><th>Item</th><th className="text-right">Price</th><th className="text-right">GST</th><th className="text-right">Qty (requested)</th><th>Status</th></tr></thead>
              <tbody>
                {d.items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td className="text-right tabular-nums">{formatINR(i.price)}</td>
                    <td className="text-right tabular-nums">{i.gstRate}%</td>
                    <td className="text-right tabular-nums">{i.quantity}{i.qtyRequested !== i.quantity && <span className="text-[var(--warn)]"> ({i.qtyRequested})</span>}</td>
                    <td><Badge status={i.status === 'ok' ? 'active' : 'failed'} label={i.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {b && can('payments') && (
            <section>
              <h3 className="card-title">Amount breakdown</h3>
              <dl className="grid grid-cols-2 gap-y-1 tabular-nums">
                <dt className="text-[var(--muted)]">Item total</dt><dd className="text-right">{formatINR(b.itemTotal)}</dd>
                <dt className="text-[var(--muted)]">GST</dt><dd className="text-right">{formatINR(b.gst)}</dd>
                <dt className="text-[var(--muted)]">Convenience fee{d.order.offer && ' (waived by offer)'}</dt><dd className="text-right">{formatINR(b.convenienceFee)}</dd>
                <dt className="text-[var(--muted)]">Canteen fee</dt><dd className="text-right">{formatINR(b.canteenFee)}</dd>
                <dt className="font-medium">Student paid</dt><dd className="text-right font-medium">{formatINR(b.orderTotal)}</dd>
                <dt className="text-[var(--muted)]">Vendor commission ({b.vendorCommissionPct}%)</dt><dd className="text-right">− {formatINR(b.vendorCommission)}</dd>
                <dt className="text-[var(--muted)]">GST on commission</dt><dd className="text-right">− {formatINR(b.vendorCommissionGst)}</dd>
                <dt className="text-[var(--muted)]">Razorpay fee</dt><dd className="text-right">{formatINR(b.razorpayFee)}</dd>
                <dt className="font-medium">Net to vendor</dt><dd className="text-right font-medium">{formatINR(b.netToVendor)}</dd>
                <dt className="font-medium">Brunchy earnings</dt><dd className="text-right font-medium">{formatINR(b.brunchyEarnings)}</dd>
              </dl>
            </section>
          )}

          <section>
            <h3 className="card-title">Payment attempts</h3>
            {d.payments.length === 0 ? <p className="text-[var(--muted)]">None</p> : (
              <ul className="space-y-1">
                {d.payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span><span className="font-mono">{p.gatewayRef}</span> · {p.method ?? 'upi'} · {p.upiApp}{p.failureReason && <span className="text-[var(--muted)]"> · {p.failureReason}</span>}</span>
                    <span className="whitespace-nowrap"><Badge status={p.status} /> {formatINR(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="card-title">Refunds</h3>
            {d.refunds.length === 0 ? <p className="text-[var(--muted)]">None</p> : (
              <ul className="space-y-1">
                {d.refunds.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span>{REASON_LABELS[r.reasonCode]}{r.gatewayRefundRef && <span className="font-mono text-[var(--muted)]"> · {r.gatewayRefundRef}</span>}</span>
                    <span className="whitespace-nowrap"><Badge status={r.status} /> {formatINR(r.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {d.notes.length > 0 && (
            <section>
              <h3 className="card-title">Notes</h3>
              <ul className="space-y-2">
                {d.notes.map((n, i) => (
                  <li key={i} className="rounded-md bg-[var(--hover)] p-2">
                    <div>{n.text}</div>
                    <div className="text-xs text-[var(--muted)]">{n.byName} · {formatIST(n.at)}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="card-title">Status timeline</h3>
            <ol className="space-y-2 border-l border-[var(--border)] pl-4">
              {d.timeline.map((t, i) => (
                <li key={i}>
                  <div className="font-medium">{t.label.startsWith('note:') ? t.label : humanize(t.label)}</div>
                  <div className="text-xs text-[var(--muted)]">{formatIST(t.at)}{t.actor && ` · ${t.actor}`}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </Drawer>
  )
}
