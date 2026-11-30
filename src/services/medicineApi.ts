import { DEMO_MEDICINES } from '../data/demoMedicines'
import { searchCatalogDataset } from './catalogDataset'
import type { Medicine, SearchResponse } from '../types'
import { uid } from '../utils/id'
import { KEYS, readJSON, writeJSON } from '../utils/storage'
import { validateMedicine } from '../utils/validateMedicine'
import { isSupabaseConfigured, supabase } from './supabase'

export const MIN_QUERY_LENGTH = 2
/** Server-side search (Edge Function `medicine-search`) is opt-in: deploy the function first. */
export const REMOTE_SEARCH_ENABLED = import.meta.env.VITE_ENABLE_REMOTE_SEARCH === 'true'
/** Set when the server reports no live provider, so we stop paying a round-trip per keystroke. */
let remoteUnavailable = false
export function resetRemoteAvailability() {
  remoteUnavailable = false
}
const REMOTE_TIMEOUT_MS = 10_000

/* ---------------- manual medicines (stored on this device) ---------------- */

export function listManualMedicines(): Medicine[] {
  return readJSON<Medicine[]>(KEYS.manualMeds, [])
}

export type ManualMedicineInput = Omit<Medicine, 'id' | 'source' | 'verifiedAt'>

export function saveManualMedicine(input: ManualMedicineInput): Medicine {
  const med: Medicine = { ...input, id: uid('manual'), source: 'manual', verifiedAt: new Date().toISOString() }
  writeJSON(KEYS.manualMeds, [med, ...listManualMedicines()])
  return med
}

export function removeManualMedicine(id: string): void {
  writeJSON(KEYS.manualMeds, listManualMedicines().filter((m) => m.id !== id))
}

/* ---------------------------- local matching ----------------------------- */

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Every whitespace-separated token must appear in brand, generic, strength,
 * manufacturer or dosage form — so "para 500" finds "DemoPara 500 mg".
 */
export function matchesQuery(m: Medicine, query: string): boolean {
  const hay = norm([m.brandName, m.genericName, m.strength, m.manufacturer, m.dosageForm].join(' '))
  const compactHay = hay.replace(/\s/g, '')
  return norm(query)
    .split(' ')
    .filter(Boolean)
    .every((tok) => hay.includes(tok) || compactHay.includes(tok))
}

function rank(m: Medicine, q: string): number {
  const nq = norm(q)
  const brand = norm(m.brandName)
  if (brand === nq) return 0
  if (brand.startsWith(nq)) return 1
  if (norm(m.genericName).startsWith(nq)) return 2
  return 3
}

export function searchLocal(query: string, includeDemo: boolean): Medicine[] {
  const pool = [...listManualMedicines(), ...(includeDemo ? DEMO_MEDICINES : [])]
  return pool.filter((m) => matchesQuery(m, query)).sort((a, b) => rank(a, query) - rank(b, query))
}

/* ------------------------------ remote search ---------------------------- */

export class RemoteSearchError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'RemoteSearchError'
    this.status = status
  }
}

/** Calls the `medicine-search` Edge Function. The Oushodh key never leaves the server. */
export async function searchRemote(query: string, signal?: AbortSignal): Promise<SearchResponse> {
  if (!supabase) throw new RemoteSearchError('Supabase not configured')
  const timeout = AbortSignal.timeout(REMOTE_TIMEOUT_MS)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const { data, error } = await supabase.functions.invoke('medicine-search', {
    body: { q: query },
    signal: combined,
  } as Parameters<typeof supabase.functions.invoke>[1])
  if (error) throw new RemoteSearchError(error.message, (error as { context?: { status?: number } }).context?.status)
  return parseSearchResponse(data)
}

export function parseSearchResponse(data: unknown): SearchResponse {
  if (!data || typeof data !== 'object' || !Array.isArray((data as { results?: unknown }).results)) {
    throw new RemoteSearchError('Malformed search response')
  }
  const d = data as { results: unknown[]; provider?: string; notice?: string }
  const results = d.results.map(validateMedicine).filter((m): m is Medicine => m !== null)
  const provider = d.provider === 'oushodh' ? 'oushodh' : 'catalog'
  return { results, provider, notice: typeof d.notice === 'string' ? d.notice : undefined }
}

export interface SearchOptions {
  includeDemo: boolean
  signal?: AbortSignal
  /** Search the bundled offline catalogue (default true). */
  includeCatalog?: boolean
  /** Injected in tests. */
  remote?: (q: string, signal?: AbortSignal) => Promise<SearchResponse>
  catalog?: (q: string) => Promise<Medicine[]>
  online?: boolean
}

export interface CombinedSearchResult {
  results: Medicine[]
  remoteProvider: SearchResponse['provider'] | null
  remoteError: string | null
  /** Set when the offline catalogue could not be loaded. */
  catalogError?: string | null
  notice?: string
}

/** Same medicine from two sources (e.g. Supabase seed and the offline file) → keep the first. */
const dedupeKey = (m: Medicine) =>
  [m.brandName, m.strength, m.dosageForm, m.packSize, m.manufacturer].join('|').toLowerCase().replace(/\s+/g, ' ')

function merge(...lists: Medicine[][]): Medicine[] {
  const ids = new Set<string>()
  const keys = new Set<string>()
  const out: Medicine[] = []
  for (const m of lists.flat()) {
    const k = dedupeKey(m)
    if (ids.has(m.id) || keys.has(k)) continue
    ids.add(m.id)
    keys.add(k)
    out.push(m)
  }
  return out
}

/**
 * Combined search: remote (Edge Function) first, then device-local manual
 * entries and (optionally) demo data. A remote failure never blocks the user:
 * local results are still returned along with the error.
 */
export async function searchMedicines(query: string, opts: SearchOptions): Promise<CombinedSearchResult> {
  const q = query.trim()
  if (q.length < MIN_QUERY_LENGTH) return { results: [], remoteProvider: null, remoteError: null }
  const manual = listManualMedicines().filter((m) => matchesQuery(m, q))
  const demo = opts.includeDemo ? searchLocal(q, true).filter((m) => m.source === 'demo') : []
  const remoteFn = opts.remote ?? (isSupabaseConfigured && REMOTE_SEARCH_ENABLED && !remoteUnavailable ? searchRemote : null)
  const online = opts.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine)

  const catalogP: Promise<{ rows: Medicine[]; error: string | null }> =
    opts.includeCatalog === false
      ? Promise.resolve({ rows: [], error: null })
      : (opts.catalog ?? searchCatalogDataset)(q).then(
          (rows) => ({ rows, error: null }),
          (e) => ({ rows: [], error: e instanceof Error ? e.message : String(e) }),
        )

  let remote: SearchResponse | null = null
  let remoteError: string | null = null
  // Live prices are for signed-in users only (the function requires a user JWT), which also protects the API quota.
  const signedIn = opts.remote ? true : !!(await supabase?.auth.getSession())?.data.session
  if (remoteFn && online && signedIn) {
    try {
      remote = await remoteFn(q, opts.signal)
      if (!opts.remote && remote.notice === 'provider_not_configured' && remote.results.length === 0) remoteUnavailable = true
    } catch (e) {
      if (opts.signal?.aborted) throw e
      remoteError = e instanceof Error ? e.message : String(e)
    }
  }
  const catalog = await catalogP
  return {
    // Order: live/remote → your manual entries → offline catalogue → demo.
    results: merge(remote?.results ?? [], manual, catalog.rows, demo),
    remoteProvider: remote?.provider ?? null,
    remoteError,
    catalogError: catalog.error,
    notice: remote?.notice,
  }
}
