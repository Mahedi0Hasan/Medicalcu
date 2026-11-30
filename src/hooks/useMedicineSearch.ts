import { useEffect, useState } from 'react'
import { MIN_QUERY_LENGTH, searchMedicines, type CombinedSearchResult } from '../services/medicineApi'
import { useDebounce } from './useDebounce'

export function useMedicineSearch(query: string, includeDemo: boolean, refreshKey = 0) {
  const debounced = useDebounce(query.trim(), 300)
  const [state, setState] = useState<{ loading: boolean; data: CombinedSearchResult | null }>({ loading: false, data: null })

  useEffect(() => {
    if (debounced.length < MIN_QUERY_LENGTH) {
      setState({ loading: false, data: null })
      return
    }
    const ctrl = new AbortController()
    setState((s) => ({ ...s, loading: true }))
    searchMedicines(debounced, { includeDemo, signal: ctrl.signal })
      .then((data) => !ctrl.signal.aborted && setState({ loading: false, data }))
      .catch(() => !ctrl.signal.aborted && setState({ loading: false, data: null }))
    return () => ctrl.abort()
  }, [debounced, includeDemo, refreshKey])

  return { ...state, pending: query.trim() !== debounced }
}
