import { describe, expect, it, vi } from 'vitest'
import { fetchWithRetry, parseRetryAfter, UpstreamError } from './http'
import { createOushodhProvider, mapRecord, pickPrice, readOushodhConfig } from './oushodh'
import { CACHE_FRESH_MS, normalizeQuery, searchMedicines } from './search'
import type { MedicineDTO, Store } from './types'

const noSleep = async () => {}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

describe('fetchWithRetry', () => {
  it('retries 429 and 5xx, then succeeds', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json({}, 429, { 'retry-after': '1' }))
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ ok: true }))
    const sleep = vi.fn(noSleep)
    const res = await fetchWithRetry('https://x.test', {}, { fetchImpl: f, sleep, retries: 2 })
    expect(await res.json()).toEqual({ ok: true })
    expect(f).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenNthCalledWith(1, 1000) // honours Retry-After
  })
  it('does not retry client errors', async () => {
    const f = vi.fn().mockResolvedValue(json({}, 401))
    await expect(fetchWithRetry('https://x.test', {}, { fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ status: 401 })
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('times out hung requests and gives up after the retry budget', async () => {
    const hang: typeof fetch = (_u, init) =>
      new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    const f = vi.fn(hang)
    await expect(fetchWithRetry('https://x.test', {}, { fetchImpl: f, sleep: noSleep, timeoutMs: 10, retries: 1 })).rejects.toBeInstanceOf(UpstreamError)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('parses Retry-After seconds and dates', () => {
    expect(parseRetryAfter('3')).toBe(3000)
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6000)
    expect(parseRetryAfter(null)).toBeUndefined()
  })
})

// Shapes follow the official SDK types (github.com/oushodh/oushodh-js src/models).
const napa = {
  id: 'MED-012933', uuid: 'u-napa', brand: 'Napa', product_name: 'Napa 500 mg Tablet', generic_name: 'Paracetamol',
  strength: '500 mg', dosage_form: 'Tablet', manufacturer: 'Beximco Pharmaceuticals Ltd.', size: null,
  last_updated: '2026-11-20T10:00:00Z',
  prices: { currency: 'BDT', unit: { amount: 1.2, source: 'dgda' }, sizes: [], strip: { amount: 12, units: 10, source: 'dgda' }, packs: [] },
}

describe('Oushodh adapter (endpoints and fields from the official SDK)', () => {
  it('is enabled only by the OUSHODH_API_KEY secret', () => {
    expect(readOushodhConfig(() => undefined)).toBeNull()
    expect(readOushodhConfig((k) => (k === 'OUSHODH_API_KEY' ? '  ' : undefined))).toBeNull()
    expect(readOushodhConfig((k) => (k === 'OUSHODH_API_KEY' ? 'oush_x' : undefined))).toEqual({ apiKey: 'oush_x', baseUrl: 'https://api.oushodh.dev' })
  })
  it('maps a medicine, preferring a price with a known tablet count', () => {
    expect(mapRecord(napa)).toEqual({
      externalId: 'u-napa', brandName: 'Napa', genericName: 'Paracetamol', strength: '500 mg', dosageForm: 'Tablet',
      manufacturer: 'Beximco Pharmaceuticals Ltd.', packSize: "10's strip", mrp: 12, unitsPerPack: 10, verifiedAt: '2026-11-20T10:00:00.000Z',
    })
    const withPack = { ...napa, prices: { ...napa.prices, packs: [{ amount: 600, units: 500, label: "500's box", source: 'dgda' }] } }
    expect(mapRecord(withPack)).toMatchObject({ mrp: 600, unitsPerPack: 500, packSize: "500's box" })
    const unitOnly = { ...napa, prices: { currency: 'BDT', unit: { amount: 1.2 }, strip: null, packs: [], sizes: [] } }
    expect(mapRecord(unitOnly)).toMatchObject({ mrp: 1.2, unitsPerPack: 1 })
  })
  it('never invents a price: no price, bad values or another currency → null', () => {
    expect(mapRecord({ ...napa, prices: null })?.mrp).toBeNull()
    expect(pickPrice({ currency: 'USD', unit: { amount: 1 } })).toBeNull()
    expect(pickPrice({ currency: 'BDT', strip: { amount: -5, units: 10 }, packs: [] })).toBeNull()
    expect(mapRecord({ brand: 'no id' })).toBeNull()
    expect(mapRecord(null)).toBeNull()
  })
  it('calls /v1/medicines/search with a Bearer key and validates the body', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ items: [napa, { junk: true }], total: 2 })).mockResolvedValueOnce(json({ data: [] }))
    const p = createOushodhProvider({ apiKey: 'oush_k', baseUrl: 'https://api.example.test' }, { fetchImpl: f, sleep: noSleep })
    expect(await p.search('napa 500')).toHaveLength(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://api.example.test/v1/medicines/search?q=napa+500&limit=30')
    expect(init.headers.Authorization).toBe('Bearer oush_k')
    await expect(p.search('x')).rejects.toThrow(/items is not an array/)
  })
  it('does not wait out a monthly quota (quota_exceeded has a huge Retry-After)', async () => {
    const f = vi.fn().mockResolvedValue(json({ error: { code: 'quota_exceeded' } }, 429, { 'retry-after': '86400' }))
    await expect(fetchWithRetry('https://x.test', {}, { fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ status: 429 })
    expect(f).toHaveBeenCalledTimes(1)
  })
})

const dto = (id: string, extra: Partial<MedicineDTO> = {}): MedicineDTO => ({
  id, brandName: id, genericName: '', strength: '', dosageForm: '', manufacturer: '', packSize: '', pricePaisa: 100, source: 'oushodh', verifiedAt: null, ...extra,
})
function fakeStore(cache: { results: MedicineDTO[]; fetchedAt: string } | null = null): Store & { puts: number } {
  return {
    puts: 0,
    getCache: async () => cache,
    async putCache() { this.puts++ },
    upsertProviderMedicines: async (rows) => rows.map((r) => dto(`uuid-${r.externalId}`)),
    searchCatalog: async () => [dto('cat-1', { source: 'catalog' })],
  }
}
const now = () => Date.parse('2026-11-30T12:00:00Z')
const provider = (impl: () => Promise<unknown[]>) => ({ name: 'oushodh' as const, search: impl as never })

describe('search pipeline', () => {
  it('validates queries', () => {
    expect(normalizeQuery('  NAPA   Extra ')).toBe('napa extra')
    expect(normalizeQuery('a')).toBeNull()
    expect(normalizeQuery(42)).toBeNull()
    expect(normalizeQuery('x'.repeat(101))).toBeNull()
  })
  it('uses the catalogue when the provider is not configured', async () => {
    const r = await searchMedicines('napa', { store: fakeStore(), provider: null })
    expect(r).toMatchObject({ provider: 'catalog', notice: 'provider_not_configured' })
  })
  it('serves fresh cache without calling the provider', async () => {
    const search = vi.fn()
    const store = fakeStore({ results: [dto('c')], fetchedAt: new Date(now() - 1000).toISOString() })
    const r = await searchMedicines('napa', { store, provider: provider(search), now })
    expect(search).not.toHaveBeenCalled()
    expect(r.results[0]).toMatchObject({ cached: true, stale: false })
  })
  it('calls the provider on a cache miss and caches the result', async () => {
    const store = fakeStore()
    const r = await searchMedicines('napa', { store, provider: provider(async () => [{ externalId: '1', brandName: 'A' }]), now })
    expect(r.provider).toBe('oushodh')
    expect(r.results[0].id).toBe('uuid-1')
    expect(store.puts).toBe(1)
  })
  it('falls back to stale cache (flagged) when the provider is rate limited', async () => {
    const store = fakeStore({ results: [dto('old')], fetchedAt: new Date(now() - CACHE_FRESH_MS - 1).toISOString() })
    const r = await searchMedicines('napa', { store, provider: provider(async () => { throw new UpstreamError('429', 429) }), now })
    expect(r.notice).toBe('rate_limited_served_stale')
    expect(r.results[0]).toMatchObject({ cached: true, stale: true })
  })
  it('falls back to the catalogue when the provider fails and nothing is cached', async () => {
    const r = await searchMedicines('napa', { store: fakeStore(), provider: provider(async () => { throw new Error('boom') }), now })
    expect(r).toMatchObject({ provider: 'catalog', notice: 'provider_error' })
  })
})
