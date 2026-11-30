import { describe, expect, it } from 'vitest'
import {
  computeTotals, discountAmount, formatTaka, grandTotal, lineSubtotal,
  parseDiscountPercent, parseQuantity, parseTakaToPaisa, toBanglaDigits,
} from './money'

describe('item subtotal = price × quantity', () => {
  it('multiplies whole quantities', () => expect(lineSubtotal(1250, 3)).toBe(3750))
  it('handles decimal quantities (half strip)', () => expect(lineSubtotal(1000, 0.5)).toBe(500))
  it('rounds half-up to the paisa', () => {
    expect(lineSubtotal(333, 0.5)).toBe(167) // 166.5 → 167
    expect(lineSubtotal(1001, 0.333)).toBe(333) // 333.333 → 333
  })
  it('avoids floating-point drift', () => {
    // 0.1 + 0.2 style trap: ৳0.10 × 3 must be exactly ৳0.30
    expect(lineSubtotal(10, 3)).toBe(30)
    expect(grandTotal([{ unitPricePaisa: 10, quantity: 1 }, { unitPricePaisa: 20, quantity: 1 }])).toBe(30)
  })
  it('rejects negative prices', () => expect(() => lineSubtotal(-1, 1)).toThrow())
})

describe('grand total', () => {
  it('sums all item subtotals', () => {
    expect(grandTotal([
      { unitPricePaisa: 1000, quantity: 2 },
      { unitPricePaisa: 3550, quantity: 1 },
      { unitPricePaisa: 1250, quantity: 0.5 },
    ])).toBe(2000 + 3550 + 625)
  })
  it('is zero for an empty bill', () => expect(grandTotal([])).toBe(0))
})

describe('percentage discount', () => {
  it('matches the spec example: ৳2,000 at 10% → ৳200 off, ৳1,800 payable', () => {
    const t = computeTotals([{ unitPricePaisa: 200000, quantity: 1 }], 10)
    expect(t).toEqual({ subtotalPaisa: 200000, discountPercent: 10, discountAmountPaisa: 20000, finalAmountPaisa: 180000 })
  })
  it('0% discount leaves the total unchanged', () => {
    const t = computeTotals([{ unitPricePaisa: 12345, quantity: 1 }], 0)
    expect(t.discountAmountPaisa).toBe(0)
    expect(t.finalAmountPaisa).toBe(12345)
  })
  it('100% discount makes the bill free', () => {
    const t = computeTotals([{ unitPricePaisa: 12345, quantity: 2 }], 100)
    expect(t.discountAmountPaisa).toBe(24690)
    expect(t.finalAmountPaisa).toBe(0)
  })
  it('supports decimal percentages and rounds half-up', () => {
    expect(discountAmount(10000, 12.5)).toBe(1250)
    expect(discountAmount(999, 12.5)).toBe(125) // 124.875 → 125
    expect(discountAmount(1, 50)).toBe(1) // 0.5 paisa → 1
  })
  it('clamps out-of-range percentages defensively', () => {
    expect(computeTotals([{ unitPricePaisa: 1000, quantity: 1 }], 150).finalAmountPaisa).toBe(0)
    expect(computeTotals([{ unitPricePaisa: 1000, quantity: 1 }], -5).finalAmountPaisa).toBe(1000)
    expect(computeTotals([{ unitPricePaisa: 1000, quantity: 1 }], Number.NaN).finalAmountPaisa).toBe(1000)
  })
  it('final + discount always equals subtotal', () => {
    for (const pct of [0, 0.01, 3.33, 7.5, 33.33, 99.99, 100]) {
      const t = computeTotals([{ unitPricePaisa: 98765, quantity: 1.234 }], pct)
      expect(t.finalAmountPaisa + t.discountAmountPaisa).toBe(t.subtotalPaisa)
    }
  })
})

describe('input validation', () => {
  it('parses prices to paisa', () => {
    expect(parseTakaToPaisa('12.5')).toBe(1250)
    expect(parseTakaToPaisa('1,200.75')).toBe(120075)
    expect(parseTakaToPaisa('০১২.৫০')).toBe(1250) // Bangla digits
    expect(parseTakaToPaisa('0.005')).toBe(1) // rounds half-up
  })
  it('rejects invalid prices', () => {
    for (const bad of ['', '-5', 'abc', '1e3', '12.3.4', 'NaN', '999999999']) expect(parseTakaToPaisa(bad)).toBeNull()
  })
  it('validates quantities', () => {
    expect(parseQuantity('2')).toBe(2)
    expect(parseQuantity('0.5')).toBe(0.5)
    expect(parseQuantity('1.2345')).toBe(1.235)
    for (const bad of ['0', '-1', '', 'x', '1000001']) expect(parseQuantity(bad)).toBeNull()
  })
  it('validates discount percentages (0–100, no negatives)', () => {
    expect(parseDiscountPercent('')).toBe(0)
    expect(parseDiscountPercent('10')).toBe(10)
    expect(parseDiscountPercent('12.75')).toBe(12.75)
    expect(parseDiscountPercent('100')).toBe(100)
    for (const bad of ['-1', '100.01', '101', 'ten', '5%', '1e2']) expect(parseDiscountPercent(bad)).toBeNull()
  })
})

describe('formatting', () => {
  it('formats BDT with South-Asian grouping', () => {
    expect(formatTaka(123456789)).toBe('৳12,34,567.89')
    expect(formatTaka(5)).toBe('৳0.05')
    expect(formatTaka(200000)).toBe('৳2,000.00')
  })
  it('uses Bangla digits in Bangla mode', () => {
    expect(formatTaka(180000, 'bn')).toBe('৳১,৮০০.০০')
    expect(toBanglaDigits('2026')).toBe('২০২৬')
  })
})
