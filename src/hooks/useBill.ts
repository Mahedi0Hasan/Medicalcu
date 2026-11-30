import { useEffect, useMemo, useReducer } from 'react'
import type { Bill, BillItem, Medicine } from '../types'
import { uid } from '../utils/id'
import { computeTotals, parseDiscountPercent } from '../utils/money'
import { KEYS, readJSON, writeJSON } from '../utils/storage'

export interface BillState {
  items: BillItem[]
  discountInput: string
}

export type BillAction =
  | { type: 'add'; item: Omit<BillItem, 'id'> }
  | { type: 'update'; id: string; patch: Partial<Omit<BillItem, 'id'>> }
  | { type: 'remove'; id: string }
  | { type: 'clear' }
  | { type: 'setDiscount'; value: string }
  | { type: 'load'; bill: Pick<Bill, 'items' | 'discountPercent'> }

export const EMPTY_BILL: BillState = { items: [], discountInput: '' }

export function billReducer(state: BillState, action: BillAction): BillState {
  switch (action.type) {
    case 'add': {
      // Adding the same catalogue/demo medicine again bumps its quantity instead of duplicating the row.
      const existing = action.item.medicineId
        ? state.items.find(
            (i) => i.medicineId === action.item.medicineId && i.unitPricePaisa === action.item.unitPricePaisa,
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
    case 'remove':
      return { ...state, items: state.items.filter((i) => i.id !== action.id) }
    case 'clear':
      return EMPTY_BILL
    case 'setDiscount':
      return { ...state, discountInput: action.value }
    case 'load':
      return {
        items: action.bill.items.map((i) => ({ ...i, id: uid('item') })),
        discountInput: action.bill.discountPercent ? String(action.bill.discountPercent) : '',
      }
  }
}

export function medicineToItem(m: Medicine, quantity = 1): Omit<BillItem, 'id'> {
  if (m.pricePaisa === null) throw new Error('Medicine has no price')
  return {
    medicineId: m.id,
    name: m.brandName,
    genericName: m.genericName || undefined,
    strength: m.strength,
    packSize: m.packSize,
    unitPricePaisa: m.pricePaisa,
    quantity,
    source: m.source,
  }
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
