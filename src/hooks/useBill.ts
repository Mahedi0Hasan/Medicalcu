import { useEffect, useMemo, useReducer } from 'react'
import type { Bill, BillItem, Medicine } from '../types'
import { uid } from '../utils/id'
import { computeTotals, parseDiscountPercent } from '../utils/money'
import { bundlePricePaisa, isCountableForm } from '../utils/units'
import { KEYS, readJSON, writeJSON } from '../utils/storage'

export interface BillState {
  items: BillItem[]
  discountInput: string
}

export type BillAction =
  | { type: 'add'; item: Omit<BillItem, 'id'> }
  | { type: 'update'; id: string; patch: Partial<Omit<BillItem, 'id'>> }
  | { type: 'remove'; id: string }
  | { type: 'setSellUnits'; id: string; units: number | null }
  | { type: 'clear' }
  | { type: 'restore'; state: BillState }
  /** Undo a row removal: put just that item back where it was. */
  | { type: 'reinsert'; item: BillItem; index: number }
  /** Undo "clear bill": bring the old rows back, keeping anything added since. */
  | { type: 'unclear'; state: BillState }
  | { type: 'setDiscount'; value: string }
  | { type: 'load'; bill: Pick<Bill, 'items' | 'discountPercent'> }

export const EMPTY_BILL: BillState = { items: [], discountInput: '' }

export function billReducer(state: BillState, action: BillAction): BillState {
  switch (action.type) {
    case 'add': {
      // Adding the same catalogue/demo medicine again bumps its quantity instead of duplicating the row.
      const existing = action.item.medicineId
        ? state.items.find(
            (i) =>
              i.medicineId === action.item.medicineId &&
              i.unitPricePaisa === action.item.unitPricePaisa &&
              (i.sellUnits ?? null) === (action.item.sellUnits ?? null),
          )
        : undefined
      if (existing) {
        return {
          ...state,
          items: state.items.map((i) =>
            i.id === existing.id ? { ...i, quantity: Number((i.quantity + action.item.quantity).toFixed(3)) } : i,
          ),
        }
      }
      return { ...state, items: [...state.items, { ...action.item, id: uid('item') }] }
    }
    case 'update':
      return { ...state, items: state.items.map((i) => (i.id === action.id ? { ...i, ...action.patch } : i)) }
    case 'setSellUnits':
      return {
        ...state,
        items: state.items.map((i) => (i.id === action.id ? withSellUnits(i, action.units) : i)),
      }
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) }
    case 'clear':
      return EMPTY_BILL
    case 'restore':
      return action.state
    case 'reinsert': {
      if (state.items.some((i) => i.id === action.item.id)) return state
      const items = [...state.items]
      items.splice(Math.min(action.index, items.length), 0, action.item)
      return { ...state, items }
    }
    case 'unclear': {
      const ids = new Set(state.items.map((i) => i.id))
      return {
        items: [...action.state.items.filter((i) => !ids.has(i.id)), ...state.items],
        discountInput: state.discountInput || action.state.discountInput,
      }
    }
    case 'setDiscount':
      return { ...state, discountInput: action.value }
    case 'load':
      return {
        items: action.bill.items.map((i) => ({ ...i, id: uid('item') })),
        discountInput: action.bill.discountPercent ? String(action.bill.discountPercent) : '',
      }
  }
}

/** Can this item be sold by a number of tablets (needs a pack price and a known tablet count)? */
export function canSellByUnits(i: Pick<BillItem, 'packPricePaisa' | 'unitsPerPack'>): boolean {
  return typeof i.packPricePaisa === 'number' && typeof i.unitsPerPack === 'number' && i.unitsPerPack > 0
}

/** Switch an item between "whole pack" (null) and "N tablets", re-deriving its price from the pack price. */
export function withSellUnits<T extends Omit<BillItem, 'id'>>(item: T, units: number | null): T {
  if (units === null || !canSellByUnits(item)) {
    return { ...item, sellUnits: null, unitPricePaisa: item.packPricePaisa ?? item.unitPricePaisa }
  }
  return { ...item, sellUnits: units, unitPricePaisa: bundlePricePaisa(item.packPricePaisa!, item.unitsPerPack!, units) }
}

/**
 * Bill row for a medicine. Tablets/capsules with a known pack count are sold
 * by 10 by default (one strip); everything else by the whole pack.
 */
export function medicineToItem(m: Medicine, quantity = 1, sellUnits?: number | null): Omit<BillItem, 'id'> {
  if (m.pricePaisa === null) throw new Error('Medicine has no price')
  const base: Omit<BillItem, 'id'> = {
    medicineId: m.id,
    name: m.brandName,
    genericName: m.genericName || undefined,
    strength: m.strength,
    packSize: m.packSize,
    dosageForm: m.dosageForm || undefined,
    unitPricePaisa: m.pricePaisa,
    packPricePaisa: m.pricePaisa,
    unitsPerPack: isCountableForm(m.dosageForm) ? (m.unitsPerPack ?? null) : null,
    sellUnits: null,
    quantity,
    source: m.source,
  }
  const units = sellUnits !== undefined ? sellUnits : base.unitsPerPack && base.unitsPerPack >= 10 ? 10 : null
  return withSellUnits(base, units)
}

export function useBill(persistKey: string | null = KEYS.draft) {
  const [state, dispatch] = useReducer(billReducer, undefined, () =>
    persistKey ? readJSON<BillState>(persistKey, EMPTY_BILL) : EMPTY_BILL,
  )

  useEffect(() => {
    if (persistKey) writeJSON(persistKey, state)
  }, [state, persistKey])

  const parsedDiscount = parseDiscountPercent(state.discountInput)
  const discountError = parsedDiscount === null
  const totals = useMemo(
    () => computeTotals(state.items, parsedDiscount ?? 0),
    [state.items, parsedDiscount],
  )

  return { state, dispatch, totals, discountError }
}
