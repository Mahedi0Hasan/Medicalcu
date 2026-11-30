/**
 * Money and quantity arithmetic for Medicine Calculator BD.
 *
 * All amounts are integers in paisa (1 ৳ = 100 paisa). Quantities are kept to
 * 3 decimal places and discount percentages to 2, then the math is done in
 * integers so that results are exact and rounding happens exactly once,
 * half-up, at the paisa.
 */
import type { BillItem, BillTotals, Lang } from '../types'

export const MAX_QUANTITY = 100_000
export const MAX_PRICE_PAISA = 100_000_000 // ৳10,00,000 per pack is a sane upper bound
export const QTY_DECIMALS = 3
export const PCT_DECIMALS = 2

/** Divide a non-negative integer by `d` rounding half-up. */
function divRoundHalfUp(n: number, d: number): number {
  if (n < 0) throw new RangeError('negative amount')
  return Math.floor((n + d / 2) / d)
}

/** Parse a decimal string into an integer of `scale` decimal places, or null if invalid. */
function parseScaled(input: string | number, decimals: number): number | null {
  const s = typeof input === 'number' ? (Number.isFinite(input) ? String(input) : '') : input.trim()
  // Accept Bangla digits as well as ASCII.
  const ascii = s.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6)).replace(/,/g, '')
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(ascii)) return null
  const [intPart = '0', frac = ''] = ascii.split('.')
  if (frac.length > decimals) {
    // Round half-up on the extra digits.
    const keep = frac.slice(0, decimals).padEnd(decimals, '0')
    const scaled = Number((intPart || '0') + keep)
    return frac[decimals] >= '5' ? scaled + 1 : scaled
  }
  return Number((intPart || '0') + frac.padEnd(decimals, '0'))
}

/** "12.50" → 1250 paisa. Returns null for empty, negative, non-numeric or out-of-range input. */
export function parseTakaToPaisa(input: string | number): number | null {
  const v = parseScaled(input, 2)
  if (v === null || v > MAX_PRICE_PAISA) return null
  return v
}

/** Validate a quantity. Must be > 0, ≤ MAX_QUANTITY, at most 3 decimals (extra digits are rounded). */
export function parseQuantity(input: string | number): number | null {
  const milli = parseScaled(input, QTY_DECIMALS)
  if (milli === null || milli <= 0) return null
  const q = milli / 1000
  return q > MAX_QUANTITY ? null : q
}

/** Validate a discount percentage: 0 ≤ pct ≤ 100, up to 2 decimals. Empty input means 0. */
export function parseDiscountPercent(input: string | number): number | null {
  if (typeof input === 'string' && input.trim() === '') return 0
  const hundredths = parseScaled(input, PCT_DECIMALS)
  if (hundredths === null || hundredths > 100 * 100) return null
  return hundredths / 100
}

/** Item subtotal = price × quantity, rounded half-up to the paisa. */
export function lineSubtotal(unitPricePaisa: number, quantity: number): number {
  if (!Number.isInteger(unitPricePaisa) || unitPricePaisa < 0) throw new RangeError('invalid price')
  const qtyMilli = Math.round(quantity * 1000)
  if (qtyMilli < 0) throw new RangeError('invalid quantity')
  return divRoundHalfUp(unitPricePaisa * qtyMilli, 1000)
}

/** Grand total = sum of item subtotals. */
export function grandTotal(items: Pick<BillItem, 'unitPricePaisa' | 'quantity'>[]): number {
  return items.reduce((sum, i) => sum + lineSubtotal(i.unitPricePaisa, i.quantity), 0)
}

/** Discount amount = total × pct / 100, rounded half-up to the paisa. pct is clamped to [0, 100]. */
export function discountAmount(totalPaisa: number, percent: number): number {
  const pct = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0))
  const basis = Math.round(pct * 100) // hundredths of a percent
  return divRoundHalfUp(totalPaisa * basis, 100 * 100)
}

export function computeTotals(
  items: Pick<BillItem, 'unitPricePaisa' | 'quantity'>[],
  discountPercent: number,
): BillTotals {
  const subtotalPaisa = grandTotal(items)
  const pct = Math.min(100, Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0))
  const discountAmountPaisa = discountAmount(subtotalPaisa, pct)
  return {
    subtotalPaisa,
    discountPercent: pct,
    discountAmountPaisa,
    finalAmountPaisa: subtotalPaisa - discountAmountPaisa,
  }
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
export function toBanglaDigits(s: string): string {
  return s.replace(/\d/g, (d) => BN_DIGITS[Number(d)])
}

/** Group digits the South-Asian way: 12,34,567.00 */
function groupIndian(intStr: string): string {
  if (intStr.length <= 3) return intStr
  const last3 = intStr.slice(-3)
  const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
  return `${rest},${last3}`
}

/** 123456 paisa → "৳1,234.56" (or Bangla digits for lang = 'bn'). */
export function formatTaka(paisa: number, lang: Lang = 'en', withSymbol = true): string {
  const neg = paisa < 0
  const abs = Math.abs(Math.round(paisa))
  const s = `${groupIndian(String(Math.floor(abs / 100)))}.${String(abs % 100).padStart(2, '0')}`
  const out = `${neg ? '-' : ''}${withSymbol ? '৳' : ''}${s}`
  return lang === 'bn' ? toBanglaDigits(out) : out
}

/** Plain number for inputs: 1250 → "12.50" */
export function paisaToInput(paisa: number): string {
  return (paisa / 100).toFixed(2)
}

export function formatNumber(n: number, lang: Lang = 'en', maxDecimals = 3): string {
  const s = String(Number(n.toFixed(maxDecimals)))
  return lang === 'bn' ? toBanglaDigits(s) : s
}
