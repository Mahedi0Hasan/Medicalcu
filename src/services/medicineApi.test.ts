import { describe, expect, it, vi } from 'vitest'
import type { Medicine } from '../types'
import {
  listManualMedicines, matchesQuery, parseSearchResponse, removeManualMedicine,
  saveManualMedicine, searchLocal, searchMedicines,
} from './medicineApi'

const remoteMed: Medicine = {
  id: '6f1c3f7e-8a51-4c43-9a2b-1d0d7a0c1a11', brandName: 'RemoteBrand', genericName: 'Paracetamol', strength: '500 mg',
  dosageForm: 'Tablet', manufacturer: 'Remote Labs', packSize: '10', pricePaisa: 1200, source: 'oushodh', verifiedAt: '2026-11-01T00:00:00Z',
}

describe('local search', () => {
  it('matches brand, generic, strength and manufacturer', () => {
    expect(searchLocal('demopara', true).length).toBeGreaterThan(0)
    expect(searchLocal('omeprazole', true)[0].brandName).toBe('DemoOme')
    expect(searchLocal('para 500', true).map((m) => m.brandName)).toEqual(['DemoPara'])
    expect(searchLocal('demo pharma', true)).toHaveLength(10)
  })
  it('is case- and whitespace-insensitive', () => {
    expect(matchesQuery(remoteMed, '  REMOTE   labs ')).toBe(true)
    expect(matchesQuery(remoteMed, '500mg')).toBe(true)
    expect(matchesQuery(remoteMed, 'amoxicillin')).toBe(false)
  })
  it('hides demo data when disabled', () => {
    expect(searchLocal('para', false)).toEqual([])
  })
})

describe('manual entry', () => {
  it('saves, finds and removes manual medicines on the device', () => {
    const m = saveManualMedicine({ brandName: 'MyMed', genericName: 'Testamol', strength: '250 mg', dosageForm: 'Tablet', manufacturer: 'Local', packSize: '10', pricePaisa: 4550 })
    expect(m.source).toBe('manual')
    expect(searchLocal('testamol', false).map((x) => x.id)).toEqual([m.id])
    removeManualMedicine(m.id)
    expect(listManualMedicines()).toEqual([])
  })
})

describe('combined search', () => {
  it('returns nothing for queries shorter than 2 characters', async () => {
    const remote = vi.fn()
    expect((await searchMedicines('p', { includeDemo: true, remote, online: true })).results).toEqual([])
    expect(remote).not.toHaveBeenCalled()
  })
  it('puts remote results first and keeps local ones', async () => {
    const r = await searchMedicines('para', {
      includeDemo: true, online: true, includeCatalog: false,
      remote: async () => ({ results: [remoteMed], provider: 'oushodh' }),
    })
    expect(r.results[0].id).toBe(remoteMed.id)
    expect(r.results.some((m) => m.source === 'demo')).toBe(true)
    expect(r.remoteProvider).toBe('oushodh')
  })
  it('falls back to local results when the API fails', async () => {
    const r = await searchMedicines('para', {
      includeDemo: true, online: true, includeCatalog: false,
      remote: async () => { throw new Error('502 Bad Gateway') },
    })
    expect(r.remoteError).toBe('502 Bad Gateway')
    expect(r.results.length).toBeGreaterThan(0)
    expect(r.results.every((m) => m.source === 'demo')).toBe(true)
  })
  it('skips the network while offline', async () => {
    const remote = vi.fn()
    await searchMedicines('para', { includeDemo: true, remote, online: false })
    expect(remote).not.toHaveBeenCalled()
  })
})

describe('catalogue integration', () => {
  const cat = (id: string, extra: Partial<Medicine> = {}): Medicine => ({ ...remoteMed, id, source: 'catalog', stale: true, ...extra })
  it('merges remote, manual, catalogue and demo results in that order', async () => {
    const mine = saveManualMedicine({ brandName: 'Paramine', genericName: 'Paracetamol', strength: '1 g', dosageForm: 'Tablet', manufacturer: 'Me', packSize: '10', pricePaisa: 999 })
    const r = await searchMedicines('para', {
      includeDemo: true, online: true,
      remote: async () => ({ results: [remoteMed], provider: 'oushodh' }),
      catalog: async () => [cat('mdb-1', { brandName: 'Parax' })],
    })
    expect(r.results.map((m) => m.source).slice(0, 3)).toEqual(['oushodh', 'manual', 'catalog'])
    expect(r.results.at(-1)?.source).toBe('demo')
    expect(r.results[1].id).toBe(mine.id)
  })
  it('drops catalogue duplicates of a remote result', async () => {
    const r = await searchMedicines('remote', {
      includeDemo: false, online: true,
      remote: async () => ({ results: [{ ...remoteMed, source: 'catalog' }], provider: 'catalog' }),
      catalog: async () => [cat('mdb-9')], // same brand/strength/form/pack/manufacturer
    })
    expect(r.results.map((m) => m.id)).toEqual([remoteMed.id])
  })
  it('still answers from the catalogue while offline, and reports a load failure', async () => {
    const offline = await searchMedicines('remote', { includeDemo: false, online: false, catalog: async () => [cat('mdb-2')] })
    expect(offline.results.map((m) => m.id)).toEqual(['mdb-2'])
    const failed = await searchMedicines('remote', { includeDemo: false, online: false, catalog: async () => { throw new Error('404') } })
    expect(failed).toMatchObject({ results: [], catalogError: '404' })
  })
})

describe('response validation', () => {
  it('drops malformed records and rejects malformed payloads', () => {
    const parsed = parseSearchResponse({
      provider: 'oushodh',
      results: [remoteMed, { id: 'x' }, { ...remoteMed, id: 'y', pricePaisa: -5 }, { ...remoteMed, id: 'z', pricePaisa: 12.5 }, null],
    })
    expect(parsed.results.map((m) => m.id)).toEqual([remoteMed.id])
    expect(() => parseSearchResponse({ nope: true })).toThrow()
    expect(() => parseSearchResponse(null)).toThrow()
  })
  it('accepts records without a listed price', () => {
    expect(parseSearchResponse({ results: [{ ...remoteMed, pricePaisa: null }] }).results[0].pricePaisa).toBeNull()
  })
})
