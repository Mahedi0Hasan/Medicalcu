import { describe, expect, it } from 'vitest'
import { DEMO_MEDICINES } from '../data/demoMedicines'
import { computeTotals } from '../utils/money'
import { billReducer, EMPTY_BILL, medicineToItem, type BillState } from './useBill'

const para = DEMO_MEDICINES[0] // ৳10.00
const ome = DEMO_MEDICINES[2] // ৳50.00
const manual = { medicineId: null, name: 'Custom', strength: '5 mg', packSize: '1 box', unitPricePaisa: 12345, quantity: 1, source: 'manual' as const }

const run = (...actions: Parameters<typeof billReducer>[1][]) => actions.reduce<BillState>(billReducer, EMPTY_BILL)

describe('bill reducer', () => {
  it('adds multiple medicines', () => {
    const s = run({ type: 'add', item: medicineToItem(para) }, { type: 'add', item: medicineToItem(ome, 2) }, { type: 'add', item: manual })
    expect(s.items).toHaveLength(3)
    expect(computeTotals(s.items, 0).subtotalPaisa).toBe(1000 + 10000 + 12345)
  })
  it('merges a repeated catalogue medicine into one row', () => {
    const s = run({ type: 'add', item: medicineToItem(para) }, { type: 'add', item: medicineToItem(para) })
    expect(s.items).toHaveLength(1)
    expect(s.items[0].quantity).toBe(2)
  })
  it('never merges manual rows', () => {
    expect(run({ type: 'add', item: manual }, { type: 'add', item: manual }).items).toHaveLength(2)
  })
  it('edits quantity and details', () => {
    let s = run({ type: 'add', item: medicineToItem(para) })
    s = billReducer(s, { type: 'update', id: s.items[0].id, patch: { quantity: 2.5 } })
    expect(computeTotals(s.items, 0).subtotalPaisa).toBe(2500)
    s = billReducer(s, { type: 'update', id: s.items[0].id, patch: { unitPricePaisa: 1200, source: 'manual' } })
    expect(computeTotals(s.items, 0).subtotalPaisa).toBe(3000)
    expect(s.items[0].source).toBe('manual')
  })
  it('removes a medicine and recalculates', () => {
    let s = run({ type: 'add', item: medicineToItem(para) }, { type: 'add', item: medicineToItem(ome) })
    s = billReducer(s, { type: 'remove', id: s.items[0].id })
    expect(s.items.map((i) => i.name)).toEqual([ome.brandName])
    expect(computeTotals(s.items, 0).subtotalPaisa).toBe(5000)
  })
  it('clears the whole bill', () => {
    const s = run({ type: 'add', item: medicineToItem(para) }, { type: 'setDiscount', value: '10' }, { type: 'clear' })
    expect(s).toEqual(EMPTY_BILL)
  })
  it('loads a saved bill with fresh row ids', () => {
    const s = run({ type: 'add', item: medicineToItem(para) })
    const loaded = billReducer(EMPTY_BILL, { type: 'load', bill: { items: s.items, discountPercent: 5 } })
    expect(loaded.items[0].id).not.toBe(s.items[0].id)
    expect(loaded.discountInput).toBe('5')
  })
  it('refuses to add a medicine without a price', () => {
    expect(() => medicineToItem({ ...para, pricePaisa: null })).toThrow()
  })
})
