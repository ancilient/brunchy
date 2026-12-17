import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, qs } from '../lib/api'
import type { Canteen, Paged, Stall } from '../lib/types'

export function useCanteens() {
  return useQuery({ queryKey: ['canteens'], queryFn: () => api<Paged<Canteen>>('/admin/canteens') })
}

export function useStalls(canteenId?: string | number | null) {
  return useQuery({ queryKey: ['stalls', canteenId ?? ''], queryFn: () => api<Paged<Stall>>(`/admin/stalls${qs({ canteenId })}`) })
}

/** Canteen picker; hidden for managers, whose canteen is fixed by the server. */
export function CanteenSelect({ value, onChange, allLabel = 'All canteens' }: { value: string; onChange: (v: string) => void; allLabel?: string }) {
  const { user } = useAuth()
  const canteens = useCanteens()
  if (user?.role !== 'admin') return null
  return (
    <label className="field">
      <span>Canteen</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {allLabel && <option value="">{allLabel}</option>}
        {canteens.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  )
}

export function StallSelect({ canteenId, value, onChange }: { canteenId: string; value: string; onChange: (v: string) => void }) {
  const stalls = useStalls(canteenId)
  return (
    <label className="field">
      <span>Stall</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All stalls</option>
        {stalls.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
  )
}

export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  return (
    <>
      <label className="field"><span>From</span><input type="date" value={from} max={to || undefined} onChange={(e) => onChange(e.target.value, to)} /></label>
      <label className="field"><span>To</span><input type="date" value={to} min={from || undefined} onChange={(e) => onChange(from, e.target.value)} /></label>
    </>
  )
}

export function Select({ label, value, onChange, options, allLabel = 'All' }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; allLabel?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

/** Search box that updates the filter 300 ms after typing stops. */
export function SearchBox({ value, onChange, placeholder, label = 'Search' }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const [text, setText] = useState(value)
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => setText(value), [value])
  useEffect(() => {
    if (text === value) return
    const t = setTimeout(() => latest.current(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text, value])
  return (
    <label className="field min-w-64">
      <span>{label}</span>
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="w-full pl-7!" />
      </div>
    </label>
  )
}
