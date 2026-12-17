import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, CreditCard, ServerCrash, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../auth/AuthContext'
import { Badge, Tabs } from '../components/ui'
import { api } from '../lib/api'
import { delta, formatCount, formatDuration, formatINR, formatIST, formatPct, istDate } from '../lib/format'
import type { Alert, Canteen, Kpi, Overview as OverviewData, Paged } from '../lib/types'
import { useLive } from '../lib/useLive'

const TILES: { key: keyof OverviewData['kpis']; label: string; fmt: (n: number) => string; lowerIsBetter?: boolean; money?: boolean }[] = [
  { key: 'paidOrders', label: "Today's orders", fmt: formatCount },
  { key: 'grossSales', label: 'Revenue (GMV)', fmt: formatINR, money: true },
  { key: 'brunchyEarnings', label: 'Brunchy earnings', fmt: formatINR, money: true },
  { key: 'activeStudents', label: 'Active users', fmt: formatCount },
  { key: 'averageOrderValue', label: 'Average order value', fmt: formatINR, money: true },
  { key: 'bills', label: 'Bills', fmt: formatCount },
  { key: 'collectedPct', label: 'Picked up', fmt: formatPct },
  { key: 'refundsAmount', label: 'Refunded', fmt: formatINR, lowerIsBetter: true, money: true },
]

const STATUSES: { key: keyof OverviewData['live']['billsByStatus']; label: string; tone: string }[] = [
  { key: 'new', label: 'Placed', tone: 'info' },
  { key: 'accepted', label: 'Accepted', tone: 'info' },
  { key: 'preparing', label: 'Preparing', tone: 'info' },
  { key: 'ready', label: 'Ready', tone: 'warn' },
  { key: 'collected', label: 'Picked up today', tone: 'good' },
  { key: 'cancelled', label: 'Cancelled today', tone: 'bad' },
]

const ALERT_ICON: Partial<Record<Alert['kind'], typeof AlertTriangle>> = { payment_failed: CreditCard, payment_failures: CreditCard, vendor_offline: WifiOff, server_error: ServerCrash }
const tooltip = { contentStyle: { background: 'var(--surface)', borderColor: 'var(--border)' }, cursor: { fill: 'var(--hover)' } }

function KpiTile({ label, kpi, fmt, lowerIsBetter }: { label: string; kpi: Kpi; fmt: (n: number) => string; lowerIsBetter?: boolean }) {
  const d = delta(kpi.today, kpi.lastWeek)
  const good = d !== null && (lowerIsBetter ? d < 0 : d > 0)
  return (
    <div className="card">
      <div className="text-sm text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{fmt(kpi.today)}</div>
      <div className="mt-1 text-xs text-[var(--muted)]">
        {d === null ? 'no data last week' : (
          <><span className={good ? 'text-[var(--good)]' : d === 0 ? '' : 'text-[var(--danger)]'}>
            {d > 0 ? '▲' : d < 0 ? '▼' : ''} {Math.abs(d * 100).toFixed(0)}%
          </span> vs last week ({fmt(kpi.lastWeek)})</>
        )}
      </div>
    </div>
  )
}

export default function Overview() {
  const { user, can } = useAuth()
  const isAdmin = user!.role === 'admin'
  const money = can('payments')
  const [date, setDate] = useState(istDate())
  const [canteenId, setCanteenId] = useState<number | null>(isAdmin ? null : user!.canteenId)
  const [trend, setTrend] = useState<'daily' | 'weekly'>('daily')

  const canteens = useQuery({
    queryKey: ['canteens'],
    queryFn: () => api<Paged<Canteen>>('/admin/canteens'),
    enabled: isAdmin,
  })

  const live = useLive([['overview']])
  const params = new URLSearchParams({ date })
  if (canteenId) params.set('canteenId', String(canteenId))
  const overview = useQuery({
    queryKey: ['overview', date, canteenId],
    queryFn: () => api<OverviewData>(`/admin/overview?${params}`),
    placeholderData: keepPreviousData,
    refetchInterval: live ? false : 30_000, // PRD 9: fall back to 30 s polling when the socket is down
  })

  const o = overview.data
  // Money tiles are hidden for accounts without payments access.
  const tiles = TILES.filter((t) => money || !t.money)

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Overview</h1>
          <p className="text-sm text-[var(--muted)]">Times in IST · Brunchy earnings = convenience fees + vendor commission</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {isAdmin && (
            <label className="field">
              <span>Canteen</span>
              <select value={canteenId ?? ''} onChange={(e) => setCanteenId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">All canteens</option>
                {canteens.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} max={istDate()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        </div>
      </header>

      {!live && (
        <div role="status" className="flex items-center gap-2 rounded-md bg-[var(--warn-soft)] px-3 py-2 text-sm">
          <WifiOff size={16} aria-hidden /> Live updates paused — refreshing every 30 s.
        </div>
      )}

      {overview.isError && <p role="alert" className="text-[var(--danger)]">Could not load overview: {overview.error.message}</p>}
      {!o ? (overview.isLoading && <p className="text-[var(--muted)]">Loading…</p>) : (
        <>
          <section aria-label="Key figures" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {tiles.map((t) => <KpiTile key={t.key} label={t.label} kpi={o.kpis[t.key]} fmt={t.fmt} lowerIsBetter={t.lowerIsBetter} />)}
          </section>

          <div className="grid gap-4 xl:grid-cols-3">
            <section className="card xl:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="card-title mb-0">Live orders by status</h2>
                {can('orders') && <Link className="link text-sm" to="/bills">Open orders</Link>}
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {STATUSES.map((s) => (
                  <div key={s.key} className="rounded-md bg-[var(--hover)] p-3">
                    <div className="text-xs text-[var(--muted)]">{s.label}</div>
                    <div className={`text-2xl font-semibold tabular-nums ${s.tone === 'bad' ? 'text-[var(--danger)]' : ''}`}>{o.live.billsByStatus[s.key] ?? 0}</div>
                  </div>
                ))}
              </div>
              <table className="table mt-4">
                <thead><tr><th>Stall</th><th>Status</th><th className="text-right">Queue</th><th className="text-right">Oldest waiting</th></tr></thead>
                <tbody>
                  {o.live.stalls.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td>
                        <Badge status={s.status} />
                        {s.status === 'paused' && s.pausedUntil && <span className="ml-2 text-xs text-[var(--muted)]">until {formatIST(s.pausedUntil).split(', ')[1]}</span>}
                      </td>
                      <td className="text-right tabular-nums">{s.queue}</td>
                      <td className="text-right tabular-nums">{s.oldestWaitingSec == null ? '—' : formatDuration(s.oldestWaitingSec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="card">
              <h2 className="card-title">Alerts</h2>
              {o.alerts.length === 0 ? <p className="text-sm text-[var(--muted)]">All normal.</p> : (
                <ul className="space-y-2">
                  {o.alerts.map((a) => {
                    const Icon = ALERT_ICON[a.kind] ?? AlertTriangle
                    return (
                      <li key={a.id} className="flex gap-2 text-sm">
                        <Icon size={16} className={`mt-0.5 shrink-0 ${a.kind === 'server_error' || a.kind === 'payment_failed' ? 'text-[var(--danger)]' : 'text-[var(--warn)]'}`} aria-hidden />
                        <div>
                          <div>{a.message}</div>
                          <div className="text-xs text-[var(--muted)]">{formatIST(a.at)}</div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          <section className="card overflow-x-auto">
            <h2 className="card-title">Outlets today</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>Canteen</th><th>Status</th><th className="text-right">Stalls open</th><th className="text-right">Live orders</th><th className="text-right">Orders</th>
                  {money && <><th className="text-right">GMV</th><th className="text-right">Brunchy earnings</th></>}
                </tr>
              </thead>
              <tbody>
                {o.canteenSnapshot.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium">{c.name}</td>
                    <td><Badge status={c.status} />{c.hidden && <span className="ml-1"><Badge status="hidden" /></span>}</td>
                    <td className="text-right tabular-nums">{c.stallsOpen}/{c.stalls}</td>
                    <td className="text-right tabular-nums">{c.live}</td>
                    <td className="text-right tabular-nums">{formatCount(c.orders)}</td>
                    {money && <><td className="text-right tabular-nums">{formatINR(c.gmv)}</td><td className="text-right tabular-nums">{formatINR(c.earnings)}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className="card">
              <h2 className="card-title">Orders per hour (peak times)</h2>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={o.ordersByHour}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} stroke="var(--muted)" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="var(--muted)" fontSize={12} width={40} />
                  <Tooltip {...tooltip} labelFormatter={(h) => `${h}:00–${h}:59`} />
                  <Bar dataKey="orders" name="Orders" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <div className="flex items-center justify-between">
                <h2 className="card-title">{trend === 'daily' ? 'Daily trend (14 days)' : 'Weekly trend (8 weeks)'}</h2>
                <Tabs tabs={[{ id: 'daily', label: 'Daily' }, { id: 'weekly', label: 'Weekly' }]} value={trend} onChange={setTrend} />
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trend === 'daily' ? o.dailyTrend : o.weeklyTrend.map((w) => ({ day: w.week, orders: w.orders, gmv: w.gmv }))}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5)} stroke="var(--muted)" fontSize={12} />
                  <YAxis yAxisId="o" allowDecimals={false} stroke="var(--muted)" fontSize={12} width={40} />
                  {money && <YAxis yAxisId="g" orientation="right" tickFormatter={(v) => `₹${formatCount(v)}`} stroke="var(--muted)" fontSize={12} width={70} />}
                  <Tooltip {...tooltip} formatter={(v, name) => (name === 'GMV' ? formatINR(Number(v)) : formatCount(Number(v)))} />
                  <Legend />
                  <Line yAxisId="o" type="monotone" dataKey="orders" name="Orders" stroke="var(--accent)" strokeWidth={2} dot={false} />
                  {money && <Line yAxisId="g" type="monotone" dataKey="gmv" name="GMV" stroke="var(--series-2)" strokeWidth={2} dot={false} />}
                </LineChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <h2 className="card-title">Top items (last 7 days)</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={o.topItems} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid stroke="var(--border)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="var(--muted)" fontSize={12} />
                  <YAxis type="category" dataKey="item" stroke="var(--muted)" fontSize={12} width={120} />
                  <Tooltip {...tooltip} />
                  <Bar dataKey="quantity" name="Quantity sold" fill="var(--series-3)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
            <section className="card">
              <h2 className="card-title">Top canteens (last 7 days)</h2>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={o.topCanteens} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid stroke="var(--border)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="var(--muted)" fontSize={12} />
                  <YAxis type="category" dataKey="canteen" stroke="var(--muted)" fontSize={12} width={120} />
                  <Tooltip {...tooltip} formatter={(v, name) => (name === 'GMV' ? formatINR(Number(v)) : formatCount(Number(v)))} />
                  <Bar dataKey="orders" name="Orders" fill="var(--accent)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
