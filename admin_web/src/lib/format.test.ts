import { expect, test } from 'vitest'
import { addDays, delta, formatDuration, formatINR, formatIST, istDate, istHour, istStamp, istToUtc } from './format'

test('formatINR uses en-IN grouping and 2 decimals', () => {
  expect(formatINR(1234.5)).toBe('₹1,234.50')
  expect(formatINR(123456.789)).toBe('₹1,23,456.79')
})

test('istDate rolls over at IST midnight, not UTC', () => {
  // 18:31 UTC = 00:01 IST next day
  expect(istDate(new Date('2026-11-17T18:31:00Z'))).toBe('2026-11-18')
  expect(istDate(new Date('2026-11-17T18:29:00Z'))).toBe('2026-11-17')
})

test('IST conversions', () => {
  expect(formatIST('2026-11-18T08:35:00Z')).toContain('14:05')
  expect(istHour('2026-11-18T08:35:00Z')).toBe(14)
  expect(istStamp('2026-11-18T08:35:09Z')).toBe('2026-11-18 14:05:09')
  expect(new Date(istToUtc('2026-11-18', 14, 5)).toISOString()).toBe('2026-11-18T08:35:00.000Z')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
})

test('formatDuration', () => {
  expect(formatDuration(45)).toBe('45s')
  expect(formatDuration(200)).toBe('3m')
  expect(formatDuration(4800)).toBe('1h 20m')
})

test('delta handles zero baseline', () => {
  expect(delta(10, 0)).toBeNull()
  expect(delta(110, 100)).toBeCloseTo(0.1)
})
