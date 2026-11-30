import { UpstreamError } from './http.ts'
import type { MedicineDTO, MedicineProvider, SearchResult, Store } from './types.ts'

export const CACHE_FRESH_MS = 6 * 60 * 60 * 1000 // 6 hours: serve from cache without calling the provider
export const CACHE_MAX_STALE_MS = 7 * 24 * 60 * 60 * 1000 // a week: last-resort fallback, flagged stale

export function normalizeQuery(q: unknown): string | null {
  if (typeof q !== 'string') return null
  const n = q.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
  if (n.length < 2 || n.length > 100) return null
  return n
}

const mark = (rows: MedicineDTO[], flags: Pick<MedicineDTO, 'cached' | 'stale'>) => rows.map((r) => ({ ...r, ...flags }))

/**
 * Search order:
 *  1. fresh cache  → 2. live provider (then cache) → 3. stale cache (flagged)
 *  → 4. Supabase catalogue. Errors never leak provider details or keys.
 */
export async function searchMedicines(
  query: string,
  deps: { store: Store; provider: MedicineProvider | null; now?: () => number; log?: (...a: unknown[]) => void },
): Promise<SearchResult> {
  const now = deps.now ?? Date.now
  const log = deps.log ?? (() => {})
  const key = `oushodh:${query}`

  if (deps.provider) {
    const cached = await deps.store.getCache(key).catch(() => null)
    const age = cached ? now() - Date.parse(cached.fetchedAt) : Infinity
    if (cached && age < CACHE_FRESH_MS) {
      return { results: mark(cached.results, { cached: true, stale: false }), provider: 'oushodh', notice: 'cached' }
    }
    try {
      const rows = await deps.provider.search(query)
      const results = await deps.store.upsertProviderMedicines(rows)
      await deps.store.putCache(key, results).catch((e) => log('cache write failed', e))
      return { results, provider: 'oushodh' }
    } catch (e) {
      const status = e instanceof UpstreamError ? e.status : 0
      log('provider search failed', status, e instanceof Error ? e.message : e)
      if (cached && age < CACHE_MAX_STALE_MS) {
        return {
          results: mark(cached.results, { cached: true, stale: true }),
          provider: 'oushodh',
          notice: status === 429 ? 'rate_limited_served_stale' : 'provider_error_served_stale',
        }
      }
      const catalog = await deps.store.searchCatalog(query, 30)
      return { results: catalog, provider: 'catalog', notice: status === 429 ? 'rate_limited' : 'provider_error' }
    }
  }

  const catalog = await deps.store.searchCatalog(query, 30)
  return { results: catalog, provider: 'catalog', notice: 'provider_not_configured' }
}
