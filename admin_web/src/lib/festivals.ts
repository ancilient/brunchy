// Festival themes that are built into the student app. The app picks the look from the saved theme's name, so a
// theme only belongs here once the app has its decorations. Add the next festival (Pongal, Diwali…) as one more entry.

import { istDate, istToUtc } from './format'
import type { FestivalTheme } from './types'

export interface FestivalDef {
  key: string
  /** Saved as festivalTheme.name. The app matches on it (e.g. a name containing "Christmas"). */
  name: string
  description: string
  emoji: string
  /** Honey accent sent with the theme. The app keeps its own palette and ignores it. */
  primaryColor: string
  matches(savedName: string): boolean
  /** Usual dates as IST month-day (MM-DD), start at 00:00 and end at 23:59. */
  usual: { start: string; end: string }
}

export const FESTIVALS: FestivalDef[] = [
  {
    key: 'christmas',
    name: 'Christmas',
    description: 'Santa, tree, lights and the countdown on Home',
    emoji: '🎄',
    primaryColor: '#F6C343',
    matches: (n) => /christmas/i.test(n),
    usual: { start: '12-16', end: '12-30' },
  },
]

/** The usual dates for this year, or next year once this year's have passed. */
export function usualDates(f: FestivalDef, now = Date.now()): { startAt: string; endAt: string } {
  let year = Number(istDate(now).slice(0, 4))
  const end = (y: number) => istToUtc(`${y}-${f.usual.end}`, 23, 59)
  if (end(year) < now) year += 1
  return { startAt: new Date(istToUtc(`${year}-${f.usual.start}`)).toISOString(), endAt: new Date(end(year)).toISOString() }
}

export type ThemeStatus = 'live' | 'scheduled' | 'ended' | 'off'

/** What the apps do with the saved theme right now (GET /app-config sends it only while live). */
export function themeStatus(t: FestivalTheme, now = Date.now()): ThemeStatus {
  if (!t.enabled) return 'off'
  if (t.startAt && Date.parse(t.startAt) > now) return 'scheduled'
  if (t.endAt && Date.parse(t.endAt) <= now) return 'ended'
  return 'live'
}
