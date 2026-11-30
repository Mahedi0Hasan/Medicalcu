import { DEMO_MEDICINES } from '../data/demoMedicines'
import type { Medicine, SearchResponse } from '../types'
import { uid } from '../utils/id'
import { KEYS, readJSON, writeJSON } from '../utils/storage'
import { validateMedicine } from '../utils/validateMedicine'
import { isSupabaseConfigured, supabase } from './supabase'

export const MIN_QUERY_LENGTH = 2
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
  /** Injected in tests. */
  remote?: (q: string, signal?: AbortSignal) => Promise<SearchResponse>
  online?: boolean
}

export interface CombinedSearchResult {
  results: Medicine[]
  remoteProvider: SearchResponse['provider'] | null
  remoteError: string | null
  notice?: string
}

/**
 * Combined search: remote (Edge Function) first, then device-local manual
 * entries and (optionally) demo data. A remote failure never blocks the user:
 * local results are still returned along with the error.
 */
export async function searchMedicines(query: string, opts: SearchOptions): Promise<CombinedSearchResult> {
  const q = query.trim()
  if (q.length < MIN_QUERY_LENGTH) return { results: [], remoteProvider: null, remoteError: null }
  const local = searchLocal(q, opts.includeDemo)
  const remoteFn = opts.remote ?? (isSupabaseConfigured ? searchRemote : null)
  const online = opts.online ?? (typeof navigator === 'undefined' ? true : navigator.onLine)

  if (!remoteFn || !online) {
    return { results: local, remoteProvider: null, remoteError: null }
  }
  try {
    const remote = await remoteFn(q, opts.signal)
    const seen = new Set(remote.results.map((m) => m.id))
    return {
      results: [...remote.results, ...local.filter((m) => !seen.has(m.id))],
      remoteProvider: remote.provider,
      remoteError: null,
      notice: remote.notice,
    }
  } catch (e) {
    if (opts.signal?.aborted) throw e
    return { results: local, remoteProvider: null, remoteError: e instanceof Error ? e.message : String(e) }
  }
}
