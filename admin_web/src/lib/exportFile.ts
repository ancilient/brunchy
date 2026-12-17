import { api, apiBlob, qs } from './api'
import { toCsv } from './csv'
import type { ColumnSpec } from './types'

type Params = Record<string, string | number | null | undefined>
export type ExportFormat = 'csv' | 'xlsx'

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fileName = (dataset: string, p: Params) => `brunchy_${dataset}_${p.from || 'all'}_${p.to || 'all'}`

async function saveXlsx(columns: ColumnSpec[], rows: Record<string, unknown>[], name: string) {
  const XLSX = await import('xlsx')
  const data = rows.map((r) => Object.fromEntries(columns.map((c) => [c.label, c.type === 'pct' && r[c.key] != null ? Number(r[c.key]) * 100 : r[c.key] ?? ''])))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data, { header: columns.map((c) => c.label) }), 'Data')
  XLSX.writeFile(wb, `${name}.xlsx`)
}

/** Server export of a dataset with the current filters, all pages (PRD 6.9). */
export async function exportDataset(dataset: string, params: Params, format: ExportFormat) {
  const name = fileName(dataset, params)
  if (format === 'csv') {
    save(await apiBlob(`/admin/exports/${dataset}${qs({ ...params, format: 'csv' })}`), `${name}.csv`)
  } else {
    // Rows as JSON keep numbers typed (and pickup codes like "042" as text) in the workbook.
    const { columns, rows } = await api<{ columns: ColumnSpec[]; rows: Record<string, unknown>[] }>(
      `/admin/exports/${dataset}${qs({ ...params, format: 'json' })}`,
    )
    await saveXlsx(columns, rows, name)
  }
}

/** Client-side "export this view" for small report tables. */
export async function exportRows(name: string, params: Params, columns: ColumnSpec[], rows: Record<string, unknown>[], format: ExportFormat) {
  const file = fileName(name, params)
  if (format === 'csv') save(new Blob([toCsv(columns, rows)], { type: 'text/csv;charset=utf-8' }), `${file}.csv`)
  else await saveXlsx(columns, rows, file)
}
