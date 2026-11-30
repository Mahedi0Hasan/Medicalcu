/**
 * Oushodh API adapter (https://oushodh.dev). Endpoints and fields follow the
 * official SDK (github.com/oushodh/oushodh-js, MIT):
 *   GET /v1/medicines/search?q=&limit=  → { items: Medicine[], total }
 *   Authorization: Bearer oush_…
 * Medicine.prices = { currency, unit: {amount}, strip: {amount, units}, packs: [{amount, units, label}], sizes }
 * Amounts are in taka. The key lives only in the Edge Function secret OUSHODH_API_KEY.
 */
import { fetchWithRetry, type RetryOptions } from './http.ts'
import type { MedicineProvider, ProviderMedicine } from './types.ts'

export const DEFAULT_BASE_URL = 'https://api.oushodh.dev'

export interface OushodhConfig {
  apiKey: string
  baseUrl: string
}

export function readOushodhConfig(env: (k: string) => string | undefined): OushodhConfig | null {
  const apiKey = env('OUSHODH_API_KEY')?.trim()
  if (!apiKey) return null
  return { apiKey, baseUrl: (env('OUSHODH_BASE_URL') || DEFAULT_BASE_URL).replace(/\/+$/, '') }
}

interface Amount { amount?: unknown; units?: unknown; label?: unknown }
interface ApiMedicine {
  uuid?: unknown; id?: unknown; brand?: unknown; product_name?: unknown; generic_name?: unknown; strength?: unknown
  dosage_form?: unknown; manufacturer?: unknown; size?: unknown; last_updated?: unknown
  prices?: { currency?: unknown; unit?: Amount | null; strip?: Amount | null; packs?: Amount[] | null } | null
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1_000_000 ? Math.round(v * 100) / 100 : null)
const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 5000 ? v : null)

/**
 * Pick the price to show as "one pack", preferring one with a known unit count:
 * a listed pack → a strip → a single unit. Only BDT prices are accepted.
 */
export function pickPrice(p: ApiMedicine['prices']): { mrp: number; units: number | null; label: string } | null {
  if (!p || (p.currency !== undefined && p.currency !== 'BDT')) return null
  for (const pack of Array.isArray(p.packs) ? p.packs : []) {
    const mrp = money(pack?.amount), units = count(pack?.units)
    if (mrp !== null && units !== null) return { mrp, units, label: text(pack.label) || `${units}'s pack` }
  }
  const strip = p.strip
  if (strip && money(strip.amount) !== null) {
    const units = count(strip.units)
    return { mrp: money(strip.amount)!, units, label: units ? `${units}'s strip` : 'strip' }
  }
  const firstPack = Array.isArray(p.packs) ? p.packs.find((x) => money(x?.amount) !== null) : undefined
  if (firstPack) return { mrp: money(firstPack.amount)!, units: null, label: text(firstPack.label) }
  if (p.unit && money(p.unit.amount) !== null) return { mrp: money(p.unit.amount)!, units: 1, label: '1 unit' }
  return null
}

/** Map + validate one API medicine. Returns null when required data is missing. */
export function mapRecord(raw: unknown): ProviderMedicine | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as ApiMedicine
  const externalId = text(m.uuid) || text(m.id)
  const brandName = text(m.brand) || text(m.product_name)
  if (!externalId || !brandName || brandName.length > 200) return null
  const price = pickPrice(m.prices)
  const updated = text(m.last_updated)
  return {
    externalId, brandName,
    genericName: text(m.generic_name),
    strength: text(m.strength),
    dosageForm: text(m.dosage_form),
    manufacturer: text(m.manufacturer),
    packSize: price?.label || text(m.size),
    mrp: price?.mrp ?? null,
    unitsPerPack: price?.units ?? null,
    verifiedAt: updated && !Number.isNaN(Date.parse(updated)) ? new Date(updated).toISOString() : null,
  }
}

export function createOushodhProvider(cfg: OushodhConfig, retry: RetryOptions = {}): MedicineProvider {
  return {
    name: 'oushodh',
    async search(query) {
      const url = new URL(`${cfg.baseUrl}/v1/medicines/search`)
      url.searchParams.set('q', query)
      url.searchParams.set('limit', '30')
      const res = await fetchWithRetry(
        url.toString(),
        { headers: { Accept: 'application/json', Authorization: `Bearer ${cfg.apiKey}`, 'User-Agent': 'medicine-calculator-bd' } },
        retry,
      )
      const body = (await res.json()) as { items?: unknown }
      if (!Array.isArray(body?.items)) throw new Error('Unexpected Oushodh response: items is not an array')
      return body.items.map(mapRecord).filter((r): r is ProviderMedicine => r !== null)
    },
  }
}
