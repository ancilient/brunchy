// CSV rules from PRD 6.9: UTF-8 with BOM, IST "YYYY-MM-DD HH:mm:ss", money with 2 decimals
// and no currency symbol. The backend export endpoint must follow the same rules; this copy
// is used for client-side report exports.
import { istStamp } from './format'
import type { ColumnSpec } from './types'

export function cell(value: unknown, type: ColumnSpec['type']): string | number {
  if (value == null || value === '') return ''
  switch (type) {
    case 'money': return Number(value).toFixed(2)
    case 'pct': return (Number(value) * 100).toFixed(1)
    case 'datetime': return istStamp(String(value))
    case 'duration': return Math.round(Number(value))
    default: return typeof value === 'object' ? JSON.stringify(value) : (value as string | number)
  }
}

const quote = (v: string | number) => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(columns: ColumnSpec[], rows: Record<string, unknown>[]): string {
  const lines = [columns.map((c) => quote(c.label)).join(',')]
  for (const r of rows) lines.push(columns.map((c) => quote(cell(r[c.key], c.type))).join(','))
  return '﻿' + lines.join('\r\n') + '\r\n'
}
