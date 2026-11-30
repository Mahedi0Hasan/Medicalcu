/**
 * Oushodh provider adapter.
 *
 * IMPORTANT: the Oushodh API documentation (https://oushodh.dev/docs) could not
 * be read while this was built: the build environment's network blocked the
 * host. So this adapter hard-codes NO endpoint, auth scheme or response field.
 * Everything comes from Edge Function secrets, which must be copied from the
 * official docs / developer portal (https://app.oushodh.dev/):
 *
 *   OUSHODH_API_KEY        the key (never sent to the browser)
 *   OUSHODH_BASE_URL       e.g. the API origin shown in the docs
 *   OUSHODH_SEARCH_PATH    search endpoint path; "{q}" is replaced by the URL-encoded query,
 *                          or the query is appended as OUSHODH_QUERY_PARAM
 *   OUSHODH_QUERY_PARAM    name of the search query parameter (if not using {q})
 *   OUSHODH_AUTH_HEADER    header that carries the key (as documented)
 *   OUSHODH_AUTH_PREFIX    optional prefix before the key, e.g. "Bearer"
 *   OUSHODH_FIELD_MAP      JSON mapping our fields → dotted paths in the provider's JSON, e.g.
 *                          {"results":"data","externalId":"id","brandName":"…","genericName":"…",
 *                           "strength":"…","dosageForm":"…","manufacturer":"…","packSize":"…",
 *                           "price":"…","updatedAt":"…"}
 *   OUSHODH_PRICE_UNIT     "taka" (default) or "paisa": the unit of the mapped price field
 *
 * Until all required values are set, the provider is disabled and the search
 * falls back to the Supabase catalogue. No guessed request is ever sent.
 */
import { fetchWithRetry, type RetryOptions } from './http.ts'
import type { MedicineProvider, ProviderMedicine } from './types.ts'

export interface OushodhConfig {
  apiKey: string
  baseUrl: string
  searchPath: string
  queryParam?: string
  authHeader: string
  authPrefix?: string
  fieldMap: FieldMap
  priceUnit: 'taka' | 'paisa'
}

export interface FieldMap {
  results?: string
  externalId: string
  brandName: string
  genericName?: string
  strength?: string
  dosageForm?: string
  manufacturer?: string
  packSize?: string
  price?: string
  updatedAt?: string
}

export function readOushodhConfig(env: (k: string) => string | undefined): OushodhConfig | null {
  const apiKey = env('OUSHODH_API_KEY')
  const baseUrl = env('OUSHODH_BASE_URL')
  const searchPath = env('OUSHODH_SEARCH_PATH')
  const authHeader = env('OUSHODH_AUTH_HEADER')
  const rawMap = env('OUSHODH_FIELD_MAP')
  const queryParam = env('OUSHODH_QUERY_PARAM')
  if (!apiKey || !baseUrl || !searchPath || !authHeader || !rawMap) return null
  if (!searchPath.includes('{q}') && !queryParam) return null
  let fieldMap: FieldMap
  try {
    fieldMap = JSON.parse(rawMap)
  } catch {
    return null
  }
  if (!fieldMap?.externalId || !fieldMap?.brandName) return null
  return {
    apiKey, baseUrl: baseUrl.replace(/\/+$/, ''), searchPath, queryParam, authHeader,
    authPrefix: env('OUSHODH_AUTH_PREFIX') || undefined,
    fieldMap,
    priceUnit: env('OUSHODH_PRICE_UNIT') === 'paisa' ? 'paisa' : 'taka',
  }
}

export function getPath(obj: unknown, path: string | undefined): unknown {
  if (!path) return undefined
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/** Map + validate one provider record. Returns null when required data is missing or malformed. */
export function mapRecord(raw: unknown, cfg: Pick<OushodhConfig, 'fieldMap' | 'priceUnit'>): ProviderMedicine | null {
  const m = cfg.fieldMap
  const externalId = text(getPath(raw, m.externalId))
  const brandName = text(getPath(raw, m.brandName))
  if (!externalId || !brandName || brandName.length > 200) return null
  let mrp: number | null = null
  const p = getPath(raw, m.price)
  if (p !== undefined && p !== null && p !== '') {
    const n = typeof p === 'number' ? p : Number(String(p).replace(/[^\d.]/g, ''))
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000 * (cfg.priceUnit === 'paisa' ? 100 : 1)) return null
    mrp = cfg.priceUnit === 'paisa' ? Math.round(n) / 100 : Math.round(n * 100) / 100
  }
  const updated = text(getPath(raw, m.updatedAt))
  return {
    externalId, brandName, mrp,
    genericName: text(getPath(raw, m.genericName)),
    strength: text(getPath(raw, m.strength)),
    dosageForm: text(getPath(raw, m.dosageForm)),
    manufacturer: text(getPath(raw, m.manufacturer)),
    packSize: text(getPath(raw, m.packSize)),
    verifiedAt: updated && !Number.isNaN(Date.parse(updated)) ? new Date(updated).toISOString() : null,
  }
}

export function buildSearchUrl(cfg: OushodhConfig, query: string): string {
  const path = cfg.searchPath.includes('{q}') ? cfg.searchPath.replace('{q}', encodeURIComponent(query)) : cfg.searchPath
  const url = new URL(cfg.baseUrl + (path.startsWith('/') ? path : `/${path}`))
  if (!cfg.searchPath.includes('{q}') && cfg.queryParam) url.searchParams.set(cfg.queryParam, query)
  return url.toString()
}

export function createOushodhProvider(cfg: OushodhConfig, retry: RetryOptions = {}): MedicineProvider {
  return {
    name: 'oushodh',
    async search(query) {
      const res = await fetchWithRetry(
        buildSearchUrl(cfg, query),
        { headers: { Accept: 'application/json', [cfg.authHeader]: cfg.authPrefix ? `${cfg.authPrefix} ${cfg.apiKey}` : cfg.apiKey } },
        retry,
      )
      const body: unknown = await res.json()
      const list = cfg.fieldMap.results ? getPath(body, cfg.fieldMap.results) : body
      if (!Array.isArray(list)) throw new Error('Unexpected provider response: results is not an array')
      return list.slice(0, 50).map((r) => mapRecord(r, cfg)).filter((r): r is ProviderMedicine => r !== null)
    },
  }
}
