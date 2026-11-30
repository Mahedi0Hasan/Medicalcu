/// <reference lib="webworker" />
// Builds and searches the 17k-medicine catalogue off the main thread, so typing stays smooth on budget phones.
import { buildCatalog, CATALOG_URL, searchCatalogHits, type Catalog } from './catalogDataset'

let catalog: Promise<Catalog> | null = null
const load = () =>
  (catalog ??= fetch(CATALOG_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`catalogue HTTP ${r.status}`)
      return r.json()
    })
    .then(buildCatalog)
    .catch((e) => {
      catalog = null // allow a retry
      throw e
    }))

export type WorkerRequest = { id: number; type: 'warm' } | { id: number; type: 'search'; q: string; limit?: number }

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data
  try {
    const cat = await load()
    if (msg.type === 'warm') self.postMessage({ id: msg.id, ok: true })
    else self.postMessage({ id: msg.id, ok: true, hits: searchCatalogHits(cat, msg.q, msg.limit) })
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
