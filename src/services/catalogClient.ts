/**
 * Main-thread client for the catalogue. Uses a Web Worker when available (real browsers)
 * and falls back to searching on the main thread (tests, very old browsers, worker failure).
 */
import { CATALOG_URL, loadCatalog, searchCatalogHits, type CatalogHits } from './catalogDataset'

type Pending = { resolve: (v: CatalogHits | undefined) => void; reject: (e: Error) => void }
let worker: Worker | null | undefined
let seq = 0
const pending = new Map<number, Pending>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  if (typeof Worker === 'undefined' || import.meta.env.MODE === 'test') return (worker = null)
  try {
    worker = new Worker(new URL('./catalog.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; hits?: CatalogHits; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.ok) p.resolve(e.data.hits)
      else p.reject(new Error(e.data.error))
    }
    worker.onerror = () => {
      // Worker could not start (e.g. blocked): fall back to the main thread for good.
      worker?.terminate()
      worker = null
      for (const p of pending.values()) p.reject(new Error('worker_failed'))
      pending.clear()
    }
  } catch {
    worker = null
  }
  return worker
}

function call(w: Worker, msg: { type: 'warm' } | { type: 'search'; q: string; limit?: number }): Promise<CatalogHits | undefined> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    w.postMessage({ id, ...msg })
  })
}

export async function searchCatalogDataset(query: string, limit = 40): Promise<CatalogHits> {
  const w = getWorker()
  if (w) {
    try {
      return (await call(w, { type: 'search', q: query, limit }))!
    } catch (e) {
      if ((e as Error).message !== 'worker_failed') throw e
    }
  }
  return searchCatalogHits(await loadCatalog(), query, limit)
}

/**
 * Warm the catalogue (and the offline cache) in the background, but only on a good,
 * non-metered-looking connection — never on 2G/3G or with Data Saver on.
 */
export function prefetchCatalogWhenIdle(): void {
  if (typeof window === 'undefined' || !navigator.onLine) return
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (conn?.saveData || (conn?.effectiveType && conn.effectiveType !== '4g')) return
  const run = () => {
    const w = getWorker()
    if (w) void call(w, { type: 'warm' }).catch(() => {})
    else void loadCatalog().catch(() => {})
  }
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  if (ric) ric(run, { timeout: 8000 })
  else window.setTimeout(run, 4000)
  ensureOfflineCopy()
}

/**
 * On the very first visit the catalogue is downloaded before the service worker controls
 * the page, so it is not in the offline cache yet. Once the worker takes control, request
 * it again (normally answered from the browser's HTTP cache) so the service worker stores it.
 */
export function ensureOfflineCopy(): void {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  if (!sw) return
  const store = () => void fetch(CATALOG_URL).catch(() => {})
  if (sw.controller) return // already controlled: the regular fetch is cached by the service worker
  sw.addEventListener('controllerchange', store, { once: true })
}
