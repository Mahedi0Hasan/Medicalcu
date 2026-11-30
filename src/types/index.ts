/**
 * Where a price came from. Shown next to every price so users never mistake
 * demo or hand-typed numbers for verified market prices.
 *  - oushodh: live result from the Oushodh API via our Edge Function
 *  - catalog: a medicine stored in our own Supabase `medicines` table
 *  - manual:  typed in by the user on this device
 *  - demo:    fictional sample data, NOT real prices
 */
export type PriceSource = 'oushodh' | 'catalog' | 'manual' | 'demo'

export interface Medicine {
  id: string
  brandName: string
  genericName: string
  strength: string
  dosageForm: string
  manufacturer: string
  packSize: string
  /** Listed price per pack in paisa (1 ৳ = 100 paisa). null = price unknown. */
  pricePaisa: number | null
  source: PriceSource
  /** ISO date the price was last verified/updated by its source. */
  verifiedAt: string | null
  /** True when served from cache rather than a fresh provider call. */
  cached?: boolean
  /** True when the cached entry is older than the freshness window. */
  stale?: boolean
}

export interface BillItem {
  id: string
  medicineId: string | null
  name: string
  genericName?: string
  strength: string
  packSize: string
  /** Price per pack in paisa. */
  unitPricePaisa: number
  quantity: number
  source: PriceSource
}

export interface BillTotals {
  subtotalPaisa: number
  discountPercent: number
  discountAmountPaisa: number
  finalAmountPaisa: number
}

export interface Bill extends BillTotals {
  id: string
  userId: string | null
  customerName?: string
  items: BillItem[]
  createdAt: string
  /** true once the bill is stored in Supabase. */
  synced: boolean
}

export type Lang = 'en' | 'bn'

export interface SearchResponse {
  results: Medicine[]
  /** Which backend actually answered. */
  provider: 'oushodh' | 'catalog' | 'local'
  /** Human-readable notice (e.g. "provider not configured", "served from cache"). */
  notice?: string
}
