import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ExportButtons } from '../components/DataTable'
import { CanteenSelect, DateRange, StallSelect } from '../components/Filters'
import { Empty, ErrorText, PageHeader, Stat, Tabs, useTab } from '../components/ui'
import { api, qs } from '../lib/api'
import { exportDataset, exportRows } from '../lib/exportFile'
import { addDays, formatCount, formatDuration, formatINR, formatPct, istDate } from '../lib/format'
import { OFFER_LABELS, REASON_LABELS } from '../lib/labels'
import type { Analytics, ColumnSpec, ReasonCode, ReportData } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'
import { useAuth } from '../auth/AuthContext'

type ChartSpec = { kind: 'line' | 'bar'; x: string; series: { key: string; label: string }[]; money?: boolean; pct?: boolean; duration?: boolean; rows?: (r: Row[]) => Row[] }
type Row = Record<string, unknown>
interface ReportSpec { id: string; label: string; description: string; columns: ColumnSpec[]; chart?: ChartSpec; dataset?: string; groupBy?: boolean; noStall?: boolean }

const col = (key: string, label: string, type?: ColumnSpec['type']): ColumnSpec => ({ key, label, type })

/** Each report: chart + table + export (PRD 6.8). Definitions follow PRD section 7. */
const REPORTS: ReportSpec[] = [
  {
    id: 'canteens', label: 'Revenue by canteen', groupBy: true, dataset: 'canteen_revenue', noStall: true,
    description: 'Daily, weekly or monthly per canteen. GMV = what students paid. Brunchy earnings = convenience fees + vendor commission.',
    columns: [col('period', 'Period'), col('canteen', 'Canteen'), col('orders', 'Orders', 'number'), col('gmv', 'GMV', 'money'), col('convenienceFees', 'Convenience fees', 'money'), col('commission', 'Vendor commission', 'money'), col('brunchyEarnings', 'Brunchy earnings', 'money'), col('averageOrderValue', 'AOV', 'money')],
  },
  {
    id: 'sales', label: 'Sales summary', groupBy: true, dataset: 'sales_daily',
    description: 'Gross = paid order totals (incl. GST and convenience fee). Net = gross − refunds.',
    columns: [col('period', 'Period'), col('grossSales', 'Gross', 'money'), col('refunds', 'Refunds', 'money'), col('netSales', 'Net', 'money'), col('gst', 'GST', 'money'), col('convenienceFees', 'Convenience fees', 'money'), col('paidOrders', 'Orders', 'number'), col('bills', 'Bills', 'number'), col('averageOrderValue', 'AOV', 'money')],
    chart: { kind: 'line', x: 'period', money: true, series: [{ key: 'grossSales', label: 'Gross' }, { key: 'netSales', label: 'Net' }] },
  },
  {
    id: 'stalls', label: 'Stall performance',
    description: 'Net sales = bill subtotals minus refunds of that stall. Rates are per bill with a bill number.',
    columns: [col('stall', 'Stall'), col('bills', 'Bills', 'number'), col('netSales', 'Net sales', 'money'), col('avgPrepSec', 'Avg prep time', 'duration'), col('rejectionPct', 'Rejection %', 'pct'), col('cancelPct', 'Cancel %', 'pct'), col('collectedPct', 'Collected %', 'pct')],
    chart: { kind: 'bar', x: 'stall', money: true, series: [{ key: 'netSales', label: 'Net sales' }] },
  },
  {
    id: 'items', label: 'Item sales',
    description: 'Quantity and revenue per product from billed, not rejected or cancelled, bills. Chart shows the top 10.',
    columns: [col('product', 'Product'), col('stall', 'Stall'), col('quantity', 'Quantity', 'number'), col('revenue', 'Revenue', 'money'), col('soldOutEvents', 'Sold-out events', 'number')],
    chart: { kind: 'bar', x: 'product', money: true, series: [{ key: 'revenue', label: 'Revenue' }], rows: (r) => r.slice(0, 10) },
  },
  { id: 'peak', label: 'Peak hours', description: 'Bills by weekday and hour (IST).', columns: [col('weekday', 'Weekday', 'number'), col('hour', 'Hour', 'number'), col('bills', 'Bills', 'number')] },
  {
    id: 'operations', label: 'Operations',
    description: 'Accept = paid → accepted. Prep = accepted → ready. Pickup wait = ready → collected.',
    columns: [col('stall', 'Stall'), col('acceptAvg', 'Accept avg', 'duration'), col('acceptP95', 'Accept p95', 'duration'), col('prepAvg', 'Prep avg', 'duration'), col('prepP95', 'Prep p95', 'duration'), col('waitAvg', 'Pickup wait avg', 'duration'), col('waitP95', 'Pickup wait p95', 'duration')],
    chart: { kind: 'bar', x: 'stall', duration: true, series: [{ key: 'acceptAvg', label: 'Accept' }, { key: 'prepAvg', label: 'Prep' }, { key: 'waitAvg', label: 'Pickup wait' }] },
  },
  {
    id: 'students', label: 'Students', noStall: true,
    description: 'Active = students with a paid order that day. Returning = ordered before. New = accounts created that day.',
    columns: [col('day', 'Day'), col('activeStudents', 'Active', 'number'), col('returning', 'Returning', 'number'), col('firstTime', 'First order', 'number'), col('newStudents', 'New accounts', 'number'), col('ordersPerStudent', 'Orders per student', 'number'), col('noShows', 'No-shows', 'number')],
    chart: { kind: 'bar', x: 'day', series: [{ key: 'returning', label: 'Returning' }, { key: 'firstTime', label: 'First order' }] },
  },
  {
    id: 'payments', label: 'Payments', noStall: true,
    description: 'Success rate = successful / all payment rows. Expired holds = orders never paid within the hold.',
    columns: [col('day', 'Day'), col('attempts', 'Attempts', 'number'), col('successRate', 'Success rate', 'pct'), col('expiredHolds', 'Expired holds', 'number'), col('latePaymentsRefunded', 'Late payments refunded', 'number')],
    chart: { kind: 'line', x: 'day', pct: true, series: [{ key: 'successRate', label: 'Success rate' }] },
  },
  {
    id: 'cancellations', label: 'Cancellations & rejections',
    description: 'Which vendors reject or cancel most, and why. Sorted by rejections.',
    columns: [col('stall', 'Stall'), col('canteen', 'Canteen'), col('bills', 'Bills', 'number'), col('rejected', 'Rejected', 'number'), col('cancelled', 'Cancelled', 'number'), col('rejectionPct', 'Rejection %', 'pct'), col('topReason', 'Top reason')],
    chart: { kind: 'bar', x: 'stall', series: [{ key: 'rejected', label: 'Rejected' }, { key: 'cancelled', label: 'Cancelled' }] },
  },
  {
    id: 'settlement', label: 'Vendor settlement', dataset: 'stall_settlement',
    description: 'Collected bills only. Convenience fee belongs to the platform. Payouts are made manually.',
    columns: [col('stall', 'Stall'), col('collectedBills', 'Collected bills', 'number'), col('billTotal', 'Bill total', 'money'), col('gst', 'GST', 'money'), col('commission', 'Commission', 'money'), col('commissionGst', 'GST on commission', 'money'), col('refundsCharged', 'Refunds charged', 'money'), col('netPayable', 'Net payable', 'money')],
    chart: { kind: 'bar', x: 'stall', money: true, series: [{ key: 'netPayable', label: 'Net payable' }] },
  },
]

const COLORS = ['var(--accent)', 'var(--series-2)', 'var(--series-3)']

function renderCell(v: unknown, type: ColumnSpec['type']) {
  if (v == null || v === '') return '—'
  switch (type) {
    case 'money': return formatINR(Number(v))
    case 'pct': return formatPct(Number(v))
    case 'duration': return formatDuration(Number(v))
    case 'number': return formatCount(Number(v))
    default: return String(v)
  }
}

export default function Reports() {
  // Accounts with orders access but no payments access only get the cancellations report (PDF 3).
  const money = useAuth().can('payments')
  const reports = money ? REPORTS : REPORTS.filter((r) => r.id === 'cancellations')
  const [tab, setTab] = useTab([...(money ? ['growth'] : []), ...reports.map((r) => r.id)])
  const spec = reports.find((r) => r.id === tab)
  const today = istDate()
  const zoho = (format: 'csv' | 'xlsx') => exportDataset('zoho_books', { from: addDays(today, -29), to: today }, format)
  return (
    <>
      <PageHeader title="Reports & analytics" subtitle="All days are IST. Definitions follow the agreed metric list.">
        {money && <div className="flex items-center gap-2 text-sm"><span className="text-[var(--muted)]">Zoho Books (last 30 days):</span><ExportButtons onExport={zoho} /></div>}
      </PageHeader>
      <Tabs tabs={[...(money ? [{ id: 'growth', label: 'Growth' }] : []), ...reports.map((r) => ({ id: r.id, label: r.label }))]} value={tab} onChange={setTab} />
      {spec ? <Report key={spec.id} spec={spec} /> : <Growth />}
    </>
  )
}

/** Growth analytics (PDF 13): users, DAU/MAU, repeat rate, orders per canteen and hour, AOV vs plan, offers. */
function Growth() {
  const today = istDate()
  const { values: f, set } = useUrlState({ tab: 'growth', from: addDays(today, -29), to: today, canteenId: '' })
  const params = { from: f.from, to: f.to, canteenId: f.canteenId }
  const q = useQuery({ queryKey: ['analytics', params], queryFn: () => api<Analytics>(`/admin/analytics${qs(params)}`), placeholderData: keepPreviousData })
  const a = q.data
  const tip = { contentStyle: { background: 'var(--surface)', borderColor: 'var(--border)' }, cursor: { fill: 'var(--hover)' } }
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3">
        <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
        <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId })} />
      </div>
      <ErrorText error={q.error} />
      {!a ? <Empty>Loading…</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="Registered users" value={`${formatCount(a.totalUsers)} (+${a.newUsers} in range)`} />
            <Stat label="Daily active (today)" value={formatCount(a.dau)} />
            <Stat label="Monthly active (30 days)" value={formatCount(a.mau)} />
            <Stat label="Repeat order rate" value={formatPct(a.repeatRate)} />
            <Stat label="Orders in range" value={formatCount(a.orders)} />
            <Stat label="Average order value" value={<span className={a.averageOrderValue >= a.aovTarget ? 'text-[var(--good)]' : 'text-[var(--warn)]'}>{formatINR(a.averageOrderValue)}</span>} />
            <Stat label="AOV in plan" value={formatINR(a.aovTarget)} />
            <Stat label="Free-fee users who paid later" value={`${a.offerPerformance.convertedToPaying} of ${a.offerPerformance.freeFeeUsers} (${formatPct(a.offerPerformance.conversionRate)})`} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <section className="card">
              <h2 className="card-title">Orders per canteen</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={a.perCanteen}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="canteen" stroke="var(--muted)" fontSize={11} interval={0} angle={-15} textAnchor="end" height={50} /><YAxis allowDecimals={false} stroke="var(--muted)" fontSize={12} /><Tooltip {...tip} /><Bar dataKey="orders" name="Orders" fill="var(--accent)" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <h2 className="card-title">Orders per hour</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={a.perHour}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} stroke="var(--muted)" fontSize={12} /><YAxis allowDecimals={false} stroke="var(--muted)" fontSize={12} /><Tooltip {...tip} /><Bar dataKey="orders" name="Orders" fill="var(--series-2)" radius={[4, 4, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <h2 className="card-title">Daily active users</h2>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={a.dailyActive}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5)} stroke="var(--muted)" fontSize={12} /><YAxis allowDecimals={false} stroke="var(--muted)" fontSize={12} /><Tooltip {...tip} /><Line type="monotone" dataKey="active" name="Active users" stroke="var(--accent)" strokeWidth={2} dot={false} /></LineChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <h2 className="card-title">Offer performance</h2>
              <table className="table">
                <thead><tr><th>Offer</th><th className="text-right">Orders</th><th className="text-right">Fee waived</th></tr></thead>
                <tbody>
                  {a.offerPerformance.offers.map((o) => <tr key={o.offer}><td>{OFFER_LABELS[o.offer] ?? o.offer}</td><td className="text-right tabular-nums">{formatCount(o.orders)}</td><td className="text-right tabular-nums">{formatINR(o.feeWaived)}</td></tr>)}
                </tbody>
              </table>
              <p className="mt-3 text-sm text-[var(--muted)]">{a.offerPerformance.freeFeeUsers} students used a free-fee order; {a.offerPerformance.convertedToPaying} of them later placed an order with the normal fee.</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Revenue-vs-target scenarios and Instagram/referral tracking are planned for later.</p>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Report({ spec }: { spec: ReportSpec }) {
  const today = istDate()
  const { values: f, set } = useUrlState({ tab: spec.id, from: addDays(today, -13), to: today, canteenId: '', stallId: '', groupBy: 'day' })
  const params = { from: f.from, to: f.to, canteenId: f.canteenId, stallId: spec.noStall ? '' : f.stallId, groupBy: spec.groupBy ? f.groupBy : '' }
  const q = useQuery({ queryKey: ['report', spec.id, params], queryFn: () => api<ReportData>(`/admin/reports/${spec.id}${qs(params)}`), placeholderData: keepPreviousData })
  const rows = q.data?.rows ?? []

  const onExport = (format: 'csv' | 'xlsx') => spec.dataset
    ? exportDataset(spec.dataset, params, format)
    : exportRows(`report_${spec.id}`, params, spec.columns, rows, format)

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
          <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId, stallId: '' })} />
          {!spec.noStall && <StallSelect canteenId={f.canteenId} value={f.stallId} onChange={(stallId) => set({ stallId })} />}
          {spec.groupBy && (
            <label className="field">
              <span>Group by</span>
              <select value={f.groupBy} onChange={(e) => set({ groupBy: e.target.value })}>
                <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
              </select>
            </label>
          )}
        </div>
        <ExportButtons onExport={onExport} />
      </div>
      <p className="text-sm text-[var(--muted)]">{spec.description}</p>
      <ErrorText error={q.error} />
      {q.isLoading ? <Empty>Loading…</Empty> : (
        <>
          {spec.id === 'peak' ? <Heatmap rows={rows} /> : spec.chart && rows.length > 0 && <Chart spec={spec.chart} rows={rows} />}
          {q.data?.breakdown && q.data.breakdown.length > 0 && (
            <div className="card">
              <h2 className="card-title">{spec.id === 'cancellations' ? 'All reasons' : 'Failure reasons'}</h2>
              <ul className="space-y-1 text-sm">{q.data.breakdown.map((b) => <li key={b.label} className="flex justify-between"><span>{REASON_LABELS[b.label as ReasonCode] ?? b.label}</span><span className="tabular-nums">{b.value}</span></li>)}</ul>
            </div>
          )}
          {spec.id !== 'peak' && (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr>{spec.columns.map((c) => <th key={c.key} className={c.type && c.type !== 'text' ? 'text-right' : ''}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>{spec.columns.map((c) => <td key={c.key} className={c.type && c.type !== 'text' ? 'text-right tabular-nums' : ''}>{renderCell(r[c.key], c.type)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && <Empty>No data for this range.</Empty>}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Chart({ spec, rows }: { spec: ChartSpec; rows: Row[] }) {
  const data = spec.rows ? spec.rows(rows) : rows
  const fmt = (v: unknown) => (spec.money ? formatINR(Number(v)) : spec.pct ? formatPct(Number(v)) : spec.duration ? formatDuration(Number(v)) : formatCount(Number(v)))
  const axis = (v: number) => (spec.money ? `₹${formatCount(Math.round(v))}` : spec.pct ? `${Math.round(v * 100)}%` : spec.duration ? formatDuration(v) : formatCount(v))
  const common = { data, margin: { left: 8, right: 8 } }
  const children = [
    <CartesianGrid key="g" stroke="var(--border)" vertical={false} />,
    <XAxis key="x" dataKey={spec.x} stroke="var(--muted)" fontSize={12} interval="preserveStartEnd" />,
    <YAxis key="y" tickFormatter={axis} stroke="var(--muted)" fontSize={12} width={70} />,
    <Tooltip key="t" formatter={fmt} contentStyle={{ background: 'var(--surface)', borderColor: 'var(--border)' }} cursor={{ fill: 'var(--hover)' }} />,
    ...(spec.series.length > 1 ? [<Legend key="l" />] : []),
  ]
  return (
    <div className="card">
      <ResponsiveContainer width="100%" height={280}>
        {spec.kind === 'line' ? (
          <LineChart {...common}>{children}{spec.series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={COLORS[i]} strokeWidth={2} dot={false} />)}</LineChart>
        ) : (
          <BarChart {...common}>{children}{spec.series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[i]} stackId={spec.x === 'day' ? 'a' : undefined} radius={spec.x === 'day' ? 0 : [4, 4, 0, 0]} />)}</BarChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function Heatmap({ rows }: { rows: Row[] }) {
  const get = (w: number, h: number) => Number(rows.find((r) => r.weekday === w && r.hour === h)?.bills ?? 0)
  const max = Math.max(1, ...rows.map((r) => Number(r.bills)))
  const hours = Array.from({ length: 12 }, (_, i) => i + 7) // 07:00–18:00 covers opening hours
  return (
    <div className="card overflow-x-auto">
      <table className="heatmap">
        <thead><tr><th />{hours.map((h) => <th key={h}>{String(h).padStart(2, '0')}</th>)}</tr></thead>
        <tbody>
          {[1, 2, 3, 4, 5, 6, 0].map((w) => (
            <tr key={w}>
              <th>{WEEKDAYS[w]}</th>
              {hours.map((h) => {
                const v = get(w, h)
                return <td key={h} title={`${WEEKDAYS[w]} ${h}:00 — ${v} bills`} style={{ background: `color-mix(in srgb, var(--accent) ${Math.round((v / max) * 90)}%, var(--hover))`, color: v / max > 0.5 ? 'white' : undefined }}>{v || ''}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
