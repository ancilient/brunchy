import { expect, test } from 'vitest'
import { toCsv } from './csv'

test('CSV has BOM, IST stamps, 2-decimal money and escapes', () => {
  const csv = toCsv(
    [{ key: 'name', label: 'Name' }, { key: 'amt', label: 'Amount', type: 'money' }, { key: 'at', label: 'At', type: 'datetime' }],
    [{ name: 'Priya, "P"', amt: 5, at: '2026-11-18T08:35:00Z' }, { name: 'தமிழ்', amt: null, at: null }],
  )
  expect(csv.startsWith('﻿Name,Amount,At\r\n')).toBe(true)
  expect(csv).toContain('"Priya, ""P""",5.00,2026-11-18 14:05:00\r\n')
  expect(csv).toContain('தமிழ்,,\r\n')
})
