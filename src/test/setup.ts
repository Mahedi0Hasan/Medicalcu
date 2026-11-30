import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// Serve the real bundled catalogue to code that fetches it (jsdom has no server).
const catalogJson = readFileSync(resolve(process.cwd(), 'public/data/medicines-catalog.json'), 'utf8')

beforeEach(() => {
  if (typeof window === 'undefined') return
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).endsWith('/data/medicines-catalog.json')
      ? Promise.resolve(new Response(catalogJson, { headers: { 'content-type': 'application/json' } }))
      : realFetch(input, init),
  )
})

afterEach(() => {
  if (typeof window === 'undefined') return
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})
