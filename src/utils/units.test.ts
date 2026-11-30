import { describe, expect, it } from 'vitest'
import { bundlePricePaisa, isCountableForm, packPriceFromBundle, parsePackUnits, unitWord } from './units'

describe('pack unit parsing', () => {
  it.each([
    ["500's pack", 500], ["30's pack", 30], ["10x10's pack", 100], ["3 x 10's Pack", 30], ["10×10's pack", 100],
    ["60’s pack", 60], ["100'pack", 100], ["30's", 30], ["14 tabs pack", 14], ["20 caps pack", 20],
    ["500mg x 10's pack", 10], ["4 's pack", 4], ["6s pack", 6],
  ])('%s → %i', (pack, n) => expect(parsePackUnits(pack)).toBe(n))

  it.each([["10's pack / 30's pack"], ["50ml bot"], [''], ['5'], ["1's pack or 2's"], [null]])('ambiguous %s → null', (pack) =>
    expect(parsePackUnits(pack)).toBeNull())
})

describe('bundle prices (derived from the listed pack price, never invented)', () => {
  it('splits a pack price exactly', () => {
    expect(bundlePricePaisa(40000, 500, 10)).toBe(800) // Napa ৳400 / 500 → ৳8 per 10
    expect(bundlePricePaisa(40000, 500, 1)).toBe(80)
    expect(bundlePricePaisa(50000, 100, 30)).toBe(15000)
  })
  it('rounds half-up to the paisa', () => {
    expect(bundlePricePaisa(36100, 30, 10)).toBe(12033) // 12033.33
    expect(bundlePricePaisa(100, 8, 1)).toBe(13) // 12.5 → 13
  })
  it('allows more units than one pack holds', () => {
    expect(bundlePricePaisa(5000, 10, 50)).toBe(25000)
  })
  it('rejects nonsense', () => {
    expect(() => bundlePricePaisa(100, 0, 10)).toThrow()
    expect(() => bundlePricePaisa(100, 10, 0)).toThrow()
    expect(() => bundlePricePaisa(-1, 10, 1)).toThrow()
  })
  it('converts an edited bundle price back to a pack price', () => {
    expect(packPriceFromBundle(800, 500, 10)).toBe(40000)
    expect(packPriceFromBundle(1000, 30, 10)).toBe(3000)
  })
})

describe('forms and words', () => {
  it('knows which forms are sold by count', () => {
    expect(isCountableForm('Tablet')).toBe(true)
    expect(isCountableForm('Capsule (Enteric Coated)')).toBe(true)
    expect(isCountableForm('Syrup')).toBe(false)
    expect(isCountableForm(undefined)).toBe(false)
  })
  it('names the unit in English and Bangla', () => {
    expect(unitWord('Tablet', 'en')).toBe('tablets')
    expect(unitWord('Tablet', 'en', 1)).toBe('tablet')
    expect(unitWord('Capsule', 'bn')).toBe('ক্যাপসুল')
  })
})

describe('import script parser matches', () => {
  it('gives the same answers as the app parser', async () => {
    // @ts-expect-error plain JS module without types
    const js = await import('../../scripts/pack-units.mjs')
    for (const p of ["500's pack", '10x10\'s pack', "10's pack / 30's pack", '14 tabs pack', '50ml bot', "500mg x 10's pack", '']) {
      expect(js.parsePackUnits(p)).toBe(parsePackUnits(p))
    }
    expect(js.isCountableForm('Tablet')).toBe(true)
  })
})
