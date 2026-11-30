// @vitest-environment node
/**
 * Runs the real migration in an embedded Postgres (PGlite) with a minimal
 * stand-in for Supabase's auth schema, then exercises RLS and create_bill().
 */
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
// Every migration, in filename (timestamp) order.
const migrations = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, MIGRATIONS), 'utf8'))
const ALICE = '11111111-1111-1111-1111-111111111111'
const BOB = '22222222-2222-2222-2222-222222222222'
let db: PGlite

const SUPABASE_STUB = `
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public, auth, extensions to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
  insert into auth.users values ('${ALICE}'), ('${BOB}');
`

async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role;')
  }
}

const items = (extra: object[] = []) => JSON.stringify([
  { medicine_name_snapshot: 'Item A', unit_price_snapshot: 10.0, quantity: 3, price_source: 'manual' },
  { medicine_name_snapshot: 'Item B', unit_price_snapshot: 85.5, quantity: 0.5, price_source: 'manual' },
  ...extra,
])
const createBill = (id: string, pct: number, its = items()) =>
  db.query<Record<string, string>>('select * from public.create_bill($1, $2, $3, now(), $4::jsonb)', [id, 'Rahim', pct, its])

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm } })
  await db.exec(SUPABASE_STUB)
  for (const m of migrations) await db.exec(m)
}, 60_000)

describe('database schema', () => {
  it('create_bill recomputes totals on the server (half-up rounding)', async () => {
    const { rows } = await as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-000000000001', 10))
    expect(rows[0]).toMatchObject({ user_id: ALICE, subtotal: '72.75', discount_percent: '10.00', discount_amount: '7.28', final_amount: '65.47' })
    const its = await as(ALICE, () => db.query<Record<string, string>>('select medicine_name_snapshot, subtotal from bill_items order by position'))
    expect(its.rows).toEqual([{ medicine_name_snapshot: 'Item A', subtotal: '30.00' }, { medicine_name_snapshot: 'Item B', subtotal: '42.75' }])
  })

  it('handles 0% and 100% discounts', async () => {
    const zero = await as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-000000000002', 0))
    expect(zero.rows[0]).toMatchObject({ discount_amount: '0.00', final_amount: '72.75' })
    const full = await as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-000000000003', 100))
    expect(full.rows[0]).toMatchObject({ discount_amount: '72.75', final_amount: '0.00' })
  })

  it('is idempotent for the same bill id', async () => {
    await as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-000000000002', 0))
    const { rows } = await as(ALICE, () => db.query('select count(*)::int as n from bills'))
    expect(rows[0]).toEqual({ n: 3 })
  })

  it('rejects invalid discounts, quantities and empty bills', async () => {
    await expect(as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f1', 101))).rejects.toThrow(/between 0 and 100/)
    await expect(as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f2', -1))).rejects.toThrow(/between 0 and 100/)
    await expect(as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f3', 0, '[]'))).rejects.toThrow(/1–500 items/)
    await expect(as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f4', 0, items([{ medicine_name_snapshot: 'X', unit_price_snapshot: 5, quantity: 0 }])))).rejects.toThrow(/invalid item/)
    await expect(as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f5', 0, items([{ medicine_name_snapshot: 'X', unit_price_snapshot: -5, quantity: 1 }])))).rejects.toThrow(/invalid item/)
  })

  it('requires authentication', async () => {
    await expect(as(null, () => createBill('aaaaaaaa-0000-0000-0000-0000000000f6', 0))).rejects.toThrow(/permission denied|not authenticated/)
  })

  it('isolates bills between users (RLS)', async () => {
    await as(BOB, () => createBill('bbbbbbbb-0000-0000-0000-000000000001', 5))
    const aliceSees = await as(ALICE, () => db.query<{ id: string }>('select id from bills'))
    const bobSees = await as(BOB, () => db.query<{ id: string }>('select id from bills'))
    expect(aliceSees.rows).toHaveLength(3)
    expect(bobSees.rows.map((r) => r.id)).toEqual(['bbbbbbbb-0000-0000-0000-000000000001'])
    const bobItems = await as(BOB, () => db.query('select * from bill_items'))
    expect(bobItems.rows).toHaveLength(2)
    // Bob cannot delete or forge Alice's bills
    await as(BOB, () => db.query(`delete from bills where id = 'aaaaaaaa-0000-0000-0000-000000000001'`))
    expect((await as(ALICE, () => db.query('select id from bills'))).rows).toHaveLength(3)
    await expect(as(BOB, () => db.query(
      `insert into bills (user_id, subtotal, discount_amount, final_amount) values ('${ALICE}', 1, 0, 1)`,
    ))).rejects.toThrow(/row-level security/)
    // Re-sending Alice's bill id as Bob must not leak or overwrite it
    await expect(as(BOB, () => createBill('aaaaaaaa-0000-0000-0000-000000000001', 0))).rejects.toThrow(/duplicate key|bills_pkey/)
  })

  it('makes saved bills immutable and enforces consistent totals', async () => {
    await as(ALICE, () => db.query(`update bills set final_amount = 1 where id = 'aaaaaaaa-0000-0000-0000-000000000001'`))
    const { rows } = await as(ALICE, () => db.query<{ final_amount: string }>(`select final_amount from bills where id = 'aaaaaaaa-0000-0000-0000-000000000001'`))
    expect(rows[0].final_amount).toBe('65.47') // no update policy → unchanged
    await expect(db.query(`insert into bills (user_id, subtotal, discount_amount, final_amount) values ('${ALICE}', 100, 10, 50)`)).rejects.toThrow(/bills_final_consistent/)
  })

  it('keeps price snapshots when catalogue prices change', async () => {
    const med = await db.query<{ id: string }>(
      `insert into medicines (brand_name, strength, mrp, source, verified_at) values ('Catalog Med', '5 mg', 20.00, 'catalog', now()) returning id`)
    const id = med.rows[0].id
    await as(ALICE, () => createBill('aaaaaaaa-0000-0000-0000-000000000010', 0, JSON.stringify([
      { medicine_id: id, medicine_name_snapshot: 'Catalog Med', unit_price_snapshot: 20, quantity: 2, price_source: 'catalog' },
      { medicine_id: 'not-a-real-id', medicine_name_snapshot: 'Ghost', unit_price_snapshot: 1, quantity: 1, price_source: 'manual' },
    ])))
    await db.query(`update medicines set mrp = 35.00 where id = $1`, [id])
    const { rows } = await as(ALICE, () => db.query<Record<string, string | null>>(
      `select medicine_id, unit_price_snapshot, subtotal from bill_items where bill_id = 'aaaaaaaa-0000-0000-0000-000000000010' order by position`))
    expect(rows).toEqual([
      { medicine_id: id, unit_price_snapshot: '20.00', subtotal: '40.00' },
      { medicine_id: null, unit_price_snapshot: '1.00', subtotal: '1.00' }, // unknown ids are dropped, not trusted
    ])
  })

  it('lets everyone read the catalogue but not write it, and hides the search cache', async () => {
    expect((await as(null, () => db.query('select * from medicines'))).rows.length).toBeGreaterThan(0)
    await expect(as(ALICE, () => db.query(`insert into medicines (brand_name) values ('x')`))).rejects.toThrow(/row-level security/)
    await db.query(`insert into medicine_search_cache (query_key, provider, results) values ('k', 'oushodh', '[]')`)
    expect((await as(ALICE, () => db.query('select * from medicine_search_cache'))).rows).toHaveLength(0)
  })

  it('stores invoice numbers and how each row was sold', async () => {
    const { rows } = await as(ALICE, () => db.query<Record<string, string>>(
      `select * from public.create_bill($1, null, 0, now(), $2::jsonb, 7)`,
      ['aaaaaaaa-0000-0000-0000-000000000020', JSON.stringify([
        { medicine_name_snapshot: 'Napa', unit_price_snapshot: 8, quantity: 3, price_source: 'catalog',
          pack_size_snapshot: "500's pack", pack_price_snapshot: 400, units_per_pack: 500, sell_units: 10, dosage_form_snapshot: 'Tablet' },
      ])]))
    expect(rows[0]).toMatchObject({ invoice_no: 7, invoice_series: 'A', final_amount: '24.00' })
    const dev = await as(ALICE, () => db.query<Record<string, string>>(
      `select * from public.create_bill(gen_random_uuid(), null, 0, now(), '[{"medicine_name_snapshot":"x","unit_price_snapshot":1,"quantity":1}]'::jsonb, 7, 'D')`))
    expect(dev.rows[0]).toMatchObject({ invoice_no: 7, invoice_series: 'D' }) // same number, different series: no clash
    await expect(as(ALICE, () => db.query(`select public.create_bill(gen_random_uuid(), null, 0, now(), '[{"medicine_name_snapshot":"x","unit_price_snapshot":1,"quantity":1}]'::jsonb, 1, 'Z')`))).rejects.toThrow(/invoice_series/)
    const items = await as(ALICE, () => db.query<Record<string, unknown>>(
      `select pack_size_snapshot, pack_price_snapshot, units_per_pack, sell_units, dosage_form_snapshot from bill_items where bill_id = 'aaaaaaaa-0000-0000-0000-000000000020'`))
    expect(items.rows).toEqual([{ pack_size_snapshot: "500's pack", pack_price_snapshot: '400.00', units_per_pack: 500, sell_units: 10, dosage_form_snapshot: 'Tablet' }])
    await expect(as(ALICE, () => db.query(`select public.create_bill(gen_random_uuid(), null, 0, now(), '[{"medicine_name_snapshot":"x","unit_price_snapshot":1,"quantity":1}]'::jsonb, -1)`))).rejects.toThrow(/invoice_no/)
  })

  it('rate-limits live searches per user, and only the server can check the limit', async () => {
    const results: boolean[] = []
    for (let n = 0; n < 4; n++) {
      const { rows } = await db.query<{ ok: boolean }>(`select public.medicine_search_allow($1, 3, 100) as ok`, [BOB])
      results.push(rows[0].ok)
    }
    expect(results).toEqual([true, true, true, false]) // 4th call in the same minute is refused
    // 5th search today with a daily cap of 5 is allowed, the 6th is refused
    expect((await db.query<{ ok: boolean }>(`select public.medicine_search_allow($1, 100, 5) as ok`, [BOB])).rows[0].ok).toBe(true)
    expect((await db.query<{ ok: boolean }>(`select public.medicine_search_allow($1, 100, 5) as ok`, [BOB])).rows[0].ok).toBe(false)
    await expect(as(ALICE, () => db.query(`select public.medicine_search_allow('${ALICE}', 30, 1000)`))).rejects.toThrow(/permission denied/)
    expect((await as(ALICE, () => db.query('select * from medicine_search_rate'))).rows).toHaveLength(0)
  })

  it('loads the generated medicinedb seed into the medicines table', async () => {
    await db.exec(readFileSync(new URL('../seed/medicinedb.sql', import.meta.url), 'utf8'))
    const { rows } = await db.query<{ n: number; priced: number }>(`select count(*)::int as n, count(mrp)::int as priced from medicines where external_id like 'medicinedb:%'`)
    expect(rows[0].n).toBe(17586)
    expect(rows[0].priced).toBe(17586 - 3188)
    const napa = await db.query<Record<string, string>>(
      `select brand_name, manufacturer, mrp, pack_size, units_per_pack from medicines where search_text ilike '%napa%' and search_text ilike '%tablet%' and strength = '500mg' and brand_name = 'Napa'`)
    expect(napa.rows).toEqual([{ brand_name: 'Napa', manufacturer: 'Beximco Pharmaceuticals Ltd.', mrp: '400.00', pack_size: "500's pack", units_per_pack: 500 }])
    // Re-running the seed updates in place instead of duplicating.
    await db.exec(readFileSync(new URL('../seed/medicinedb.sql', import.meta.url), 'utf8'))
    expect((await db.query<{ n: number }>(`select count(*)::int as n from medicines where external_id like 'medicinedb:%'`)).rows[0].n).toBe(17586)
  }, 60_000)

  it('supports multi-token catalogue search via search_text', async () => {
    const { rows } = await db.query<{ brand_name: string }>(`select brand_name from medicines where search_text ilike '%catalog%' and search_text ilike '%5 mg%'`)
    expect(rows.map((r) => r.brand_name)).toEqual(['Catalog Med'])
  })
})
