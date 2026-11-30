/**
 * Offline medicine catalogue built from the open "medicinedb" dataset
 * (github.com/WSAyan/medicinedb, MIT licence, last updated 2021-09-29) by
 * scripts/import-medicinedb.mjs. Prices are the dataset's listed MRPs and are
 * flagged `stale` because they may have changed since.
 */
import type { Medicine } from '../types'
import { hasBangla, skeleton, transliterate } from '../utils/phonetic'

export const CATALOG_URL = '/data/medicines-catalog.json'

type Row = [number, string, number, number, string, string, number | null, string, (number | null)?]
interface CatalogFile {
  meta: { name: string; url: string; license: string; updatedAt: string; count: number }
  generics: string[]
  manufacturers: string[]
  rows: Row[]
}

export interface Catalog {
  meta: CatalogFile['meta']
  medicines: Medicine[]
  /** Lower-cased search text per medicine (same order as `medicines`). */
  hay: string[]
  /** Consonant skeletons of brand and generic names, for Bangla and typo-tolerant search. */
  brandSk: string[]
  genericSk: string[]
}

export function buildCatalog(file: CatalogFile): Catalog {
  if (!file?.meta || !Array.isArray(file.rows) || !Array.isArray(file.generics) || !Array.isArray(file.manufacturers)) {
    throw new Error('Invalid catalogue file')
  }
  const verifiedAt = new Date(`${file.meta.updatedAt}T00:00:00Z`).toISOString()
  const medicines: Medicine[] = []
  const hay: string[] = []
  const brandSk: string[] = []
  const genericSk: string[] = []
  for (const r of file.rows) {
    if (!Array.isArray(r) || r.length < 8 || typeof r[1] !== 'string') continue
    const [id, brandName, g, c, dosageForm, strength, price, packSize, units] = r
    const m: Medicine = {
      id: `mdb-${id}`,
      brandName,
      genericName: file.generics[g] ?? '',
      manufacturer: file.manufacturers[c] ?? '',
      dosageForm, strength, packSize,
      pricePaisa: typeof price === 'number' && Number.isInteger(price) && price > 0 ? price : null,
      unitsPerPack: typeof units === 'number' && Number.isInteger(units) && units > 0 ? units : null,
      source: 'catalog',
      verifiedAt,
      stale: true,
    }
    medicines.push(m)
    hay.push(`${brandName} ${m.genericName} ${strength} ${m.manufacturer} ${dosageForm}`.toLowerCase().replace(/\s+/g, ' '))
    brandSk.push(skeleton(brandName))
    genericSk.push(skeleton(m.genericName))
  }
  return { meta: file.meta, medicines, hay, brandSk, genericSk }
}

let pending: Promise<Catalog> | null = null

export function loadCatalog(fetchImpl: typeof fetch = fetch): Promise<Catalog> {
  pending ??= fetchImpl(CATALOG_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`catalogue HTTP ${r.status}`)
      return r.json()
    })
    .then(buildCatalog)
    .catch((e) => {
      pending = null // allow a retry next time
      throw e
    })
  return pending
}

/** Test hook. */
export function resetCatalogCache() {
  pending = null
}

export interface CatalogHits {
  items: Medicine[]
  /** All matches, before the display limit. */
  total: number
}

/**
 * 1. Exact: every query token appears in brand, generic, strength, manufacturer or form.
 * 2. Tolerant (for Bangla queries, or when few exact hits): the first word's consonant
 *    skeleton is a prefix of the brand/generic skeleton ("নাপা", "secloo" → Napa, Seclo);
 *    the other words (e.g. "500") must still appear.
 * Ranked: exact brand → brand prefix → generic prefix → other exact → tolerant.
 */
export function searchCatalogHits(cat: Catalog, query: string, limit = 40): CatalogHits {
  const latin = (hasBangla(query) ? transliterate(query) : query).toLowerCase().replace(/\s+/g, ' ').trim()
  const tokens = latin.split(' ').filter(Boolean)
  if (!tokens.length) return { items: [], total: 0 }
  const hits: { i: number; rank: number }[] = []
  const seen = new Set<number>()
  const matchTok = (h: string, t: string) => h.includes(t) || h.replace(/\s/g, '').includes(t)
  for (let i = 0; i < cat.hay.length; i++) {
    const h = cat.hay[i]
    if (!tokens.every((t) => matchTok(h, t))) continue
    const m = cat.medicines[i]
    const brand = m.brandName.toLowerCase()
    const rank = brand === latin ? 0 : brand.startsWith(latin) ? 1 : brand.startsWith(tokens[0]) ? 2 : m.genericName.toLowerCase().startsWith(tokens[0]) ? 3 : 4
    hits.push({ i, rank })
    seen.add(i)
  }
  const sk = skeleton(tokens[0])
  if ((hasBangla(query) || hits.length < 10) && sk.length >= 2) {
    const rest = tokens.slice(1)
    for (let i = 0; i < cat.hay.length; i++) {
      if (seen.has(i)) continue
      if (!(cat.brandSk[i].startsWith(sk) || cat.genericSk[i].startsWith(sk))) continue
      if (!rest.every((t) => matchTok(cat.hay[i], t))) continue
      // Closest sound first: identical skeleton → brand prefix → generic prefix.
      hits.push({ i, rank: cat.brandSk[i] === sk ? 5 : cat.brandSk[i].startsWith(sk) ? 6 : 7 })
    }
  }
  hits.sort((a, b) => {
    const ma = cat.medicines[a.i], mb = cat.medicines[b.i]
    const extra = a.rank >= 6 ? cat.brandSk[a.i].length - cat.brandSk[b.i].length : 0
    return a.rank - b.rank || extra || ma.brandName.localeCompare(mb.brandName) || (ma.pricePaisa === null ? 1 : 0) - (mb.pricePaisa === null ? 1 : 0)
  })
  return { items: hits.slice(0, limit).map((h) => cat.medicines[h.i]), total: hits.length }
}

export function searchCatalog(cat: Catalog, query: string, limit = 40): Medicine[] {
  return searchCatalogHits(cat, query, limit).items
}

export async function searchCatalogDataset(query: string): Promise<CatalogHits> {
  return searchCatalogHits(await loadCatalog(), query)
}

/**
 * Warm the catalogue (and the offline cache) in the background, but only on a good,
 * non-metered-looking connection — never on 2G/3G or with Data Saver on.
 */
export function prefetchCatalogWhenIdle(): void {
  if (typeof window === 'undefined' || !navigator.onLine) return
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (conn?.saveData || (conn?.effectiveType && conn.effectiveType !== '4g')) return
  const run = () => void loadCatalog().catch(() => {})
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  if (ric) ric(run, { timeout: 8000 })
  else window.setTimeout(run, 4000)
}
