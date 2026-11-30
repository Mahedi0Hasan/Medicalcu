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
import { medicineToItem, useBill } from '../../hooks/useBill'
import { usePrint } from '../../hooks/usePrint'
import { buildBill, pushBill, saveLocalBill } from '../../services/billingService'
import { saveManualMedicine } from '../../services/medicineApi'
import { supabase } from '../../services/supabase'
import type { BillItem, Medicine } from '../../types'
import { downloadBillPdf } from '../../utils/pdf'

type ManualState = { prefill: Partial<MedicineFormValues> } | null

export function Dashboard() {
  const { t } = useSettings()
  const { user } = useAuth()
  const { state, dispatch, totals, discountError } = useBill()
  const [manual, setManual] = useState<ManualState>(null)
  const [editing, setEditing] = useState<BillItem | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [saving, setSaving] = useState(false)
  const [searchRefresh, setSearchRefresh] = useState(0)
  const { toast, show } = useToast()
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
        manufacturer: v.manufacturer, packSize: v.packSize, pricePaisa: v.pricePaisa,
      }).id
      setSearchRefresh((n) => n + 1)
    }
    dispatch({
      type: 'add',
      item: { medicineId, name: v.brandName, genericName: v.genericName || undefined, strength: v.strength, packSize: v.packSize, unitPricePaisa: v.pricePaisa, quantity: v.quantity, source: 'manual' },
    })
    setManual(null)
  }

  const onEditSubmit = (v: MedicineFormValues) => {
    if (!editing) return
    const priceChanged = v.pricePaisa !== editing.unitPricePaisa
    dispatch({
      type: 'update',
      id: editing.id,
      // A hand-edited price is no longer the source's listed price.
      patch: { name: v.brandName, strength: v.strength, packSize: v.packSize, unitPricePaisa: v.pricePaisa, quantity: v.quantity, ...(priceChanged ? { source: 'manual' as const } : {}) },
    })
    setEditing(null)
  }

  const onSave = async () => {
    if (state.items.length === 0 || discountError) return
    setSaving(true)
    const bill = buildBill(state.items, totals.discountPercent, { userId: user?.id ?? null, customerName })
    saveLocalBill(bill)
    let msg = t('billSavedLocal')
    if (user && supabase && navigator.onLine) {
      try {
        saveLocalBill(await pushBill(bill))
        msg = t('billSavedCloud')
      } catch (e) {
        console.error('Cloud save failed; bill kept on device and will sync later.', e)
      }
    }
    setSaving(false)
    show(msg)
    dispatch({ type: 'clear' })
    setCustomerName('')
  }

  const onPdf = () => downloadBillPdf(makePreview()).catch((e) => show(String(e), 'error'))

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <MedicineSearch addedIds={addedIds} onSelect={onSelect} onManual={(q) => setManual({ prefill: { brandName: q } })} refreshKey={searchRefresh} />
        <BillingTable
          items={state.items}
          onQuantity={(id, quantity) => dispatch({ type: 'update', id, patch: { quantity } })}
          onEdit={setEditing}
          onRemove={(id) => dispatch({ type: 'remove', id })}
          onClear={() => dispatch({ type: 'clear' })}
        />
      </div>
      <aside className="min-w-0 space-y-5 lg:sticky lg:top-20 lg:self-start">
        <DiscountCalculator value={state.discountInput} error={discountError} totals={totals} onChange={(value) => dispatch({ type: 'setDiscount', value })} />
        <BillSummary
          totals={totals}
          itemCount={state.items.length}
          disabled={state.items.length === 0 || discountError}
          saving={saving}
          customerName={customerName}
          onCustomerName={setCustomerName}
          onSave={onSave}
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
            initial={{ brandName: editing.name, strength: editing.strength, packSize: editing.packSize, pricePaisa: editing.unitPricePaisa, quantity: editing.quantity }}
            onSubmit={onEditSubmit}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>
      <PrintableBill bill={printData} />
      <Toast toast={toast} />
    </div>
  )
}
