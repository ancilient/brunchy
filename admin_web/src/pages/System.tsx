import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { Download, FlaskConical, Plus, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec } from '../components/Dialog'
import { Select } from '../components/Filters'
import { Badge, ErrorText, PageHeader, ReadOnlyNote, Stat, Tabs, useTab } from '../components/ui'
import { api, apiBlob, del, patch, post, qs } from '../lib/api'
import { formatCount, formatDuration, formatIST } from '../lib/format'
import type { Block, ErrorEntry, Health, Paged, Settings, Webhook } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const TABS = ['health', 'webhooks', 'errors', 'blocking', 'test'] as const

export default function System() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  return (
    <>
      <PageHeader title="System & security" subtitle="Server health, payment webhooks, errors, backups, abuse blocking and test mode." />
      <ReadOnlyNote show={!can('settings', 'edit')} what="system settings" />
      <Tabs
        tabs={[{ id: 'health', label: 'Health & backups' }, { id: 'webhooks', label: 'Payment webhooks' }, { id: 'errors', label: 'Error log' }, { id: 'blocking', label: 'Rate limits & blocking' }, { id: 'test', label: 'Test mode' }]}
        value={tab} onChange={setTab}
      />
      {tab === 'health' && <HealthTab />}
      {tab === 'webhooks' && <Webhooks />}
      {tab === 'errors' && <Errors />}
      {tab === 'blocking' && <Blocking />}
      {tab === 'test' && <TestMode />}
    </>
  )
}

const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/admin/system/health'), refetchInterval: 15_000 })

function HealthTab() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const h = useHealth()
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<string>) => {
    setMsg(null); setError(null)
    try { setMsg(await fn()) } catch (e) { setError((e as Error).message) }
  }
  const backup = () => run(async () => { const b = await post<{ sizeMb: number }>('/admin/system/backups'); await qc.invalidateQueries({ queryKey: ['health'] }); return `Backup done (${b.sizeMb} MB).` })
  const exportAll = () => run(async () => {
    const blob = await apiBlob('/admin/system/export')
    const url = URL.createObjectURL(blob)
    Object.assign(document.createElement('a'), { href: url, download: `brunchy_full_export_${new Date().toISOString().slice(0, 10)}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return 'Export downloaded. Contact data is masked unless your account has contact access.'
  })
  const d = h.data
  return (
    <div className="space-y-4">
      <ErrorText error={h.error} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Status" value={d ? <Badge status={d.status} /> : '—'} />
        <Stat label="Uptime" value={d ? formatDuration(d.uptimeSec) : '—'} />
        <Stat label="Avg / p95 response" value={d ? `${d.avgResponseMs} / ${Math.round(d.p95ResponseMs)} ms` : '—'} />
        <Stat label="Requests (5xx errors)" value={d ? `${formatCount(d.requests)} (${d.errors5xx})` : '—'} />
        <Stat label="Queue: awaiting payment" value={d ? d.queue.pending : '—'} />
        <Stat label="Queue: failed webhooks" value={d ? <span className={d.queue.failedWebhooks ? 'text-[var(--danger)]' : ''}>{d.queue.failedWebhooks}</span> : '—'} />
        <Stat label="Workers" value={d ? d.queue.workers : '—'} />
        <Stat label="Test mode" value={d ? <Badge status={d.testMode ? 'test' : 'off'} label={d.testMode ? 'on' : 'off'} /> : '—'} />
      </div>
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Backups</h2>
          <div className="flex gap-2">
            {can('settings', 'edit') && <button className="btn" onClick={backup}>Back up now</button>}
            <button className="btn" onClick={exportAll}><Download size={16} /> Export all data (JSON)</button>
          </div>
        </div>
        {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <table className="table">
          <thead><tr><th>Time</th><th>Kind</th><th>Status</th><th className="text-right">Size</th></tr></thead>
          <tbody>
            {d?.backups.map((b) => (
              <tr key={b.id}><td>{formatIST(b.at)}</td><td className="capitalize">{b.kind}</td><td><Badge status={b.status} /></td><td className="text-right tabular-nums">{b.sizeMb} MB</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

const wc = createColumnHelper<Webhook>()

function Webhooks() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const { values: f, set, page, sort } = useUrlState({ tab: 'webhooks', status: '' })
  const params = { status: f.status, page, sort }
  const q = useQuery({ queryKey: ['webhooks', params], queryFn: () => api<Paged<Webhook>>(`/admin/system/webhooks${qs(params)}`), placeholderData: keepPreviousData })
  const [error, setError] = useState<string | null>(null)
  const retry = async (w: Webhook) => {
    setError(null)
    try { await post(`/admin/system/webhooks/${w.id}/retry`); await qc.invalidateQueries({ queryKey: ['webhooks'] }); await qc.invalidateQueries({ queryKey: ['health'] }) } catch (e) { setError((e as Error).message) }
  }
  const columns = [
    wc.accessor('receivedAt', { header: 'Received', cell: (i) => <span className="whitespace-nowrap">{formatIST(i.getValue())}</span> }),
    wc.accessor('event', { header: 'Event', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    wc.accessor('paymentRef', { header: 'Payment ID', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    wc.accessor('attempts', { header: 'Attempts' }),
    wc.accessor('status', { header: 'Status', cell: (i) => <div><Badge status={i.getValue()} />{i.row.original.lastError && <div className="text-xs text-[var(--danger)]">{i.row.original.lastError}</div>}</div> }),
    wc.display({ id: 'actions', header: '', cell: ({ row: { original: w } }) => w.status === 'failed' && can('settings', 'edit') && <button className="btn btn-sm" onClick={() => retry(w)}><RotateCw size={14} /> Retry</button> }),
  ]
  return (
    <>
      <ErrorText error={error ? new Error(error) : null} />
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        toolbar={<Select label="Status" value={f.status} onChange={(status) => set({ status })} options={[{ value: 'failed', label: 'Failed' }, { value: 'processed', label: 'Processed' }]} />}
      />
    </>
  )
}

const ec = createColumnHelper<ErrorEntry>()
function Errors() {
  const { values: f, set, page } = useUrlState({ tab: 'errors', level: '' })
  const params = { level: f.level, page }
  const q = useQuery({ queryKey: ['errors', params], queryFn: () => api<Paged<ErrorEntry>>(`/admin/system/errors${qs(params)}`), placeholderData: keepPreviousData })
  const columns = [
    ec.accessor('at', { header: 'Time', cell: (i) => <span className="whitespace-nowrap">{formatIST(i.getValue())}</span> }),
    ec.accessor('level', { header: 'Level', cell: (i) => <Badge status={i.getValue() === 'error' ? 'failed' : 'pending'} label={i.getValue()} /> }),
    ec.accessor('route', { header: 'Route', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    ec.accessor('message', { header: 'Message' }),
  ]
  return (
    <DataTable
      columns={columns} data={q.data} loading={q.isLoading} error={q.error} page={page} onPage={(p) => set({ page: String(p) })}
      toolbar={<Select label="Level" value={f.level} onChange={(level) => set({ level })} options={[{ value: 'error', label: 'Errors' }, { value: 'warn', label: 'Warnings' }]} />}
    />
  )
}

const bc = createColumnHelper<Block>()
function Blocking() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('settings', 'edit')
  const q = useQuery({ queryKey: ['blocks'], queryFn: () => api<Paged<Block> & { rateLimitPerMinute: number }>('/admin/system/blocks') })
  const [action, setAction] = useState<ActionSpec | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['blocks'] })
  const add = (): ActionSpec => ({
    title: 'Block an IP or device', confirmLabel: 'Block', danger: true,
    description: 'Blocked clients get an error on every request to the student and vendor APIs.',
    fields: [
      { name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'ip', label: 'IP address or range' }, { value: 'device', label: 'Device ID' }] },
      { name: 'value', label: 'Value', required: true, placeholder: '203.0.113.45 or 203.0.113.0/24 or android-…' },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true },
    ],
    onSubmit: (v) => post('/admin/system/blocks', v).then(done),
  })
  const rate = (): ActionSpec => ({
    title: 'API rate limit', confirmLabel: 'Save',
    fields: [{ name: 'rateLimitPerMinute', label: 'Requests per minute per device', type: 'number', min: 10, required: true, defaultValue: q.data?.rateLimitPerMinute }],
    onSubmit: (v) => patch('/admin/settings', { rateLimitPerMinute: Number(v.rateLimitPerMinute) }).then(done),
  })
  const columns = [
    bc.accessor('kind', { header: 'Type', cell: (i) => <span className="uppercase">{i.getValue()}</span> }),
    bc.accessor('value', { header: 'Value', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
    bc.accessor('reason', { header: 'Reason' }),
    bc.accessor('createdAt', { header: 'Since', cell: (i) => formatIST(i.getValue()) }),
    bc.accessor('createdByName', { header: 'By' }),
    bc.display({ id: 'actions', header: '', cell: ({ row: { original: b } }) => canEdit && <button className="btn btn-sm" onClick={() => setAction({ title: `Unblock ${b.value}`, confirmLabel: 'Unblock', onSubmit: () => del(`/admin/system/blocks/${b.id}`).then(done) })}>Unblock</button> }),
  ]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Stat label="Rate limit" value={q.data ? `${q.data.rateLimitPerMinute} req/min per device` : '—'} />
        {canEdit && <button className="btn" onClick={() => setAction(rate())}>Change rate limit</button>}
      </div>
      <DataTable columns={columns} data={q.data} loading={q.isLoading} error={q.error} empty="Nothing blocked." toolbar={canEdit && <button className="btn btn-primary" onClick={() => setAction(add())}><Plus size={16} /> Block IP or device</button>} />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}

function TestMode() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('settings', 'edit')
  const s = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/admin/settings') })
  const h = useHealth()
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const on = !!s.data?.testMode
  const run = async (fn: () => Promise<string>) => {
    setMsg(null); setError(null)
    try { setMsg(await fn()); await qc.invalidateQueries() } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="card max-w-2xl space-y-4">
      <div className="flex items-start gap-3">
        <FlaskConical size={22} className="mt-0.5 text-[var(--warn)]" aria-hidden />
        <div className="text-sm">
          <p className="font-medium">Test mode is {on ? 'ON' : 'off'}.</p>
          <p className="text-[var(--muted)]">While on, orders from test accounts and test orders created here are flagged "test". They never count in the dashboard, reports, settlements or Zoho exports. {h.data && `${h.data.testOrders} test orders so far.`}</p>
        </div>
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <button className={`btn ${on ? '' : 'btn-primary'}`} onClick={() => run(async () => { await patch('/admin/settings', { testMode: !on }); return `Test mode turned ${on ? 'off' : 'on'}.` })}>{on ? 'Turn test mode off' : 'Turn test mode on'}</button>
          <button className="btn" disabled={!on} onClick={() => run(async () => { const r = await post<{ billNo: string }>('/admin/system/test-order'); return `Placed test order ${r.billNo}. Find it under Orders with "Only test orders".` })}>Place a test order</button>
        </div>
      )}
      {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
    </div>
  )
}
