import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BillItem } from '../types'

// A tiny in-memory stand-in for the Supabase client: just enough for billingService.
const db = vi.hoisted(() => ({ bills: [] as Record<string, unknown>[], failRpc: false }))
vi.mock('./supabase', () => {
  const round2 = (n: number) => Math.round(n * 100) / 100
  const supabase = {
    rpc: async (_fn: string, p: { p_bill_id: string; p_discount_percent: number; p_customer_name: string | null; p_created_at: string; p_items: Record<string, number | string | null>[] }) => {
      if (db.failRpc) return { data: null, error: { message: 'network down' } }
      const subtotal = round2(p.p_items.reduce((s, i) => s + round2(Number(i.unit_price_snapshot) * Number(i.quantity)), 0))
      const discount = round2((subtotal * p.p_discount_percent) / 100)
      const row = {
        id: p.p_bill_id, user_id: 'user-1', customer_name: p.p_customer_name, subtotal, discount_percent: p.p_discount_percent,
        discount_amount: discount, final_amount: round2(subtotal - discount), created_at: p.p_created_at,
        bill_items: p.p_items.map((i, n) => ({ ...i, id: `bi-${n}` })),
      }
      if (!db.bills.some((b) => b.id === row.id)) db.bills.push(row)
      return { data: row, error: null }
    },
    from: () => ({
      select: () => ({ order: () => ({ limit: async () => ({ data: db.bills, error: null }) }) }),
      delete: () => ({ eq: async (_c: string, id: string) => { db.bills = db.bills.filter((b) => b.id !== id); return { error: null } } }),
    }),
  }
  return { supabase, isSupabaseConfigured: true }
})

import {
  buildBill, deleteLocalBill, fromDb, getLocalBill, listLocalBills, pushBill,
  saveLocalBill, searchBills, syncBills, toRpcPayload,
} from './billingService'

const items: BillItem[] = [
  { id: 'a', medicineId: 'demo-1', name: 'DemoPara', genericName: 'Paracetamol', strength: '500 mg', packSize: '10', unitPricePaisa: 1000, quantity: 3, source: 'demo' },
  { id: 'b', medicineId: null, name: 'Custom Cream', strength: '15 g', packSize: '1 tube', unitPricePaisa: 8550, quantity: 0.5, source: 'manual' },
]

beforeEach(() => {
  db.bills = []
  db.failRpc = false
})

describe('building a bill', () => {
  it('computes totals and snapshots items', () => {
    const bill = buildBill(items, 10, { customerName: '  Rahim  ' })
    expect(bill.subtotalPaisa).toBe(3000 + 4275)
    expect(bill.discountAmountPaisa).toBe(728) // 727.5 → 728
    expect(bill.finalAmountPaisa).toBe(7275 - 728)
    expect(bill.customerName).toBe('Rahim')
    items[0].unitPricePaisa = 9999 // mutating the source must not change the saved bill
    expect(bill.items[0].unitPricePaisa).toBe(1000)
    items[0].unitPricePaisa = 1000
  })
  it('refuses an empty bill', () => expect(() => buildBill([], 0)).toThrow())
})

describe('local saved bills', () => {
  it('saves, retrieves, searches and deletes', () => {
    const b1 = buildBill(items, 0, { customerName: 'Karim', now: new Date('2026-11-01T10:00:00Z') })
    const b2 = buildBill([items[0]], 5, { now: new Date('2026-11-02T10:00:00Z') })
    saveLocalBill(b1)
    saveLocalBill(b2)
    expect(listLocalBills().map((b) => b.id)).toEqual([b2.id, b1.id]) // newest first
    expect(getLocalBill(b1.id)?.items).toHaveLength(2)
    expect(searchBills(listLocalBills(), 'karim').map((b) => b.id)).toEqual([b1.id])
    expect(searchBills(listLocalBills(), 'custom cream')).toHaveLength(1)
    expect(searchBills(listLocalBills(), '2026-11-02')).toHaveLength(1)
    expect(searchBills(listLocalBills(), '')).toHaveLength(2)
    deleteLocalBill(b1.id, false)
    expect(listLocalBills().map((b) => b.id)).toEqual([b2.id])
  })
})

describe('cloud mapping', () => {
  it('sends only real catalogue ids as medicine_id', () => {
    const payload = toRpcPayload(buildBill(items, 0))
    expect(payload.p_items.map((i) => i.medicine_id)).toEqual([null, null])
    expect(payload.p_items[1]).toMatchObject({ unit_price_snapshot: 85.5, quantity: 0.5, subtotal: 42.75, price_source: 'manual' })
  })
  it('round-trips a saved bill from the database shape', async () => {
    const bill = buildBill(items, 12.5)
    const pushed = await pushBill(bill)
    expect(pushed.synced).toBe(true)
    const back = fromDb(db.bills[0] as never)
    expect(back.finalAmountPaisa).toBe(bill.finalAmountPaisa)
    expect(back.items.map((i) => [i.name, i.unitPricePaisa, i.quantity])).toEqual([['DemoPara', 1000, 3], ['Custom Cream', 8550, 0.5]])
  })
  it('syncs offline bills up and saved bills down', async () => {
    const offline = buildBill(items, 0)
    saveLocalBill(offline)
    const { bills, errors } = await syncBills('user-1')
    expect(errors).toEqual([])
    expect(bills.map((b) => [b.id, b.synced])).toEqual([[offline.id, true]])
    expect(db.bills).toHaveLength(1)
    // idempotent: syncing again does not duplicate
    await syncBills('user-1')
    expect(db.bills).toHaveLength(1)
  })
  it('keeps bills locally when the cloud save fails', async () => {
    db.failRpc = true
    const bill = buildBill(items, 0)
    saveLocalBill(bill)
    const { errors } = await syncBills('user-1')
    expect(errors[0]).toMatch(/network down/)
    expect(getLocalBill(bill.id)?.synced).toBe(false)
  })
  it('replays deletions made while offline', async () => {
    const bill = await pushBill(buildBill(items, 0))
    saveLocalBill(bill)
    deleteLocalBill(bill.id, true)
    await syncBills('user-1')
    expect(db.bills).toHaveLength(0)
  })
})
