import {
  flexRender, getCoreRowModel, useReactTable, type ColumnDef, type OnChangeFn, type RowSelectionState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { exportDataset, type ExportFormat } from '../lib/exportFile'
import { formatCount } from '../lib/format'
import type { Paged } from '../lib/types'
import { Empty } from './ui'

interface Props<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  data?: Paged<T>
  loading?: boolean
  error?: Error | null
  page?: number
  onPage?: (p: number) => void
  /** "column:asc" | "column:desc" — sorting happens on the server. */
  sort?: string
  onSort?: (s: string) => void
  onRowClick?: (row: T) => void
  getRowId?: (row: T) => string
  rowSelection?: RowSelectionState
  onRowSelectionChange?: OnChangeFn<RowSelectionState>
  canSelect?: (row: T) => boolean
  /** Server dataset for Export CSV / Excel with the current filters, all pages. */
  exportDataset?: string
  exportParams?: Record<string, string | number | null | undefined>
  toolbar?: ReactNode
  empty?: string
}

export function ExportButtons({ onExport }: { onExport: (f: ExportFormat) => Promise<void> }) {
  const [busy, setBusy] = useState<ExportFormat | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (f: ExportFormat) => {
    setBusy(f)
    setError(null)
    try { await onExport(f) } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }
  return (
    <div className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-[var(--danger)]">{error}</span>}
      <button className="btn" onClick={() => run('csv')} disabled={!!busy}><Download size={16} /> {busy === 'csv' ? 'Exporting…' : 'Export CSV'}</button>
      <button className="btn" onClick={() => run('xlsx')} disabled={!!busy}><FileSpreadsheet size={16} /> {busy === 'xlsx' ? 'Exporting…' : 'Export Excel'}</button>
    </div>
  )
}

export function DataTable<T>(p: Props<T>) {
  const table = useReactTable({
    data: p.data?.items ?? [],
    columns: p.columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    getRowId: p.getRowId,
    enableRowSelection: p.onRowSelectionChange ? (row) => p.canSelect?.(row.original) ?? true : false,
    state: { rowSelection: p.rowSelection ?? {} },
    onRowSelectionChange: p.onRowSelectionChange,
  })
  const [sortKey, sortDir] = (p.sort ?? '').split(':')
  const pages = p.data ? Math.max(1, Math.ceil(p.data.total / p.data.pageSize)) : 1
  const page = p.page ?? 1

  return (
    <div className="card p-0">
      {(p.toolbar || p.exportDataset) && (
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] p-3">
          <div className="flex flex-wrap items-end gap-3">{p.toolbar}</div>
          {p.exportDataset && <ExportButtons onExport={(f) => exportDataset(p.exportDataset!, p.exportParams ?? {}, f)} />}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const id = h.column.id
                  const sortable = !!p.onSort && h.column.columnDef.enableSorting !== false && id !== 'select' && id !== 'actions'
                  const active = sortKey === id
                  return (
                    <th key={h.id} aria-sort={active ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined}>
                      {sortable ? (
                        <button className="inline-flex items-center gap-1 hover:text-[var(--text)]" onClick={() => p.onSort!(active && sortDir === 'asc' ? `${id}:desc` : active && sortDir === 'desc' ? '' : `${id}:asc`)}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {active && (sortDir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className={p.onRowClick ? 'clickable' : undefined}
                onClick={p.onRowClick ? (e) => { if (!(e.target as HTMLElement).closest('button,input,a')) p.onRowClick!(row.original) } : undefined}
                onKeyDown={p.onRowClick ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) p.onRowClick!(row.original) } : undefined}
                tabIndex={p.onRowClick ? 0 : undefined}
              >
                {row.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.error && <p role="alert" className="p-4 text-sm text-[var(--danger)]">{p.error.message}</p>}
      {p.loading && !p.data && <Empty>Loading…</Empty>}
      {p.data && p.data.items.length === 0 && <Empty>{p.empty ?? 'Nothing matches these filters.'}</Empty>}
      {p.data && p.onPage && p.data.total > 0 && (
        <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-2 text-sm text-[var(--muted)]">
          <span>
            {formatCount((page - 1) * p.data.pageSize + 1)}–{formatCount(Math.min(page * p.data.pageSize, p.data.total))} of {formatCount(p.data.total)}
          </span>
          <div className="flex items-center gap-2">
            <button className="icon-btn" disabled={page <= 1} onClick={() => p.onPage!(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
            <span>Page {page} of {pages}</span>
            <button className="icon-btn" disabled={page >= pages} onClick={() => p.onPage!(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
          </div>
        </div>
      )}
    </div>
  )
}
