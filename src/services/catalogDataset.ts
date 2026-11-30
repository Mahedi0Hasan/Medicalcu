/**
 * Offline medicine catalogue built from the open "medicinedb" dataset
 * (github.com/WSAyan/medicinedb, MIT licence, last updated 2021-09-29) by
 * scripts/import-medicinedb.mjs. Prices are the dataset's listed MRPs and are
 * flagged `stale` because they may have changed since.
 */
import type { Medicine } from '../types'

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
}

export function buildCatalog(file: CatalogFile): Catalog {
  if (!file?.meta || !Array.isArray(file.rows) || !Array.isArray(file.generics) || !Array.isArray(file.manufacturers)) {
    throw new Error('Invalid catalogue file')
  }
  const verifiedAt = new Date(`${file.meta.updatedAt}T00:00:00Z`).toISOString()
  const medicines: Medicine[] = []
  const hay: string[] = []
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
  }
  return { meta: file.meta, medicines, hay }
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

/**
 * Every query token must appear in brand, generic, strength, manufacturer or
 * form. Results ranked: exact brand → brand prefix → generic prefix → other.
 */
export function searchCatalog(cat: Catalog, query: string, limit = 40): Medicine[] {
  const q = query.toLowerCase().replace(/\s+/g, ' ').trim()
  const tokens = q.split(' ').filter(Boolean)
  if (!tokens.length) return []
  const hits: { m: Medicine; rank: number }[] = []
  for (let i = 0; i < cat.hay.length; i++) {
    const h = cat.hay[i]
    if (!tokens.every((t) => h.includes(t) || h.replace(/\s/g, '').includes(t))) continue
    const m = cat.medicines[i]
    const brand = m.brandName.toLowerCase()
    const rank = brand === q ? 0 : brand.startsWith(q) ? 1 : brand.startsWith(tokens[0]) ? 2 : m.genericName.toLowerCase().startsWith(tokens[0]) ? 3 : 4
    hits.push({ m, rank })
  }
  hits.sort((a, b) => a.rank - b.rank || a.m.brandName.localeCompare(b.m.brandName) || (a.m.pricePaisa === null ? 1 : 0) - (b.m.pricePaisa === null ? 1 : 0))
  return hits.slice(0, limit).map((h) => h.m)
}

export async function searchCatalogDataset(query: string): Promise<Medicine[]> {
  return searchCatalog(await loadCatalog(), query)
}
