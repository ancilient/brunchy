import { useSearchParams } from 'react-router'

/**
 * Filter state kept in the URL so views can be linked (e.g. audit history of one bill).
 * Changing any filter resets the page to 1.
 */
export function useUrlState<K extends string>(defaults: Record<K, string>) {
  const [sp, setSp] = useSearchParams()
  const values = Object.fromEntries(
    (Object.keys(defaults) as K[]).map((k) => [k, sp.get(k) ?? defaults[k]]),
  ) as Record<K, string>
  const set = (patch: Partial<Record<K | 'page' | 'sort', string | null>>) =>
    setSp((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch) as [string, string | null][]) {
        if (v === '' || v == null) next.delete(k)
        else next.set(k, v)
      }
      if (!('page' in patch)) next.delete('page')
      return next
    }, { replace: true })
  const page = Number(sp.get('page') ?? 1)
  const sort = sp.get('sort') ?? ''
  return { values, set, page, sort }
}
