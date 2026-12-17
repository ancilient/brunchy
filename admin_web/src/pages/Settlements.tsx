import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { CanteenSelect, DateRange, Select, useStalls } from '../components/Filters'
import { Badge, Empty, ErrorText, PageHeader, ReadOnlyNote, Stat, Tabs, useTab } from '../components/ui'
import { api, post, qs } from '../lib/api'
import { addDays, formatINR, formatIST, istDate } from '../lib/format'
import { esc, printDocument } from '../lib/print'
import type { LedgerEntry, Paged, Settlement, SettlementDetail } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const TABS = ['payouts', 'ledger'] as const
const inr = (n: number) => formatINR(n)

export default function Settlements() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  return (
    <>
      <PageHeader title="Vendor settlements" subtitle="Per-vendor payable on a T+2 schedule: gross − commission − GST on commission − refunds ± adjustments = net payout." />
      <ReadOnlyNote show={!can('payments', 'edit')} what="settlements" />
      <Tabs tabs={[{ id: 'payouts', label: 'Payouts' }, { id: 'ledger', label: 'Vendor ledger' }]} value={tab} onChange={setTab} />
      {tab === 'payouts' ? <Payouts /> : <Ledger />}
    </>
  )
}

/** Settlement statement + Brunchy commission invoice, printable to PDF. */
async function downloadStatement(id: number) {
  const d = await api<SettlementDetail>(`/admin/settlements/${id}`)
  const s = d.settlement
  const rows = d.bills.map((b) => `<tr><td>${esc(b.billNo)}</td><td>${esc(formatIST(b.createdAt))}</td><td class="n">${inr(b.subtotal)}</td><td class="n">${inr(b.gst)}</td><td class="n">${inr(b.commission)}</td><td class="n">${inr(b.net)}</td></tr>`).join('')
  const adj = d.adjustments.map((a) => `<tr><td colspan="5">${esc(a.note)}</td><td class="n">${inr(a.amount)}</td></tr>`).join('')
  printDocument(`Settlement ${s.stallName} ${s.periodDate}`, `
    <div class="head"><div><h1>Settlement statement</h1><div class="muted">Brunchy · ${esc(s.canteenName)}</div></div>
    <div style="text-align:right"><div><b>${esc(s.stallName)}</b></div><div class="muted">${esc(s.vendorName ?? '')}</div><div>Statement #ST-${s.id}</div></div></div>
    <p>Business date <b>${esc(s.periodDate)}</b> · due <b>${esc(s.dueDate)}</b> (T+2) · status <b>${esc(s.status)}</b>${s.bankRef ? ` · bank reference <b>${esc(s.bankRef)}</b>` : ''}</p>
    <h2>Picked-up bills</h2>
    <table><thead><tr><th>Bill</th><th>Time (IST)</th><th class="n">Item total</th><th class="n">GST</th><th class="n">Commission ${d.commissionPct}%</th><th class="n">Net</th></tr></thead><tbody>${rows}${adj}</tbody></table>
    <h2>Summary</h2>
    <table><tbody>
      <tr><td>Orders</td><td class="n">${s.orders}</td></tr>
      <tr><td>Gross (items + GST)</td><td class="n">${inr(s.gross)}</td></tr>
      <tr><td>Brunchy commission (${d.commissionPct}%)</td><td class="n">− ${inr(s.commission)}</td></tr>
      <tr><td>GST on commission (${d.commissionGstPct}%)</td><td class="n">− ${inr(s.commissionGst)}</td></tr>
      <tr><td>Refunds charged</td><td class="n">− ${inr(s.refunds)}</td></tr>
      <tr><td>Adjustments</td><td class="n">${inr(s.adjustments)}</td></tr>
      <tr class="total"><td>Net payout</td><td class="n">${inr(s.netPayout)}</td></tr>
    </tbody></table>
    <h2 style="margin-top:36px">Tax invoice: Brunchy commission</h2>
    <p class="muted">Invoice INV-${s.id} to ${esc(s.stallName)} for platform services on ${esc(s.periodDate)}.</p>
    <table><tbody>
      <tr><td>Commission on ${inr(s.gross - s.gst)} item sales</td><td class="n">${inr(s.commission)}</td></tr>
      <tr><td>GST ${d.commissionGstPct}% on commission</td><td class="n">${inr(s.commissionGst)}</td></tr>
      <tr class="total"><td>Invoice total (adjusted in payout)</td><td class="n">${inr(s.commission + s.commissionGst)}</td></tr>
    </tbody></table>
    <p class="muted">Prepared by ${esc(s.preparedByName ?? '—')}${s.approvedByName ? ` · approved by ${esc(s.approvedByName)}` : ''}.</p>`)
}

const c = createColumnHelper<Settlement>()

function Payouts() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('payments', 'edit')
  const { values: f, set, page, sort } = useUrlState({ tab: 'payouts', from: addDays(istDate(), -13), to: istDate(), canteenId: '', status: '' })
  const params = { ...f, tab: undefined, page, sort }
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [error, setError] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['settlements', params], queryFn: () => api<Paged<Settlement> & { totals: Record<string, number> }>(`/admin/settlements${qs(params)}`), placeholderData: keepPreviousData })
  const done = () => qc.invalidateQueries({ queryKey: ['settlements'] })

  const prepare = (): ActionSpec => ({
    title: 'Prepare settlements',
    description: 'Creates one pending payout per vendor for the picked-up bills of a finished business day. Open adjustments are included. Due date is T+2.',
    confirmLabel: 'Prepare',
    fields: [{ name: 'date', label: 'Business date', type: 'date', required: true, defaultValue: addDays(istDate(), -1) }],
    onSubmit: async (v) => {
      const r = await post<{ created: number }>('/admin/settlements/prepare', v)
      await done()
      if (!r.created) throw new Error('Nothing new to settle for that day (already prepared or no picked-up bills).')
    },
  })
  const approve = (s: Settlement): ActionSpec => ({
    title: `Approve payout of ${inr(s.netPayout)} to ${s.stallName}`,
    description: `Business date ${s.periodDate}, ${s.orders} orders. Prepared by ${s.preparedByName ?? '—'}. A different admin than the preparer should approve.`,
    confirmLabel: 'Approve',
    onSubmit: () => post(`/admin/settlements/${s.id}/approve`).then(done),
  })
  const pay = (s: Settlement): ActionSpec => ({
    title: `Mark ${inr(s.netPayout)} paid to ${s.stallName}`,
    description: 'Enter the bank transfer reference after the money leaves the account.',
    confirmLabel: 'Mark paid',
    fields: [{ name: 'bankRef', label: 'Bank reference (UTR)', required: true }],
    onSubmit: (v) => post(`/admin/settlements/${s.id}/pay`, v).then(done),
  })
  const statement = (id: number) => { setError(null); downloadStatement(id).catch((e: Error) => setError(e.message)) }

  const columns = [
    c.accessor('periodDate', { header: 'Business date', cell: (i) => <span className="whitespace-nowrap">{i.getValue()}</span> }),
    c.accessor('dueDate', { header: 'Due (T+2)', cell: (i) => <span className={`whitespace-nowrap ${i.row.original.status !== 'paid' && i.getValue() < istDate() ? 'font-medium text-[var(--danger)]' : ''}`}>{i.getValue()}</span> }),
    c.accessor('stallName', { header: 'Vendor', cell: (i) => <div className="min-w-36 font-medium">{i.getValue()}<div className="text-xs font-normal text-[var(--muted)]">{i.row.original.canteenName}</div></div> }),
    c.accessor('orders', { header: 'Orders' }),
    c.accessor('gross', { header: 'Gross', cell: (i) => inr(i.getValue()) }),
    c.accessor('commission', { header: 'Commission', cell: (i) => `− ${inr(i.getValue())}` }),
    c.accessor('commissionGst', { header: 'GST on comm.', cell: (i) => `− ${inr(i.getValue())}` }),
    c.accessor('gst', { header: 'GST', cell: (i) => inr(i.getValue()) }),
    c.accessor('refunds', { header: 'Refunds', cell: (i) => (i.getValue() ? `− ${inr(i.getValue())}` : '') }),
    c.accessor('adjustments', { header: 'Adj.', cell: (i) => (i.getValue() ? inr(i.getValue()) : '') }),
    c.accessor('netPayout', { header: 'Net payout', cell: (i) => <span className="font-medium">{inr(i.getValue())}</span> }),
    c.accessor('status', { header: 'Status', cell: (i) => <div><Badge status={i.getValue()} />{i.row.original.bankRef && <div className="font-mono text-xs text-[var(--muted)]">{i.row.original.bankRef}</div>}</div> }),
    c.display({
      id: 'actions', header: '',
      cell: ({ row: { original: s } }) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          {canEdit && s.status === 'pending' && <button className="btn btn-sm" onClick={() => setAction(approve(s))}>Approve</button>}
          {canEdit && s.status === 'approved' && <button className="btn btn-sm btn-primary" onClick={() => setAction(pay(s))}>Mark paid</button>}
          <button className="btn btn-sm" onClick={() => statement(s.id)} aria-label={`Statement PDF for ${s.stallName} ${s.periodDate}`}><FileText size={14} /> PDF</button>
        </div>
      ),
    }),
  ]

  const t = q.data?.totals
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Pending approval" value={t ? inr(t.pending ?? 0) : '—'} />
        <Stat label="Approved, to pay" value={t ? inr(t.approved ?? 0) : '—'} />
        <Stat label="Paid" value={t ? inr(t.paid ?? 0) : '—'} />
      </div>
      <ErrorText error={error ? new Error(error) : null} />
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset="settlements" exportParams={params}
        toolbar={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
            <Select label="Status" value={f.status} onChange={(status) => set({ status })} options={['pending', 'approved', 'paid'].map((s) => ({ value: s, label: s }))} />
            {canEdit && <button className="btn btn-primary" onClick={() => setAction(prepare())}>Prepare settlements</button>}
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}

function Ledger() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const stalls = useStalls()
  const [stallId, setStallId] = useState('')
  const sid = stallId || String(stalls.data?.items[0]?.id ?? '')
  const [action, setAction] = useState<ActionSpec | null>(null)
  const q = useQuery({ queryKey: ['ledger', sid], queryFn: () => api<{ entries: LedgerEntry[]; paid: number; outstanding: number }>(`/admin/settlements-ledger${qs({ stallId: sid })}`), enabled: !!sid })
  const adjust = (): ActionSpec => ({
    title: 'Add an adjustment',
    description: 'Positive adds to the next payout (e.g. bonus); negative deducts (e.g. damage). It joins the next prepared settlement.',
    confirmLabel: 'Add adjustment',
    fields: [
      { name: 'amount', label: 'Amount (₹, negative to deduct)', type: 'number', step: '0.01', required: true },
      { name: 'note', label: 'Reason', type: 'textarea', required: true },
    ],
    onSubmit: (v) => post('/admin/settlements-adjustments', { stallId: Number(sid), amount: Number(v.amount), note: v.note }).then(() => qc.invalidateQueries({ queryKey: ['ledger'] })),
  })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="field">
          <span>Vendor / stall</span>
          <select value={sid} onChange={(e) => setStallId(e.target.value)}>
            {stalls.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {can('payments', 'edit') && <button className="btn" onClick={() => setAction(adjust())}>Add adjustment</button>}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Paid out (all time)" value={q.data ? inr(q.data.paid) : '—'} />
        <Stat label="Outstanding" value={q.data ? inr(q.data.outstanding) : '—'} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Time</th><th>Type</th><th>Description</th><th>Reference</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {q.data?.entries.map((e, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap">{formatIST(e.at)}</td>
                <td className="capitalize">{e.kind}</td>
                <td>{e.description}</td>
                <td className="font-mono text-xs">{e.reference ?? ''}</td>
                <td><Badge status={e.status} /></td>
                <td className={`text-right tabular-nums ${e.amount < 0 ? 'text-[var(--danger)]' : ''}`}>{inr(e.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.data?.entries.length === 0 && <Empty>No payouts or adjustments yet.</Empty>}
      </div>
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}
