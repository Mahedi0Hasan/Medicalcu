import { useEffect, useState } from 'react'
import { MIN_QUERY_LENGTH, searchMedicines, type CombinedSearchResult } from '../services/medicineApi'
import { useDebounce } from './useDebounce'

export function useMedicineSearch(query: string, includeDemo: boolean, refreshKey = 0) {
  const debounced = useDebounce(query.trim(), 300)
  const key = `${debounced}\u0000${includeDemo}\u0000${refreshKey}`
  // Each answer remembers which search it belongs to, so stale answers are never shown.
  const [answer, setAnswer] = useState<{ key: string; data: CombinedSearchResult | null } | null>(null)
  const active = debounced.length >= MIN_QUERY_LENGTH

  useEffect(() => {
    if (!active) return
    const ctrl = new AbortController()
    searchMedicines(debounced, { includeDemo, signal: ctrl.signal })
      .then((data) => !ctrl.signal.aborted && setAnswer({ key, data }))
      .catch(() => !ctrl.signal.aborted && setAnswer({ key, data: null }))
    return () => ctrl.abort()
  }, [active, debounced, includeDemo, key])

  const current = active && answer?.key === key ? answer.data : null
  // Keep showing the previous results while the next ones load (no flicker).
  const data = active ? (current ?? (answer?.data ?? null)) : null
  return { data, loading: active && answer?.key !== key, pending: query.trim() !== debounced }
}
