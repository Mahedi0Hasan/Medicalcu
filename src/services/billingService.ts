import type { Bill, BillItem, InvoiceSeries, PriceSource } from '../types'
import { isUuid, uid } from '../utils/id'
import { computeTotals, lineSubtotal } from '../utils/money'
import { KEYS, readJSON, writeJSON } from '../utils/storage'
import { supabase } from './supabase'

/* ------------------------------ construction ----------------------------- */

export function buildBill(
  items: BillItem[],
  discountPercent: number,
  opts: { userId?: string | null; customerName?: string; now?: Date; invoiceNo?: number; invoiceSeries?: InvoiceSeries } = {},
): Bill {
  if (items.length === 0) throw new Error('A bill needs at least one medicine')
  return {
    id: uid(),
    userId: opts.userId ?? null,
    customerName: opts.customerName?.trim() || undefined,
    invoiceNo: opts.invoiceNo,
    invoiceSeries: opts.invoiceNo ? (opts.invoiceSeries ?? (opts.userId ? 'A' : 'D')) : undefined,
    // Snapshot the items: later price changes never alter a saved bill.
    items: items.map((i) => ({ ...i })),
    createdAt: (opts.now ?? new Date()).toISOString(),
    synced: false,
    ...computeTotals(items, discountPercent),
  }
}

/* ------------------------------ invoice numbers --------------------------- */

/** "#0007" for account bills, "D-0007" for bills saved on a device while signed out. */
export function formatInvoiceNo(n: number | undefined, series?: InvoiceSeries, fallbackId?: string): string {
  if (n) return `${series === 'D' ? 'D-' : '#'}${String(n).padStart(4, '0')}`
  return fallbackId ? `#${fallbackId.slice(0, 8).toUpperCase()}` : ''
}

/**
 * Next running invoice number. Signed-in bills use the account series (#0001…), signed-out
 * bills the device series (D-0001…), so moving device bills into an account never creates
 * a duplicate number — and never changes a number already printed on a receipt.
 */
export function nextInvoice(userId: string | null): { invoiceNo: number; invoiceSeries: InvoiceSeries } {
  const series: InvoiceSeries = userId ? 'A' : 'D'
  const counters = readJSON<Record<string, number>>(KEYS.invoiceCounter, {})
  const key = series === 'A' ? userId! : 'device'
  const used = listLocalBills()
    .filter((b) => (series === 'A' ? b.userId === userId && (b.invoiceSeries ?? 'A') === 'A' : b.invoiceSeries === 'D'))
    .map((b) => b.invoiceNo ?? 0)
  const next = Math.max(counters[key] ?? 0, 0, ...used) + 1
  writeJSON(KEYS.invoiceCounter, { ...counters, [key]: next })
  return { invoiceNo: next, invoiceSeries: series }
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
      b.invoiceNo ? `${formatInvoiceNo(b.invoiceNo, b.invoiceSeries)} ${b.invoiceNo}` : '',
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
  pack_price_snapshot?: number | string | null
  units_per_pack?: number | null
  sell_units?: number | null
  dosage_form_snapshot?: string | null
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
  invoice_no?: number | null
  invoice_series?: string | null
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
    invoiceNo: row.invoice_no ?? undefined,
    invoiceSeries: row.invoice_no ? (row.invoice_series === 'D' ? 'D' : 'A') : undefined,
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
        // Restore how the row was sold so the 10/20/30… choice still works after "copy to calculator".
        dosageForm: i.dosage_form_snapshot ?? undefined,
        packPricePaisa: i.pack_price_snapshot === null || i.pack_price_snapshot === undefined ? undefined : toPaisa(i.pack_price_snapshot),
        unitsPerPack: i.units_per_pack ?? null,
        sellUnits: i.sell_units ?? null,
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
    p_invoice_no: bill.invoiceNo ?? null,
    p_invoice_series: bill.invoiceSeries ?? 'A',
    p_items: bill.items.map((i, position) => ({
      // Only catalogue/Oushodh medicines have a row in `medicines` (the RPC re-checks this).
      medicine_id: (i.source === 'catalog' || i.source === 'oushodh') && isUuid(i.medicineId) ? i.medicineId : null,
      medicine_name_snapshot: i.name,
      generic_name_snapshot: i.genericName ?? null,
      strength_snapshot: i.strength || null,
      pack_size_snapshot: i.packSize || null,
      // How one quantity was sold: whole pack (sell_units null) or N tablets of a pack.
      pack_price_snapshot: i.packPricePaisa === undefined ? null : toTaka(i.packPricePaisa),
      units_per_pack: i.unitsPerPack ?? null,
      sell_units: i.sellUnits ?? null,
      dosage_form_snapshot: i.dosageForm ?? null,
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

const PAGE = 500
const MAX_BILLS = 20_000

/** Every bill of the signed-in account, newest first, fetched page by page. */
export async function fetchCloudBills(): Promise<Bill[]> {
  if (!supabase) return []
  const out: Bill[] = []
  for (let from = 0; from < MAX_BILLS; from += PAGE) {
    const { data, error } = await supabase
      .from('bills')
      .select('id,user_id,customer_name,subtotal,discount_percent,discount_amount,final_amount,created_at,invoice_no,invoice_series,bill_items(*)')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...(data as DbBill[]).map(fromDb))
    if (data.length < PAGE) break
  }
  return out
}

export async function deleteCloudBill(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('bills').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** Bills a given viewer may see on this device: their own, plus bills saved without an account. */
export function visibleBills(all: Bill[], userId: string | null): Bill[] {
  return all.filter((b) => b.userId === null || b.userId === userId)
}

/** Bills saved on this device while signed out (they belong to no account yet). */
export function deviceOnlyBills(): Bill[] {
  return listLocalBills().filter((b) => b.userId === null)
}

/**
 * Two-way sync for a signed-in user:
 *  1. replay deletions made offline,
 *  2. upload THIS user's bills that were saved offline (idempotent: ids are client UUIDs),
 *  3. download the account's bills and keep a local copy for offline viewing.
 * Bills saved while signed out are never uploaded automatically: on a shared phone they
 * may belong to someone else. `claimDeviceBills` uploads them only when the user asks.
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

  for (const bill of listLocalBills().filter((b) => !b.synced && b.userId === userId)) {
    try {
      saveLocalBill(await pushBill(bill))
    } catch (e) {
      errors.push(String(e))
    }
  }

  const cloud = await fetchCloudBills()
  const cloudIds = new Set(cloud.map((b) => b.id))
  // Keep unsynced local bills, plus bills of other accounts used on this device.
  const keep = listLocalBills().filter((b) => !cloudIds.has(b.id) && (!b.synced || b.userId !== userId))
  writeLocalBills([...cloud, ...keep])
  return { bills: visibleBills(listLocalBills(), userId), errors }
}

/** Explicitly move bills saved while signed out into the signed-in account. */
export async function claimDeviceBills(userId: string, ids?: string[]): Promise<{ moved: number; errors: string[] }> {
  const errors: string[] = []
  let moved = 0
  for (const bill of deviceOnlyBills().filter((b) => !ids || ids.includes(b.id))) {
    const owned = { ...bill, userId }
    saveLocalBill(owned)
    try {
      saveLocalBill(await pushBill(owned))
      moved++
    } catch (e) {
      errors.push(String(e)) // stays as an unsynced bill of this user; next sync retries
    }
  }
  return { moved, errors }
}

/** On sign-out, drop the cached copies of that account's synced bills from this device. */
export function forgetAccountBills(userId: string): void {
  writeLocalBills(listLocalBills().filter((b) => !(b.userId === userId && b.synced)))
}
