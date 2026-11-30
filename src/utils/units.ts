/**
 * Selling medicines by count (10 / 20 / 30 / 40 / 50 tablets) instead of whole packs.
 *
 * The price of N units is derived from the listed pack price:
 *   price(N) = packPrice × N / unitsPerPack   (rounded half-up to the paisa)
 * so it never invents a price — it only divides one the source listed.
 */
import type { Lang } from '../types'

export const SELL_OPTIONS = [1, 10, 20, 30, 40, 50] as const

const COUNTABLE = /tablet|capsule|suppositor|lozenge|pessar/i

export function isCountableForm(form: string | null | undefined): boolean {
  return !!form && COUNTABLE.test(form)
}

/**
 * Number of units in one pack, parsed from the pack-size text.
 * Returns null when it is missing or ambiguous (e.g. "10's pack / 30's pack").
 */
export function parsePackUnits(pack: string | null | undefined): number | null {
  const s = (pack ?? '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()
  if (!s || /[/|]| or /.test(s)) return null
  let m = s.match(/^(\d{1,4}) ?[x×] ?(\d{1,4}) ?'? ?s?\b/)
  if (m) return check(Number(m[1]) * Number(m[2]))
  m = s.match(/^(\d{1,4}) ?(?:'s|'|s\b|tabs?\b|caps?\b|tablets?\b|capsules?\b)/)
  if (m) return check(Number(m[1]))
  // e.g. "500mg x 10's pack", "3 doses x 4's pack": the count is after the last "x"
  m = s.match(/[x×] ?(\d{1,4}) ?'? ?s\b[^x×]*$/)
  if (m) return check(Number(m[1]))
  return null
}

const check = (n: number) => (Number.isInteger(n) && n > 0 && n <= 5000 ? n : null)

/** Price of `n` units, from a pack price, rounded half-up to the paisa. */
export function bundlePricePaisa(packPricePaisa: number, unitsPerPack: number, n: number): number {
  if (!Number.isInteger(packPricePaisa) || packPricePaisa < 0) throw new RangeError('invalid pack price')
  if (!Number.isInteger(unitsPerPack) || unitsPerPack <= 0) throw new RangeError('invalid units per pack')
  if (!Number.isInteger(n) || n <= 0) throw new RangeError('invalid unit count')
  return Math.floor((packPricePaisa * n * 2 + unitsPerPack) / (2 * unitsPerPack))
}

/** Back from a bundle price to a whole-pack price (used when a user edits the price). */
export function packPriceFromBundle(bundlePaisa: number, unitsPerPack: number, n: number): number {
  return Math.floor((bundlePaisa * unitsPerPack * 2 + n) / (2 * n))
}

/** "tablet" / "capsule" / "unit" — in English or Bangla, singular or plural. */
export function unitWord(form: string | null | undefined, lang: Lang, n = 2): string {
  const f = (form ?? '').toLowerCase()
  const kind = f.includes('capsule') ? 'capsule' : f.includes('tablet') ? 'tablet' : f.includes('suppositor') ? 'suppository' : 'unit'
  if (lang === 'bn') return { capsule: 'ক্যাপসুল', tablet: 'ট্যাবলেট', suppository: 'সাপোজিটরি', unit: 'পিস' }[kind]
  const one = { capsule: 'capsule', tablet: 'tablet', suppository: 'suppository', unit: 'unit' }[kind]
  return n === 1 ? one : kind === 'suppository' ? 'suppositories' : `${one}s`
}

/** English label of what one quantity of a bill row means, for PDFs and saved snapshots. */
export function sellLabelEn(i: { sellUnits?: number | null; dosageForm?: string; packSize: string }): string {
  return i.sellUnits ? `${i.sellUnits} ${unitWord(i.dosageForm, 'en', i.sellUnits)}` : i.packSize
}
