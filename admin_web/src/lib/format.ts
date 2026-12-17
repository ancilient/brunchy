// All dates shown in the dashboard are IST (Asia/Kolkata); the API sends ISO-8601 UTC.
// India has no DST, so IST is always UTC+05:30 and plain arithmetic is exact.
const TZ = 'Asia/Kolkata'
export const IST_OFFSET_MS = 330 * 60_000

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 })

export function formatINR(amount: number): string {
  return inr.format(amount)
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-IN')
}

export function formatPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`
}

const toDate = (d: Date | string | number) => (d instanceof Date ? d : new Date(d))
const shifted = (d: Date | string | number) => new Date(toDate(d).getTime() + IST_OFFSET_MS)

/** YYYY-MM-DD of the given instant in IST. */
export function istDate(d: Date | string | number = new Date()): string {
  return shifted(d).toISOString().slice(0, 10)
}

/** Hour 0–23 of the instant in IST. */
export function istHour(d: Date | string | number): number {
  return shifted(d).getUTCHours()
}

/** Weekday 0 (Sun)–6 (Sat) of the instant in IST. */
export function istWeekday(d: Date | string | number): number {
  return shifted(d).getUTCDay()
}

/** UTC epoch ms of an IST wall-clock time on an IST date. */
export function istToUtc(date: string, hour = 0, minute = 0): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d, hour, minute) - IST_OFFSET_MS
}

/** Shift a YYYY-MM-DD date by whole days. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** "YYYY-MM-DD HH:mm:ss" in IST (export format, PRD 6.9). */
export function istStamp(iso: string): string {
  return shifted(iso).toISOString().slice(0, 19).replace('T', ' ')
}

/** "18 Nov 2026, 14:05" in IST. */
export function formatIST(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso))
}

/** "14:05" in IST. */
export function formatISTTime(iso: string): string {
  return shifted(iso).toISOString().slice(11, 16)
}

/** Human duration from seconds: "45s", "3m", "1h 20m". */
export function formatDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)}s`
  const m = Math.floor(sec / 60)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

/** Relative change vs a baseline; null when baseline is 0. */
export function delta(current: number, baseline: number): number | null {
  return baseline === 0 ? null : (current - baseline) / baseline
}

export const round2 = (n: number) => Math.round(n * 100) / 100
