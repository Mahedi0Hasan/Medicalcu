// Supabase Edge Function: medicine-search
// POST { q: string } → { results: Medicine[], provider: 'oushodh' | 'catalog', notice?: string }
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createOushodhProvider, readOushodhConfig } from './_shared/oushodh.ts'
import { normalizeQuery, searchMedicines } from './_shared/search.ts'
import type { MedicineDTO, ProviderMedicine, Store } from './_shared/types.ts'

// Only the app's own sites may call this from a browser. Override with the ALLOWED_ORIGINS secret.
const DEFAULT_ORIGINS = 'https://medicalcu.vercel.app,https://medicine-calculator-bd.vercel.app,http://localhost:5173,http://localhost:4173'
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean)
// Vercel preview deployments of this project (e.g. medicine-calculator-abc123-smartorder-bd.vercel.app).
const PREVIEW_ORIGIN = new RegExp(Deno.env.get('ALLOWED_ORIGIN_PATTERN') || '^https://medicine-calculator-[a-z0-9-]+-smartorder-bd\\.vercel\\.app$')
const PER_MINUTE = Number(Deno.env.get('SEARCH_LIMIT_PER_MINUTE') || 30)
const PER_DAY = Number(Deno.env.get('SEARCH_LIMIT_PER_DAY') || 1000)

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const allow = ALLOWED_ORIGINS.includes('*') ? '*' : ALLOWED_ORIGINS.includes(origin) || PREVIEW_ORIGIN.test(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

interface Row {
  id: string; brand_name: string; generic_name: string | null; strength: string | null; dosage_form: string | null
  manufacturer: string | null; pack_size: string | null; units_per_pack: number | null; mrp: number | string | null; source: 'oushodh' | 'catalog'; verified_at: string | null
}
const COLS = 'id,brand_name,generic_name,strength,dosage_form,manufacturer,pack_size,units_per_pack,mrp,source,verified_at'
const toDTO = (r: Row): MedicineDTO => ({
  id: r.id, brandName: r.brand_name, genericName: r.generic_name ?? '', strength: r.strength ?? '',
  dosageForm: r.dosage_form ?? '', manufacturer: r.manufacturer ?? '', packSize: r.pack_size ?? '',
  pricePaisa: r.mrp === null ? null : Math.round(Number(r.mrp) * 100), unitsPerPack: r.units_per_pack,
  source: r.source, verifiedAt: r.verified_at,
})

const store: Store = {
  async getCache(key) {
    const { data } = await admin.from('medicine_search_cache').select('results,fetched_at').eq('query_key', key).maybeSingle()
    return data ? { results: data.results as MedicineDTO[], fetchedAt: data.fetched_at } : null
  },
  async putCache(key, results) {
    const { error } = await admin.from('medicine_search_cache')
      .upsert({ query_key: key, provider: 'oushodh', results, fetched_at: new Date().toISOString() })
    if (error) throw error
  },
  async upsertProviderMedicines(rows: ProviderMedicine[]) {
    if (rows.length === 0) return []
    const { data, error } = await admin.from('medicines').upsert(
      rows.map((r) => ({
        source: 'oushodh', external_id: r.externalId, brand_name: r.brandName, generic_name: r.genericName || null,
        strength: r.strength || null, dosage_form: r.dosageForm || null, manufacturer: r.manufacturer || null,
        pack_size: r.packSize || null, units_per_pack: r.unitsPerPack, mrp: r.mrp, verified_at: r.verifiedAt, updated_at: new Date().toISOString(),
      })),
      { onConflict: 'source,external_id' },
    ).select(`${COLS},external_id`)
    if (error) throw error
    // Keep the provider's relevance order.
    const rank = new Map(rows.map((r, i) => [r.externalId, i]))
    return (data as (Row & { external_id: string })[])
      .sort((a, b) => (rank.get(a.external_id) ?? 0) - (rank.get(b.external_id) ?? 0))
      .map(toDTO)
  },
  async searchCatalog(query, limit) {
    // Every token must match (brand, generic, strength, manufacturer, dosage form).
    let q = admin.from('medicines').select(COLS)
    for (const tok of query.split(' ').filter(Boolean).slice(0, 5)) {
      q = q.ilike('search_text', `%${tok.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
    }
    const { data, error } = await q.order('brand_name').limit(limit)
    if (error) throw error
    return (data as Row[]).map(toDTO)
  },
}

const config = readOushodhConfig((k) => Deno.env.get(k))
const provider = config ? createOushodhProvider(config, { timeoutMs: 8000, retries: 2 }) : null

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers })

  let body: { q?: unknown }
  try {
    body = await req.json()
  } catch {
    return new Response(JSON.stringify({ error: 'invalid_json' }), { status: 400, headers })
  }
  const query = normalizeQuery(body.q)
  if (!query) return new Response(JSON.stringify({ error: 'query must be 2–100 characters' }), { status: 400, headers })

  // Per-user limit (the gateway already verified the JWT; read the user id from it).
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: who } = await admin.auth.getUser(token)
  if (!who?.user) return new Response(JSON.stringify({ error: 'sign_in_required' }), { status: 401, headers })
  const { data: allowed, error: limitErr } = await admin.rpc('medicine_search_allow', { p_user: who.user.id, p_per_minute: PER_MINUTE, p_per_day: PER_DAY })
  if (limitErr) console.error('rate limit check failed', limitErr)
  else if (allowed === false) {
    return new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429, headers: { ...headers, 'Retry-After': '60' } })
  }

  try {
    const result = await searchMedicines(query, { store, provider, log: console.error })
    return new Response(JSON.stringify(result), { headers: { ...headers, 'Cache-Control': 'private, max-age=60' } })
  } catch (e) {
    console.error('medicine-search failed', e)
    return new Response(JSON.stringify({ error: 'search_failed' }), { status: 502, headers })
  }
})
