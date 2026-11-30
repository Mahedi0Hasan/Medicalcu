import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildCatalog, loadCatalog, resetCatalogCache, searchCatalog, type Catalog } from './catalogDataset'

const file = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/medicines-catalog.json'), 'utf8'))
let cat: Catalog

beforeAll(() => {
  cat = buildCatalog(file)
})

describe('bundled medicinedb catalogue', () => {
  it('loads every row with attribution metadata', () => {
    expect(cat.medicines).toHaveLength(file.meta.count)
    expect(cat.meta).toMatchObject({ name: 'medicinedb', license: 'MIT', updatedAt: '2021-09-29' })
    expect(cat.medicines.length).toBeGreaterThan(17_000)
  })
  it('marks every catalogue price as dated and possibly stale', () => {
    expect(cat.medicines.every((m) => m.source === 'catalog' && m.stale && m.verifiedAt === '2021-09-29T00:00:00.000Z')).toBe(true)
  })
  it('keeps prices exactly as listed in the dataset (per pack, in paisa)', () => {
    const napa = searchCatalog(cat, 'napa tablet 500mg').find((m) => m.brandName === 'Napa')
    expect(napa).toMatchObject({ genericName: 'Paracetamol', manufacturer: 'Beximco Pharmaceuticals Ltd.', strength: '500mg', packSize: "500's pack", pricePaisa: 40000 })
  })
  it('searches by brand, generic, strength and manufacturer', () => {
    expect(searchCatalog(cat, 'seclo')[0].brandName).toBe('Seclo')
    expect(searchCatalog(cat, 'omeprazole', 200).some((m) => m.brandName === 'Seclo')).toBe(true)
    expect(searchCatalog(cat, 'square omeprazole 40mg', 200).every((m) => /square/i.test(m.manufacturer) && /40\s?mg/i.test(m.strength))).toBe(true)
    expect(searchCatalog(cat, 'zzzz-not-a-medicine')).toEqual([])
  })
  it('ranks exact and prefix brand matches first and limits results', () => {
    const r = searchCatalog(cat, 'napa', 5)
    expect(r).toHaveLength(5)
    expect(r.every((m) => m.brandName.toLowerCase().startsWith('napa'))).toBe(true)
  })
  it('turns missing or ambiguous prices into "not listed" instead of guessing', () => {
    const durogesic = searchCatalog(cat, 'durogesic 50mcg')[0]
    expect(durogesic.pricePaisa).toBeNull() // source value "5456,50" is ambiguous
  })
  it('rejects malformed files', () => {
    expect(() => buildCatalog({} as never)).toThrow()
    const tiny = buildCatalog({ meta: file.meta, generics: ['G'], manufacturers: ['M'], rows: [[1, 'X', 0, 0, 'Tablet', '1mg', -5, ''], ['bad'] as never] })
    expect(tiny.medicines).toHaveLength(1)
    expect(tiny.medicines[0].pricePaisa).toBeNull()
  })
  it('loads over HTTP once and retries after a failure', async () => {
    resetCatalogCache()
    let calls = 0
    const failing = (async () => { calls++; return new Response('nope', { status: 500 }) }) as typeof fetch
    await expect(loadCatalog(failing)).rejects.toThrow(/500/)
    const ok = (async () => { calls++; return new Response(JSON.stringify(file)) }) as typeof fetch
    const a = await loadCatalog(ok)
    const b = await loadCatalog(ok)
    expect(a).toBe(b)
    expect(calls).toBe(2)
    resetCatalogCache()
  })
})
