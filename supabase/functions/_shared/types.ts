/** Same shape as the frontend `Medicine` type (src/types). */
export interface MedicineDTO {
  id: string
  brandName: string
  genericName: string
  strength: string
  dosageForm: string
  manufacturer: string
  packSize: string
  pricePaisa: number | null
  unitsPerPack?: number | null
  source: 'oushodh' | 'catalog'
  verifiedAt: string | null
  cached?: boolean
  stale?: boolean
}

export interface SearchResult {
  results: MedicineDTO[]
  provider: 'oushodh' | 'catalog'
  notice?: string
}

/** A record as returned by an external provider, before it is stored in `medicines`. */
export interface ProviderMedicine {
  externalId: string
  brandName: string
  genericName: string
  strength: string
  dosageForm: string
  manufacturer: string
  packSize: string
  /** Price in taka, or null when the provider lists none. */
  mrp: number | null
  unitsPerPack: number | null
  verifiedAt: string | null
}

export interface MedicineProvider {
  name: 'oushodh'
  search(query: string): Promise<ProviderMedicine[]>
}

export interface CacheEntry {
  results: MedicineDTO[]
  fetchedAt: string
}

export interface Store {
  getCache(key: string): Promise<CacheEntry | null>
  putCache(key: string, results: MedicineDTO[]): Promise<void>
  /** Upsert provider rows into `medicines` and return them with our UUIDs. */
  upsertProviderMedicines(rows: ProviderMedicine[]): Promise<MedicineDTO[]>
  searchCatalog(query: string, limit: number): Promise<MedicineDTO[]>
}
