import type { Bill, BillItem, PriceSource } from '../types'
import { isUuid, uid } from '../utils/id'
import { computeTotals, lineSubtotal } from '../utils/money'
import { KEYS, readJSON, writeJSON } from '../utils/storage'
import { sellLabelEn } from '../utils/units'
import { supabase } from './supabase'

/* ------------------------------ construction ----------------------------- */

export function buildBill(
  items: BillItem[],
  discountPercent: number,
  opts: { userId?: string | null; customerName?: string; now?: Date } = {},
): Bill {
  if (items.length === 0) throw new Error('A bill needs at least one medicine')
  return {
    id: uid(),
    userId: opts.userId ?? null,
    customerName: opts.customerName?.trim() || undefined,
    // Snapshot the items: later price changes never alter a saved bill.
    items: items.map((i) => ({ ...i })),
    createdAt: (opts.now ?? new Date()).toISOString(),
    synced: false,
    ...computeTotals(items, discountPercent),
  }
}

/* ------------------------------ local store ------------------------------ */

export function listLocalBills(): Bill[] {
  return readJSON<Bill[]>(KEYS.bills, []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function writeLocalBills(bills: Bill[]) {
  writeJSON(KEYS.bills, bills)
}

export function saveLocalBill(bill: Bill): void {
  writeLocalBills([bill, ...listLocalBills().filter((b) => b.id !== bill.id)])
}

export function getLocalBill(id: string): Bill | undefined {
  return listLocalBills().find((b) => b.id === id)
}

function pendingDeletes(): string[] {
  return readJSON<string[]>(KEYS.deletedBills, [])
}

export function deleteLocalBill(id: string, rememberForSync: boolean): void {
  writeLocalBills(listLocalBills().filter((b) => b.id !== id))
  if (rememberForSync) writeJSON(KEYS.deletedBills, [...new Set([...pendingDeletes(), id])])
}

/* ------------------------------ search ----------------------------------- */

export function searchBills(bills: Bill[], query: string): Bill[] {
  const q = query.trim().toLowerCase()
  if (!q) return bills
  return bills.filter((b) => {
    const hay = [
      b.customerName ?? '',
      (b.finalAmountPaisa / 100).toFixed(2),
      (b.subtotalPaisa / 100).toFixed(2),
      b.createdAt.slice(0, 10),
      ...b.items.map((i) => `${i.name} ${i.genericName ?? ''} ${i.strength}`),
    ]
      .join(' ')
      .toLowerCase()
    return q.split(/\s+/).every((t) => hay.includes(t))
  })
}

/* ------------------------------ cloud (Supabase) ------------------------- */

const toPaisa = (v: unknown) => Math.round(Number(v) * 100)
const toTaka = (paisa: number) => Number((paisa / 100).toFixed(2))

interface DbItem {
  id: string
  medicine_id: string | null
  medicine_name_snapshot: string
  generic_name_snapshot: string | null
  strength_snapshot: string | null
  pack_size_snapshot: string | null
  unit_price_snapshot: number | string
  quantity: number | string
  price_source: string | null
  position: number
}
interface DbBill {
  id: string
  user_id: string
  customer_name: string | null
  subtotal: number | string
  discount_percent: number | string
  discount_amount: number | string
  final_amount: number | string
  created_at: string
  bill_items: DbItem[]
}

export function fromDb(row: DbBill): Bill {
  return {
    id: row.id,
    userId: row.user_id,
    customerName: row.customer_name ?? undefined,
    subtotalPaisa: toPaisa(row.subtotal),
    discountPercent: Number(row.discount_percent),
    discountAmountPaisa: toPaisa(row.discount_amount),
    finalAmountPaisa: toPaisa(row.final_amount),
    createdAt: row.created_at,
    synced: true,
    items: [...(row.bill_items ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        id: i.id,
        medicineId: i.medicine_id,
        name: i.medicine_name_snapshot,
        genericName: i.generic_name_snapshot ?? undefined,
        strength: i.strength_snapshot ?? '',
        packSize: i.pack_size_snapshot ?? '',
        unitPricePaisa: toPaisa(i.unit_price_snapshot),
        quantity: Number(i.quantity),
        source: (i.price_source ?? 'manual') as PriceSource,
      })),
  }
}

/** Payload for the `create_bill` RPC. Totals are recomputed and checked on the server. */
export function toRpcPayload(bill: Bill) {
  return {
    p_bill_id: bill.id,
    p_customer_name: bill.customerName ?? null,
    p_discount_percent: bill.discountPercent,
    p_created_at: bill.createdAt,
    p_items: bill.items.map((i, position) => ({
      // Only catalogue/Oushodh medicines have a row in `medicines` (the RPC re-checks this).
      medicine_id: (i.source === 'catalog' || i.source === 'oushodh') && isUuid(i.medicineId) ? i.medicineId : null,
      medicine_name_snapshot: i.name,
      generic_name_snapshot: i.genericName ?? null,
      strength_snapshot: i.strength || null,
      // What one quantity meant: "10 tablets" or the whole pack size.
      pack_size_snapshot: sellLabelEn(i) || null,
      unit_price_snapshot: toTaka(i.unitPricePaisa),
      quantity: i.quantity,
      subtotal: toTaka(lineSubtotal(i.unitPricePaisa, i.quantity)),
      price_source: i.source,
      position,
    })),
  }
}

export async function pushBill(bill: Bill): Promise<Bill> {
  if (!supabase) throw new Error('Supabase not configured')
  const { data, error } = await supabase.rpc('create_bill', toRpcPayload(bill))
  if (error) throw new Error(error.message)
  const serverFinal = toPaisa((data as { final_amount: number | string } | null)?.final_amount ?? NaN)
  if (serverFinal !== bill.finalAmountPaisa) {
    throw new Error(`Server total mismatch (client ${bill.finalAmountPaisa}, server ${serverFinal})`)
  }
  return { ...bill, userId: (data as { user_id: string }).user_id, synced: true }
}

export async function fetchCloudBills(): Promise<Bill[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('bills')
    .select('id,user_id,customer_name,subtotal,discount_percent,discount_amount,final_amount,created_at,bill_items(*)')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw new Error(error.message)
  return (data as DbBill[]).map(fromDb)
}

export async function deleteCloudBill(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('bills').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Two-way sync for a signed-in user:
 *  1. replay deletions made offline,
 *  2. upload bills saved offline (idempotent: bill ids are client-generated UUIDs),
 *  3. download the account's bills and keep a local copy for offline viewing.
 */
export async function syncBills(userId: string): Promise<{ bills: Bill[]; errors: string[] }> {
  const errors: string[] = []
  const deletes = pendingDeletes()
  const remaining: string[] = []
  for (const id of deletes) {
    try {
      await deleteCloudBill(id)
    } catch (e) {
      remaining.push(id)
      errors.push(String(e))
    }
  }
  writeJSON(KEYS.deletedBills, remaining)

  for (const bill of listLocalBills().filter((b) => !b.synced && (b.userId === null || b.userId === userId))) {
    try {
      saveLocalBill(await pushBill({ ...bill, userId }))
    } catch (e) {
      errors.push(String(e))
    }
  }

  const cloud = await fetchCloudBills()
  const cloudIds = new Set(cloud.map((b) => b.id))
  // Keep unsynced local bills, plus bills of other accounts used on this device.
  const keep = listLocalBills().filter((b) => !cloudIds.has(b.id) && (!b.synced || b.userId !== userId))
  writeLocalBills([...cloud, ...keep])
  return { bills: listLocalBills().filter((b) => b.userId === userId || b.userId === null), errors }
}
