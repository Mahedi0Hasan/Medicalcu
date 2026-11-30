import { useMemo, useState } from 'react'
import { BillingTable } from '../../components/BillingTable/BillingTable'
import { BillSummary } from '../../components/BillSummary/BillSummary'
import { PrintableBill } from '../../components/BillSummary/PrintableBill'
import { Modal } from '../../components/common/Modal'
import { Toast } from '../../components/common/Toast'
import { useToast } from '../../hooks/useToast'
import { DiscountCalculator } from '../../components/DiscountCalculator/DiscountCalculator'
import { MedicineForm, type MedicineFormValues } from '../../components/MedicineSearch/MedicineForm'
import { MedicineSearch } from '../../components/MedicineSearch/MedicineSearch'
import { useAuth } from '../../hooks/auth'
import { useSettings } from '../../hooks/settings'
import { canSellByUnits, medicineToItem, useBill } from '../../hooks/useBill'
import { sellLabel } from '../../utils/sellLabel'
import { packPriceFromBundle } from '../../utils/units'
import { usePrint } from '../../hooks/usePrint'
import { buildBill, formatInvoiceNo, nextInvoice, pushBill, saveLocalBill } from '../../services/billingService'
import { saveManualMedicine } from '../../services/medicineApi'
import { supabase } from '../../services/supabase'
import type { BillItem, Medicine } from '../../types'
import { downloadBill } from '../../utils/pdf'

type ManualState = { prefill: Partial<MedicineFormValues> } | null

export function Dashboard() {
  const { t, lang } = useSettings()
  const { user } = useAuth()
  const { state, dispatch, totals, discountError } = useBill()
  const [manual, setManual] = useState<ManualState>(null)
  const [editing, setEditing] = useState<BillItem | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [saving, setSaving] = useState(false)
  const [searchRefresh, setSearchRefresh] = useState(0)
  const { toast, show, dismiss } = useToast()
  const { printData, print } = usePrint()

  const addedIds = useMemo(() => new Set(state.items.map((i) => i.medicineId).filter((x): x is string => !!x)), [state.items])
  // Built on demand so the printed/PDF timestamp is the moment the user clicks.
  const makePreview = () => ({ items: state.items, ...totals, createdAt: new Date().toISOString(), customerName: customerName.trim() || undefined })

  const onSelect = (m: Medicine) => {
    if (m.pricePaisa === null) {
      // No listed price: let the user type one in, prefilled with the medicine details.
      setManual({ prefill: { brandName: m.brandName, genericName: m.genericName, strength: m.strength, dosageForm: m.dosageForm, manufacturer: m.manufacturer, packSize: m.packSize } })
      return
    }
    dispatch({ type: 'add', item: medicineToItem(m) })
  }

  const onManualSubmit = (v: MedicineFormValues) => {
    let medicineId: string | null = null
    if (v.remember) {
      medicineId = saveManualMedicine({
        brandName: v.brandName, genericName: v.genericName, strength: v.strength, dosageForm: v.dosageForm,
        manufacturer: v.manufacturer, packSize: v.packSize, pricePaisa: v.pricePaisa, unitsPerPack: v.unitsPerPack,
      }).id
      setSearchRefresh((n) => n + 1)
    }
    dispatch({
      type: 'add',
      item: {
        medicineId, name: v.brandName, genericName: v.genericName || undefined, strength: v.strength, packSize: v.packSize,
        dosageForm: v.dosageForm || undefined, unitPricePaisa: v.pricePaisa, packPricePaisa: v.pricePaisa,
        unitsPerPack: v.unitsPerPack, sellUnits: null, quantity: v.quantity, source: 'manual',
      },
    })
    setManual(null)
  }

  const onEditSubmit = (v: MedicineFormValues) => {
    if (!editing) return
    const priceChanged = v.pricePaisa !== editing.unitPricePaisa
    // The price field holds the price of the selected unit (pack or N tablets); keep the pack price in step.
    const packPricePaisa = !priceChanged
      ? editing.packPricePaisa
      : editing.sellUnits && canSellByUnits(editing)
        ? packPriceFromBundle(v.pricePaisa, editing.unitsPerPack!, editing.sellUnits)
        : v.pricePaisa
    dispatch({
      type: 'update',
      id: editing.id,
      // A hand-edited price is no longer the source's listed price.
      patch: { name: v.brandName, strength: v.strength, packSize: v.packSize, unitPricePaisa: v.pricePaisa, packPricePaisa, quantity: v.quantity, ...(priceChanged ? { source: 'manual' as const } : {}) },
    })
    setEditing(null)
  }

  /** Saves the current bill (device first, then cloud) and returns it, with its invoice number. */
  const saveCurrent = async () => {
    if (state.items.length === 0 || discountError) return null
    setSaving(true)
    let bill = buildBill(state.items, totals.discountPercent, { userId: user?.id ?? null, customerName, ...nextInvoice(user?.id ?? null) })
    saveLocalBill(bill)
    let msg = t('billSavedLocal')
    if (user && supabase && navigator.onLine) {
      try {
        bill = await pushBill(bill)
        saveLocalBill(bill)
        msg = t('billSavedCloud')
      } catch (e) {
        console.error('Cloud save failed; bill kept on device and will sync later.', e)
      }
    }
    setSaving(false)
    show(`${msg} · ${formatInvoiceNo(bill.invoiceNo, bill.invoiceSeries)}`)
    dispatch({ type: 'clear' })
    setCustomerName('')
    return bill
  }

  const onSave = () => void saveCurrent()
  // The receipt carries the real invoice number because the bill is saved first.
  const onSaveAndPrint = async () => {
    const bill = await saveCurrent()
    if (bill) print(bill)
  }

  const onPdf = () => downloadBill(makePreview(), t, lang).catch((e) => show(String(e), 'error'))

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <h1 className="sr-only">{t('pageCalculator')}</h1>
      <div className="min-w-0 space-y-5">
        <MedicineSearch addedIds={addedIds} onSelect={onSelect} onManual={(q) => setManual({ prefill: { brandName: q } })} refreshKey={searchRefresh} />
        <BillingTable
          items={state.items}
          onQuantity={(id, quantity) => dispatch({ type: 'update', id, patch: { quantity } })}
          onSellUnits={(id, units) => dispatch({ type: 'setSellUnits', id, units })}
          onEdit={setEditing}
          onRemove={(id) => {
            const index = state.items.findIndex((i) => i.id === id)
            const item = state.items[index]
            dispatch({ type: 'remove', id })
            // Undo brings back only this row, never discarding medicines added since.
            if (item) show(t('itemRemoved'), 'ok', { label: t('undo'), onClick: () => dispatch({ type: 'reinsert', item, index }) })
          }}
          onClear={() => {
            const before = state
            dispatch({ type: 'clear' })
            show(t('billCleared'), 'ok', { label: t('undo'), onClick: () => dispatch({ type: 'unclear', state: before }) })
          }}
        />
      </div>
      <aside className="min-w-0 space-y-5 lg:sticky lg:top-20 lg:self-start">
        <DiscountCalculator value={state.discountInput} error={discountError} totals={totals} onChange={(value) => dispatch({ type: 'setDiscount', value })} />
        <BillSummary
          totals={totals}
          disabled={state.items.length === 0 || discountError}
          saving={saving}
          customerName={customerName}
          onCustomerName={setCustomerName}
          onSave={onSave}
          onSaveAndPrint={onSaveAndPrint}
          onPrint={() => print(makePreview())}
          onPdf={onPdf}
        />
      </aside>

      <Modal open={!!manual} title={t('manualEntry')} onClose={() => setManual(null)}>
        {manual && <MedicineForm mode="add" initial={manual.prefill} onSubmit={onManualSubmit} onCancel={() => setManual(null)} />}
      </Modal>
      <Modal open={!!editing} title={t('edit')} onClose={() => setEditing(null)}>
        {editing && (
          <MedicineForm
            mode="edit"
            priceLabel={`${t('priceForSelected')}: ${sellLabel(editing, lang, t('wholePack'))} (৳)`}
            initial={{ brandName: editing.name, strength: editing.strength, packSize: editing.packSize, pricePaisa: editing.unitPricePaisa, quantity: editing.quantity }}
            onSubmit={onEditSubmit}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>
      <PrintableBill bill={printData} />
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
