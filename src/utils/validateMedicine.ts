import type { Medicine, PriceSource } from '../types'

const SOURCES: PriceSource[] = ['oushodh', 'catalog', 'manual', 'demo']
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/**
 * Validate one normalised medicine record coming over the network.
 * Returns null for anything malformed so bad data never reaches the bill.
 */
export function validateMedicine(raw: unknown): Medicine | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = str(r.id)
  const brandName = str(r.brandName)
  const source = r.source as PriceSource
  if (!id || !brandName || !SOURCES.includes(source)) return null
  let pricePaisa: number | null = null
  if (r.pricePaisa !== null && r.pricePaisa !== undefined) {
    if (typeof r.pricePaisa !== 'number' || !Number.isInteger(r.pricePaisa) || r.pricePaisa < 0) return null
    pricePaisa = r.pricePaisa
  }
  const verifiedAt = str(r.verifiedAt)
  return {
    id, brandName, source, pricePaisa,
    genericName: str(r.genericName),
    strength: str(r.strength),
    dosageForm: str(r.dosageForm),
    manufacturer: str(r.manufacturer),
    packSize: str(r.packSize),
    verifiedAt: verifiedAt && !Number.isNaN(Date.parse(verifiedAt)) ? verifiedAt : null,
    unitsPerPack: typeof r.unitsPerPack === 'number' && Number.isInteger(r.unitsPerPack) && r.unitsPerPack > 0 && r.unitsPerPack <= 5000 ? r.unitsPerPack : null,
    cached: r.cached === true,
    stale: r.stale === true,
  }
}
