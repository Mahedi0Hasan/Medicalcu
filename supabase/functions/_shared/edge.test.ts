import { describe, expect, it, vi } from 'vitest'
import { fetchWithRetry, parseRetryAfter, UpstreamError } from './http'
import { buildSearchUrl, createOushodhProvider, mapRecord, readOushodhConfig, type OushodhConfig } from './oushodh'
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

const cfg: OushodhConfig = {
  apiKey: 'k', baseUrl: 'https://api.example.test', searchPath: '/search', queryParam: 'q', authHeader: 'X-Key', priceUnit: 'taka',
  fieldMap: { results: 'data.items', externalId: 'id', brandName: 'name', genericName: 'generic.name', strength: 'strength', price: 'price', updatedAt: 'updated' },
}

describe('Oushodh adapter (configuration-driven, no guessed endpoints)', () => {
  it('stays disabled until every required secret is provided', () => {
    expect(readOushodhConfig(() => undefined)).toBeNull()
    const env: Record<string, string> = { OUSHODH_API_KEY: 'k', OUSHODH_BASE_URL: 'https://a.test/', OUSHODH_SEARCH_PATH: '/s', OUSHODH_AUTH_HEADER: 'X-Key' }
    expect(readOushodhConfig((k) => env[k])).toBeNull() // no field map
    env.OUSHODH_FIELD_MAP = '{"externalId":"id","brandName":"name"}'
    expect(readOushodhConfig((k) => env[k])).toBeNull() // no query param / {q}
    env.OUSHODH_QUERY_PARAM = 'q'
    expect(readOushodhConfig((k) => env[k])).toMatchObject({ baseUrl: 'https://a.test', priceUnit: 'taka' })
    env.OUSHODH_FIELD_MAP = 'not json'
    expect(readOushodhConfig((k) => env[k])).toBeNull()
  })
  it('builds the search URL from configuration', () => {
    expect(buildSearchUrl(cfg, 'napa 500')).toBe('https://api.example.test/search?q=napa+500')
    expect(buildSearchUrl({ ...cfg, searchPath: '/m/{q}' }, 'a b')).toBe('https://api.example.test/m/a%20b')
  })
  it('maps and validates provider records', () => {
    expect(mapRecord({ id: 7, name: 'X', generic: { name: 'G' }, price: '12.50', updated: '2026-10-01' }, cfg))
      .toMatchObject({ externalId: '7', brandName: 'X', genericName: 'G', mrp: 12.5, verifiedAt: '2026-10-01T00:00:00.000Z' })
    expect(mapRecord({ id: 1, name: 'X' }, cfg)?.mrp).toBeNull()
    expect(mapRecord({ name: 'no id' }, cfg)).toBeNull()
    expect(mapRecord({ id: 1, name: 'X', price: -3 }, cfg)).toBeNull()
    expect(mapRecord({ id: 1, name: 'X', price: 1250 }, { ...cfg, priceUnit: 'paisa' })?.mrp).toBe(12.5)
  })
  it('sends the key only in the configured header and rejects unexpected shapes', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ data: { items: [{ id: 1, name: 'A' }, { bad: true }] } })).mockResolvedValueOnce(json({ data: 'oops' }))
    const p = createOushodhProvider(cfg, { fetchImpl: f, sleep: noSleep })
    expect(await p.search('a')).toHaveLength(1)
    expect(f.mock.calls[0][1].headers['X-Key']).toBe('k')
    await expect(p.search('a')).rejects.toThrow(/not an array/)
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
