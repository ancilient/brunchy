import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper, type RowSelectionState } from '@tanstack/react-table'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { CanteenSelect, DateRange, SearchBox, Select } from '../components/Filters'
import { Badge, PageHeader, ReadOnlyNote, Stat, Tabs, useTab } from '../components/ui'
import { api, post, qs } from '../lib/api'
import { addDays, formatCount, formatINR, formatIST, formatPct, istDate } from '../lib/format'
import { humanize, REASON_LABELS, REASON_OPTIONS } from '../lib/labels'
import type { Paged, PaymentRow, ReconRow, RefundRow } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { BillDrawer } from './Bills'

const TABS = ['refunds', 'payments', 'reconciliation'] as const

export default function Payments() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  return (
    <>
      <PageHeader title="Payments & refunds" subtitle="Razorpay payments, refunds and settlement reconciliation. Times in IST." />
      <ReadOnlyNote show={!can('payments', 'edit')} what="money data" />
      <Tabs tabs={[{ id: 'refunds', label: 'Refunds' }, { id: 'payments', label: 'Payments' }, { id: 'reconciliation', label: 'Reconciliation' }]} value={tab} onChange={setTab} />
      {tab === 'payments' && <PaymentsTab />}
      {tab === 'refunds' && <RefundsTab />}
      {tab === 'reconciliation' && <ReconTab />}
    </>
  )
}

const defaults = () => ({ from: addDays(istDate(), -6), to: istDate(), canteenId: '', status: '', method: '', q: '' })

const pc = createColumnHelper<PaymentRow>()
const paymentColumns = [
  pc.accessor('createdAt', { header: 'Time', cell: (i) => formatIST(i.getValue()) }),
  pc.accessor('orderId', { header: 'Order', cell: (i) => `#${i.getValue()}` }),
  pc.accessor('studentName', { header: 'Student' }),
  pc.accessor('gatewayRef', { header: 'Razorpay payment ID', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
  pc.accessor('method', { header: 'Method', cell: (i) => <span className="uppercase">{i.getValue()}</span> }),
  pc.accessor('upiApp', { header: 'App' }),
  pc.accessor('amount', { header: 'Amount', cell: (i) => formatINR(i.getValue()) }),
  pc.accessor('razorpayFee', { header: 'Razorpay fee', cell: (i) => (i.getValue() ? formatINR(i.getValue()) : '') }),
  pc.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
  pc.accessor('failureReason', { header: 'Failure reason', cell: (i) => i.getValue() ?? '' }),
]

function PaymentsTab() {
  const { values: f, set, page, sort } = useUrlState({ ...defaults(), tab: 'payments' })
  const params = { ...f, tab: undefined, page, sort }
  const [billId, setBillId] = useState<number | null>(null)
  const q = useQuery({
    queryKey: ['payments', params],
    queryFn: () => api<Paged<PaymentRow> & { successRate: number | null }>(`/admin/payments${qs(params)}`),
    placeholderData: keepPreviousData,
  })
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Payment attempts" value={q.data ? formatCount(q.data.total) : '—'} />
        <Stat label="Success rate" value={q.data?.successRate != null ? formatPct(q.data.successRate) : '—'} />
      </div>
      <DataTable
        columns={paymentColumns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset="payments" exportParams={params}
        onRowClick={(p) => p.billId && setBillId(p.billId)}
        toolbar={
          <>
            <SearchBox value={f.q} onChange={(v) => set({ q: v })} placeholder="Razorpay payment ID or order id" />
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
            <Select label="Status" value={f.status} onChange={(status) => set({ status })} options={['success', 'failed', 'refunded', 'pending'].map((s) => ({ value: s, label: humanize(s) }))} />
            <Select label="Method" value={f.method} onChange={(method) => set({ method })} options={['upi', 'card', 'netbanking', 'wallet'].map((s) => ({ value: s, label: s.toUpperCase() }))} />
          </>
        }
      />
      <p className="text-xs text-[var(--muted)]">Click a payment to see the order's amount breakdown (item total, fees, commission, GST, Razorpay fee, net to vendor).</p>
      <BillDrawer id={billId} onClose={() => setBillId(null)} />
    </div>
  )
}

const rc = createColumnHelper<RefundRow>()

function RefundsTab() {
  const { user, can } = useAuth()
  const canEdit = can('payments', 'edit')
  const qc = useQueryClient()
  const { values: f, set, page, sort } = useUrlState({ ...defaults(), from: addDays(istDate(), -29), status: 'requested', tab: 'refunds' })
  const params = { ...f, tab: undefined, page, sort }
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [selected, setSelected] = useState<RowSelectionState>({})
  const [billId, setBillId] = useState<number | null>(null)
  const q = useQuery({ queryKey: ['refunds', params], queryFn: () => api<Paged<RefundRow>>(`/admin/refunds${qs(params)}`), placeholderData: keepPreviousData })
  const done = () => { setSelected({}); return qc.invalidateQueries() }

  const approve = (r: RefundRow): ActionSpec => ({
    title: `Approve refund of ${formatINR(r.amount)}`,
    description: `${REASON_LABELS[r.reasonCode]} · order #${r.orderId}${r.billNo ? ` · bill ${r.billNo}` : ''}`,
    confirmLabel: 'Approve',
    onSubmit: () => post(`/admin/refunds/${r.id}/approve`).then(done),
  })
  const reject = (r: RefundRow): ActionSpec => ({
    title: `Reject refund of ${formatINR(r.amount)}`, confirmLabel: 'Reject', danger: true,
    fields: [{ name: 'note', label: 'Note for the record', type: 'textarea', required: true }],
    onSubmit: (v) => post(`/admin/refunds/${r.id}/reject`, v).then(done),
  })
  const complete = (r: RefundRow): ActionSpec => ({
    title: `Mark refund of ${formatINR(r.amount)} completed`,
    description: 'Until Razorpay is live, refunds are paid manually. Enter the reference of the transfer.',
    confirmLabel: 'Mark completed',
    fields: [{ name: 'reference', label: 'Refund reference', required: true, placeholder: 'UPI / bank reference' }],
    onSubmit: (v) => post(`/admin/refunds/${r.id}/complete`, v).then(done),
  })
  const initiate = (): ActionSpec => ({
    title: 'Initiate a refund',
    description: 'Creates a refund request for a paid order. It still needs approval and completion below.',
    confirmLabel: 'Create refund request',
    fields: [
      { name: 'bill', label: 'Bill no or order id', required: true, placeholder: 'e.g. SI-0042 or 1234' },
      { name: 'amount', label: 'Amount (₹)', type: 'number', step: '0.01', min: 0, required: true },
      { name: 'reasonCode', label: 'Reason', type: 'select', required: true, options: REASON_OPTIONS },
      { name: 'note', label: 'Note', type: 'textarea' },
    ],
    onSubmit: (v) => post('/admin/refunds', { ...v, amount: Number(v.amount) }).then(done),
  })
  const selectedIds = Object.keys(selected).filter((k) => selected[k]).map(Number)
  const bulk = (): ActionSpec => ({
    title: `Approve ${selectedIds.length} refunds`,
    confirmLabel: 'Approve all',
    onSubmit: async () => {
      for (const id of selectedIds) await post(`/admin/refunds/${id}/approve`)
      await done()
    },
  })

  const columns = [
    ...(user?.role === 'admin' && canEdit ? [rc.display({
      id: 'select',
      header: ({ table }) => <input type="checkbox" aria-label="Select all" checked={table.getIsAllRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()} />,
      cell: ({ row }) => <input type="checkbox" aria-label="Select row" disabled={!row.getCanSelect()} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />,
    })] : []),
    rc.accessor('createdAt', { header: 'Created', cell: (i) => formatIST(i.getValue()) }),
    rc.accessor('amount', { header: 'Amount', cell: (i) => formatINR(i.getValue()) }),
    rc.accessor('reasonCode', { header: 'Reason', cell: (i) => REASON_LABELS[i.getValue()] }),
    rc.accessor('billNo', {
      header: 'Bill / order',
      cell: (i) => (i.row.original.billId
        ? <button className="link" onClick={() => setBillId(i.row.original.billId)}>{i.getValue()}</button>
        : `Order #${i.row.original.orderId}`),
    }),
    rc.accessor('stallName', { header: 'Stall', cell: (i) => i.getValue() ?? '—' }),
    rc.accessor('requestedByName', { header: 'Requested by' }),
    rc.accessor('approvedByName', { header: 'Approved by', cell: (i) => i.getValue() ?? '—' }),
    rc.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
    rc.accessor('gatewayRefundRef', { header: 'Refund ref', cell: (i) => <span className="font-mono text-xs">{i.getValue() ?? ''}</span> }),
    rc.accessor('completedAt', { header: 'Completed', cell: (i) => (i.getValue() ? formatIST(i.getValue()!) : '') }),
    rc.display({
      id: 'actions', header: '',
      cell: ({ row: { original: r } }) => canEdit && (
        <div className="flex justify-end gap-1">
          {r.status === 'requested' && <><button className="btn btn-sm" onClick={() => setAction(approve(r))}>Approve</button><button className="btn btn-sm" onClick={() => setAction(reject(r))}>Reject</button></>}
          {r.status === 'approved' && <button className="btn btn-sm" onClick={() => setAction(complete(r))}>Complete</button>}
        </div>
      ),
    }),
  ]

  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        getRowId={(r) => String(r.id)} rowSelection={selected} onRowSelectionChange={user?.role === 'admin' && canEdit ? setSelected : undefined} canSelect={(r) => r.status === 'requested'}
        exportDataset="refunds" exportParams={params}
        empty="No refunds match these filters."
        toolbar={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
            <Select label="Status" value={f.status} onChange={(status) => set({ status })} options={['requested', 'approved', 'completed', 'rejected', 'failed'].map((s) => ({ value: s, label: humanize(s) }))} />
            {selectedIds.length > 0 && <button className="btn btn-primary" onClick={() => setAction(bulk())}>Approve {selectedIds.length} selected</button>}
            {canEdit && <button className="btn" onClick={() => setAction(initiate())}>Initiate refund</button>}
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
      <BillDrawer id={billId} onClose={() => setBillId(null)} />
    </>
  )
}

const KIND_LABEL: Record<ReconRow['kind'], string> = { no_order: 'Payment with no paid order', no_payment: 'Paid order with no successful payment', amount_mismatch: 'Amount mismatch' }

function ReconTab() {
  const { values: f, set } = useUrlState({ ...defaults(), tab: 'reconciliation' })
  const params = { from: f.from, to: f.to, canteenId: f.canteenId }
  const q = useQuery({ queryKey: ['recon', params], queryFn: () => api<{ matched: number; rows: ReconRow[] }>(`/admin/reconciliation${qs(params)}`) })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
        <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
      </div>
      <p className="text-sm text-[var(--muted)]">Compares Razorpay settlement data with Brunchy's orders. Check every flagged row before month-end close.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Matched payments" value={q.data ? formatCount(q.data.matched) : '—'} />
        <Stat label="Flagged" value={q.data ? formatCount(q.data.rows.length) : '—'} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Issue</th><th>Time</th><th>Order</th><th>Gateway ref</th><th className="text-right">Our amount</th><th className="text-right">Gateway amount</th></tr></thead>
          <tbody>
            {q.data?.rows.map((r, i) => (
              <tr key={i}>
                <td><Badge status={r.kind === 'amount_mismatch' ? 'failed' : 'pending'} label={KIND_LABEL[r.kind]} /></td>
                <td>{formatIST(r.at)}</td>
                <td>{r.orderId ? `#${r.orderId}` : '—'}</td>
                <td className="font-mono text-xs">{r.gatewayRef ?? '—'}</td>
                <td className="text-right tabular-nums">{r.paymentAmount != null ? formatINR(r.paymentAmount) : '—'}</td>
                <td className="text-right tabular-nums">{r.gatewayAmount != null ? formatINR(r.gatewayAmount) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.data?.rows.length === 0 && <p className="p-6 text-center text-sm text-[var(--muted)]">Everything matches.</p>}
      </div>
    </div>
  )
}
