import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper, type RowSelectionState } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, History, Leaf, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec, type Field } from '../components/Dialog'
import { CanteenSelect, SearchBox, Select, StallSelect, useCanteens, useStalls } from '../components/Filters'
import { Badge, Empty, ErrorText, PageHeader, ReadOnlyNote, Tabs, useTab } from '../components/ui'
import { api, del, patch, post, put, qs } from '../lib/api'
import { addDays, formatINR, istDate } from '../lib/format'
import { humanize } from '../lib/labels'
import { uploadImage } from '../lib/image'
import type { Category, Paged, ProductRow } from '../lib/types'
import { useUrlState } from '../lib/useUrlState'

const TABS = ['products', 'categories', 'approvals', 'daily'] as const

/** Product fields a vendor can change that wait for approval (PDF 8). */
type ChangeKey = keyof NonNullable<ProductRow['pendingChange']>
const CHANGE_FIELDS: [ChangeKey, string][] = [
  ['name', 'Name'], ['description', 'Description'], ['category', 'Category'], ['price', 'Price'], ['veg', 'Veg'], ['tags', 'Tags'], ['imageUrl', 'Photo'],
]
function showValue(k: ChangeKey, v: unknown): React.ReactNode {
  if (v == null || v === '') return '—'
  if (k === 'price') return formatINR(v as number)
  if (k === 'veg') return v ? 'Veg' : 'Non-veg'
  if (k === 'tags') return (v as string[]).join(', ') || '—'
  if (k === 'imageUrl') return <img src={v as string} alt="" className="h-12 w-12 rounded object-cover" />
  return String(v)
}

export default function Menu() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  const pending = useQuery({ queryKey: ['products', 'pending-count'], queryFn: () => api<Paged<ProductRow>>('/admin/products?approvalStatus=pending&pageSize=1') })
  return (
    <>
      <PageHeader title="Menu & approvals" subtitle="Food items, categories and their order in the app, vendor change approvals and the daily menu." />
      <ReadOnlyNote show={!can('content', 'edit')} what="the menu" />
      <Tabs
        tabs={[{ id: 'products', label: 'Food items' }, { id: 'categories', label: 'Categories & order' }, { id: 'approvals', label: `Approval queue${pending.data?.total ? ` (${pending.data.total})` : ''}` }, { id: 'daily', label: 'Daily menu' }]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'products' && <ProductsTab />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'approvals' && <ApprovalsTab />}
      {tab === 'daily' && <DailyMenuTab />}
    </>
  )
}

function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => api<Paged<Category>>('/admin/categories') })
}

const c = createColumnHelper<ProductRow>()

function ProductsTab() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('content', 'edit')
  const { values: f, set, page, sort } = useUrlState({ tab: 'products', canteenId: '', stallId: '', approvalStatus: '', category: '', available: '', q: '' })
  const params = { ...f, tab: undefined, page, sort }
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [selected, setSelected] = useState<RowSelectionState>({})
  const stalls = useStalls(f.canteenId)
  const categories = useCategories()
  const categoryOptions = categories.data?.items.map((c) => ({ value: c.name, label: c.name })) ?? []
  const q = useQuery({ queryKey: ['products', params], queryFn: () => api<Paged<ProductRow>>(`/admin/products${qs(params)}`), placeholderData: keepPreviousData })
  const done = () => { setSelected({}); return qc.invalidateQueries() }

  const fields = (p?: ProductRow): Field[] => [
    ...(p ? [] : [{ name: 'stallId', label: 'Stall', type: 'select' as const, required: true, options: stalls.data?.items.map((s) => ({ value: String(s.id), label: s.name })) ?? [] }]),
    { name: 'name', label: 'Name', required: true, defaultValue: p?.name },
    { name: 'description', label: 'Description', type: 'textarea', defaultValue: p?.description },
    { name: 'category', label: 'Category', type: 'select', required: true, defaultValue: p?.category, options: categoryOptions },
    { name: 'price', label: 'Price (₹)', type: 'number', step: '0.5', min: 0, required: true, defaultValue: p?.price },
    { name: 'veg', label: 'Type', type: 'select', required: true, defaultValue: p ? String(p.veg) : 'true', options: [{ value: 'true', label: 'Veg' }, { value: 'false', label: 'Non-veg' }] },
    { name: 'tags', label: 'Tags (comma separated)', defaultValue: p?.tags?.join(', '), placeholder: 'popular, spicy, new' },
    { name: 'image', label: p?.imageUrl ? 'Replace photo (resized and compressed automatically)' : 'Photo (resized and compressed automatically)', type: 'file' },
    { name: 'stock', label: 'Stock now', type: 'number', min: 0, defaultValue: p?.stock ?? 0 },
    { name: 'dailyDefaultQty', label: 'Daily default quantity', type: 'number', min: 0, defaultValue: p?.dailyDefaultQty ?? 30 },
    { name: 'prepMinutes', label: 'Prep minutes', type: 'number', min: 0, defaultValue: p?.prepMinutes ?? 5 },
    { name: 'sortOrder', label: 'Sort order (lower shows first)', type: 'number', min: 0, defaultValue: p?.sortOrder ?? 100 },
    { name: 'available', label: 'In stock (uncheck = sold out)', type: 'checkbox', defaultValue: p?.available ?? true },
    ...(p ? [{ name: 'active', label: 'Active (can be put on the menu)', type: 'checkbox' as const, defaultValue: p.active }] : []),
  ]
  const toBody = async (v: Record<string, FormDataEntryValue | boolean>) => {
    const imageUrl = await uploadImage(v.image, 800)
    return {
      ...(v.stallId ? { stallId: Number(v.stallId) } : {}),
      name: v.name, description: v.description, category: v.category, price: Number(v.price), stock: Number(v.stock), dailyDefaultQty: Number(v.dailyDefaultQty),
      prepMinutes: Number(v.prepMinutes), sortOrder: Number(v.sortOrder), veg: v.veg === 'true', available: v.available,
      tags: String(v.tags ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
      ...('active' in v ? { active: v.active } : {}), ...(imageUrl ? { imageUrl } : {}),
    }
  }
  const create = (): ActionSpec => ({ title: 'Add food item', description: 'Items added here are published straight away.', confirmLabel: 'Add', fields: fields(), onSubmit: async (v) => post('/admin/products', await toBody(v)).then(done) })
  const edit = (p: ProductRow): ActionSpec => ({ title: `Edit ${p.name}`, confirmLabel: 'Save', fields: fields(p), onSubmit: async (v) => patch(`/admin/products/${p.id}`, await toBody(v)).then(done) })
  const remove = (p: ProductRow): ActionSpec => ({ title: `Delete ${p.name}`, danger: true, confirmLabel: 'Delete', description: 'The item is removed from the menu and all daily menus. Past orders keep their item names.', onSubmit: () => del(`/admin/products/${p.id}`).then(done) })
  const toggle = (p: ProductRow) => patch(`/admin/products/${p.id}`, { available: !p.available }).then(done)
  const ids = Object.keys(selected).filter((k) => selected[k]).map(Number)
  const bulkPrice = (): ActionSpec => ({
    title: `Change prices of ${ids.length} items`,
    description: 'Prices are rounded to the nearest ₹0.50. Every change is audited.',
    confirmLabel: 'Apply',
    fields: [
      { name: 'op', label: 'Change', type: 'select', required: true, options: [{ value: 'pct', label: 'Raise/lower by %' }, { value: 'add', label: 'Raise/lower by ₹' }, { value: 'set', label: 'Set price to ₹' }] },
      { name: 'value', label: 'Value (negative lowers)', type: 'number', step: '0.5', required: true },
    ],
    onSubmit: (v) => post('/admin/products/bulk', { ids, op: v.op, value: Number(v.value) }).then(done),
  })
  const bulkAvailable = (available: boolean): ActionSpec => ({
    title: `Mark ${ids.length} items ${available ? 'in stock' : 'sold out'}`, confirmLabel: 'Apply',
    onSubmit: () => post('/admin/products/bulk', { ids, available }).then(done),
  })

  const columns = [
    ...(canEdit ? [c.display({
      id: 'select',
      header: ({ table }) => <input type="checkbox" aria-label="Select all" checked={table.getIsAllRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()} />,
      cell: ({ row }) => <input type="checkbox" aria-label="Select row" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />,
    })] : []),
    c.accessor('imageUrl', { header: '', enableSorting: false, cell: (i) => (i.getValue() ? <img src={i.getValue()!} alt="" className="h-9 w-9 rounded object-cover" /> : <div className="h-9 w-9 rounded bg-[var(--hover)]" />) }),
    c.accessor('name', {
      header: 'Name',
      cell: (i) => (
        <div>
          <span className="font-medium">{i.getValue()}</span>{' '}
          {i.row.original.veg ? <Leaf size={12} className="inline text-[var(--good)]" aria-label="Veg" /> : <span className="text-xs text-[var(--danger)]" aria-label="Non-veg">● non-veg</span>}
          {i.row.original.tags?.length > 0 && <div className="text-xs text-[var(--muted)]">{i.row.original.tags.map((t) => `#${t}`).join(' ')}</div>}
        </div>
      ),
    }),
    c.accessor('stallName', { header: 'Stall' }),
    c.accessor('category', { header: 'Category' }),
    c.accessor('price', { header: 'Price', cell: (i) => formatINR(i.getValue()) }),
    c.accessor('available', {
      header: 'Availability',
      cell: (i) => canEdit
        ? <button className="btn btn-sm" onClick={() => toggle(i.row.original)} aria-label={`Toggle availability of ${i.row.original.name}`}><Badge status={i.getValue() ? 'active' : 'failed'} label={i.getValue() ? 'in stock' : 'sold out'} /></button>
        : <Badge status={i.getValue() ? 'active' : 'failed'} label={i.getValue() ? 'in stock' : 'sold out'} />,
    }),
    c.accessor('stock', { header: 'Stock' }),
    c.accessor('sortOrder', { header: 'Order' }),
    c.accessor('approvalStatus', { header: 'Approval', cell: (i) => <Badge status={i.getValue()} label={i.row.original.pendingChange ? 'change pending' : undefined} /> }),
    c.accessor('active', { header: 'Active', cell: (i) => <Badge status={i.getValue() ? 'active' : 'inactive'} /> }),
    c.display({
      id: 'actions', header: '',
      cell: ({ row: { original: p } }) => (
        <div className="flex justify-end gap-1">
          {canEdit && <button className="btn btn-sm" onClick={() => setAction(edit(p))}>Edit</button>}
          {canEdit && <button className="btn btn-sm btn-danger" onClick={() => setAction(remove(p))}>Delete</button>}
          <Link className="icon-btn" to={`/audit${qs({ table: 'products', recordId: p.id })}`} aria-label={`History of ${p.name}`}><History size={16} /></Link>
        </div>
      ),
    }),
  ]

  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        page={page} onPage={(p) => set({ page: String(p) })} sort={sort} onSort={(s) => set({ sort: s })}
        exportDataset="products" exportParams={params}
        getRowId={(p) => String(p.id)} rowSelection={selected} onRowSelectionChange={canEdit ? setSelected : undefined}
        toolbar={
          <>
            <SearchBox value={f.q} onChange={(v) => set({ q: v })} placeholder="Name or category" />
            <CanteenSelect value={f.canteenId} onChange={(canteenId) => set({ canteenId, stallId: '' })} />
            <StallSelect canteenId={f.canteenId} value={f.stallId} onChange={(stallId) => set({ stallId })} />
            <Select label="Category" value={f.category} onChange={(v) => set({ category: v })} options={categoryOptions} />
            <Select label="Availability" value={f.available} onChange={(v) => set({ available: v })} options={[{ value: 'true', label: 'In stock' }, { value: 'false', label: 'Sold out' }]} />
            <Select label="Approval" value={f.approvalStatus} onChange={(v) => set({ approvalStatus: v })} options={['published', 'pending', 'rejected'].map((s) => ({ value: s, label: humanize(s) }))} />
            {canEdit && ids.length > 0 && (
              <>
                <button className="btn btn-primary" onClick={() => setAction(bulkPrice())}>Edit prices ({ids.length})</button>
                <button className="btn" onClick={() => setAction(bulkAvailable(false))}>Sold out</button>
                <button className="btn" onClick={() => setAction(bulkAvailable(true))}>In stock</button>
              </>
            )}
            {canEdit && <button className="btn btn-primary" onClick={() => setAction(create())}><Plus size={16} /> Add item</button>}
          </>
        }
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </>
  )
}

function CategoriesTab() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('content', 'edit')
  const q = useCategories()
  const [action, setAction] = useState<ActionSpec | null>(null)
  const [error, setError] = useState<string | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['categories'] })
  const items = q.data?.items ?? []
  const move = async (i: number, dir: -1 | 1) => {
    const ids = items.map((c) => c.id)
    ;[ids[i], ids[i + dir]] = [ids[i + dir], ids[i]]
    setError(null)
    try { await post('/admin/categories/reorder', { ids }); await done() } catch (e) { setError((e as Error).message) }
  }
  const remove = async (c: Category) => {
    setError(null)
    try { await del(`/admin/categories/${c.id}`); await done() } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[var(--muted)]">Categories show in the app in this order. Items inside a category follow their sort order.</p>
        {canEdit && <button className="btn btn-primary" onClick={() => setAction({ title: 'New category', confirmLabel: 'Add', fields: [{ name: 'name', label: 'Name', required: true }], onSubmit: (v) => post('/admin/categories', v).then(done) })}><Plus size={16} /> New category</button>}
      </div>
      <ErrorText error={error ? new Error(error) : null} />
      <ol className="card divide-y divide-[var(--border)] p-0">
        {items.map((c, i) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-2 text-sm">
            <span className="w-6 text-right tabular-nums text-[var(--muted)]">{i + 1}</span>
            <span className="flex-1 font-medium">{c.name} <span className="font-normal text-[var(--muted)]">· {c.products} items</span></span>
            {canEdit && (
              <>
                <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${c.name} up`}><ArrowUp size={16} /></button>
                <button className="icon-btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${c.name} down`}><ArrowDown size={16} /></button>
                <button className="btn btn-sm" onClick={() => setAction({ title: `Rename ${c.name}`, confirmLabel: 'Save', description: 'Items in this category move with it.', fields: [{ name: 'name', label: 'Name', required: true, defaultValue: c.name }], onSubmit: (v) => patch(`/admin/categories/${c.id}`, v).then(() => qc.invalidateQueries()) })}>Rename</button>
                <button className="btn btn-sm btn-danger" disabled={c.products > 0} title={c.products ? 'Move its items first' : undefined} onClick={() => remove(c)}>Delete</button>
              </>
            )}
          </li>
        ))}
      </ol>
      {q.isLoading && <Empty>Loading…</Empty>}
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </div>
  )
}

function ApprovalsTab() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const [action, setAction] = useState<ActionSpec | null>(null)
  const q = useQuery({ queryKey: ['products', 'pending'], queryFn: () => api<Paged<ProductRow>>('/admin/products?approvalStatus=pending&pageSize=200') })
  const done = () => qc.invalidateQueries()
  const approve = (p: ProductRow): ActionSpec => ({ title: `Approve ${p.name}`, description: p.pendingChange ? 'The new values go live on the menu.' : 'The item is published and can be put on the daily menu.', confirmLabel: 'Approve', onSubmit: () => post(`/admin/products/${p.id}/approve`).then(done) })
  const reject = (p: ProductRow): ActionSpec => ({
    title: `Reject ${p.name}`, confirmLabel: 'Reject', danger: true,
    description: p.pendingChange ? 'The product stays on sale with its current values.' : 'The vendor sees this reason in the vendor app.',
    fields: [{ name: 'reason', label: 'Rejection reason', type: 'textarea', required: true }],
    onSubmit: (v) => post(`/admin/products/${p.id}/reject`, v).then(done),
  })

  if (q.isLoading) return <Empty>Loading…</Empty>
  return (
    <>
      <ErrorText error={q.error} />
      {q.data?.items.length === 0 && <Empty>No items waiting for approval.</Empty>}
      <div className="grid gap-4 lg:grid-cols-2">
        {q.data?.items.map((p) => (
          <div key={p.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-medium">{p.pendingChange?.name ?? p.name}</div>
                <div className="text-xs text-[var(--muted)]">{p.stallName} · {p.category}</div>
              </div>
              <Badge status="pending" label={p.pendingChange ? 'Change request' : 'New item'} />
            </div>
            {p.pendingChange ? (
              <table className="table">
                <thead><tr><th>Field</th><th>Current</th><th>Requested</th></tr></thead>
                <tbody>
                  {CHANGE_FIELDS.filter(([k]) => p.pendingChange![k] != null).map(([k, label]) => (
                    <tr key={k}><td>{label}</td><td>{showValue(k, p[k])}</td><td className="font-medium">{showValue(k, p.pendingChange![k])}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <dl className="grid grid-cols-2 gap-y-1 text-sm">
                <dt className="text-[var(--muted)]">Price</dt><dd>{formatINR(p.price)}</dd>
                <dt className="text-[var(--muted)]">Vegetarian</dt><dd>{p.veg ? 'Yes' : 'No'}</dd>
                <dt className="text-[var(--muted)]">Prep minutes</dt><dd>{p.prepMinutes}</dd>
              </dl>
            )}
            {can('content', 'edit') && (
              <div className="flex gap-2">
                <button className="btn btn-primary" onClick={() => setAction(approve(p))}>Approve</button>
                <button className="btn" onClick={() => setAction(reject(p))}>Reject</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </>
  )
}

function monthDays(month: string) {
  const first = `${month}-01`
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7 // Monday first
  const out: (string | null)[] = Array(lead).fill(null)
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) out.push(d)
  return out
}

function DailyMenuTab() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const canteens = useCanteens()
  const today = istDate()
  const [canteenId, setCanteenId] = useState(user?.role === 'admin' ? '' : String(user?.canteenId ?? ''))
  const cid = canteenId || String(canteens.data?.items[0]?.id ?? '')
  const [date, setDate] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const stalls = useStalls(cid)
  const products = useQuery({ queryKey: ['products', 'menu', cid], queryFn: () => api<Paged<ProductRow>>(`/admin/products${qs({ canteenId: cid, pageSize: 500 })}`), enabled: !!cid })
  const counts = useQuery({ queryKey: ['daily-menu', 'month', cid, month], queryFn: () => api<{ days: Record<string, number> }>(`/admin/daily-menu${qs({ canteenId: cid, month })}`), enabled: !!cid })
  const menu = useQuery({ queryKey: ['daily-menu', cid, date], queryFn: () => api<{ productIds: number[] }>(`/admin/daily-menu${qs({ canteenId: cid, date })}`), enabled: !!cid })
  useEffect(() => { if (menu.data) setPicked(new Set(menu.data.productIds)) }, [menu.data])

  const available = useMemo(() => (products.data?.items ?? []).filter((p) => p.active && p.approvalStatus !== 'rejected'), [products.data])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setError(null); setMsg(null)
    try { setMsg(await fn()); await qc.invalidateQueries({ queryKey: ['daily-menu'] }) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const saveDay = (d: string, ids: number[]) => put('/admin/daily-menu', { canteenId: Number(cid), date: d, productIds: ids })
  const save = () => run(async () => { await saveDay(date, [...picked]); return `Saved ${picked.size} items for ${date}.` })
  const copyYesterday = () => run(async () => {
    const y = await api<{ productIds: number[] }>(`/admin/daily-menu${qs({ canteenId: cid, date: addDays(date, -1) })}`)
    setPicked(new Set(y.productIds))
    return `Copied ${y.productIds.length} items from ${addDays(date, -1)}. Press Save to keep them.`
  })
  const nextWeek = () => run(async () => {
    for (let i = 1; i <= 7; i++) await saveDay(addDays(date, i), [...picked])
    return `Applied this selection to ${addDays(date, 1)} – ${addDays(date, 7)}.`
  })
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)) }

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
      <div className="card space-y-3 self-start">
        <CanteenSelect value={cid} onChange={setCanteenId} allLabel="" />
        <div className="flex items-center justify-between">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
          <span className="font-medium">{new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><ChevronRight size={18} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <div key={d} className="text-[var(--muted)]">{d}</div>)}
          {monthDays(month).map((d, i) => d ? (
            <button
              key={d}
              onClick={() => setDate(d)}
              aria-pressed={d === date}
              className={`rounded-md border p-1 ${d === date ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-transparent hover:bg-[var(--hover)]'} ${d === today ? 'font-semibold' : ''}`}
            >
              <div>{Number(d.slice(8))}</div>
              <div className={`text-[10px] ${counts.data?.days[d] ? 'text-[var(--good)]' : 'text-[var(--muted)]'}`}>{counts.data?.days[d] ?? '–'}</div>
            </button>
          ) : <div key={`x${i}`} />)}
        </div>
        <p className="text-xs text-[var(--muted)]">Number under each day = items on sale.</p>
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Menu for {new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })} · {picked.size} items</h2>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={busy} onClick={copyYesterday}>Copy from yesterday</button>
            <button className="btn" disabled={busy} onClick={nextWeek}>Apply to next 7 days</button>
            <button className="btn btn-primary" disabled={busy} onClick={save}>Save</button>
          </div>
        </div>
        {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        {stalls.data?.items.map((s) => {
          const items = available.filter((p) => p.stallId === s.id)
          return (
            <fieldset key={s.id}>
              <legend className="mb-2 flex items-center gap-3 text-sm font-medium">
                {s.name}
                <button className="link text-xs" onClick={() => setPicked((cur) => { const n = new Set(cur); const all = items.every((p) => n.has(p.id)); items.forEach((p) => (all ? n.delete(p.id) : n.add(p.id))); return n })}>toggle all</button>
              </legend>
              <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-[var(--hover)]">
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <span className="flex-1">{p.name}</span>
                    <span className="text-[var(--muted)] tabular-nums">{formatINR(p.price)}</span>
                  </label>
                ))}
                {items.length === 0 && <p className="text-sm text-[var(--muted)]">No published items.</p>}
              </div>
            </fieldset>
          )
        })}
      </div>
    </div>
  )
}
