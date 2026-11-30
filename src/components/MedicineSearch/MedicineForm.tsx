import { useState, type FormEvent } from 'react'
import { useSettings } from '../../hooks/settings'
import { paisaToInput, parseQuantity, parseTakaToPaisa } from '../../utils/money'

export interface MedicineFormValues {
  brandName: string
  genericName: string
  strength: string
  dosageForm: string
  manufacturer: string
  packSize: string
  pricePaisa: number
  quantity: number
  unitsPerPack: number | null
  remember: boolean
}

interface Props {
  initial?: Partial<Omit<MedicineFormValues, 'remember'>>
  mode: 'add' | 'edit'
  /** Overrides the price field label, e.g. "Price for 10 tablets (৳)". */
  priceLabel?: string
  onSubmit: (v: MedicineFormValues) => void
  onCancel: () => void
}

/** Used for manual entry and for editing a bill row. */
export function MedicineForm({ initial = {}, mode, priceLabel, onSubmit, onCancel }: Props) {
  const { t } = useSettings()
  const [f, setF] = useState({
    brandName: initial.brandName ?? '',
    genericName: initial.genericName ?? '',
    strength: initial.strength ?? '',
    dosageForm: initial.dosageForm ?? '',
    manufacturer: initial.manufacturer ?? '',
    packSize: initial.packSize ?? '',
    price: initial.pricePaisa !== undefined ? paisaToInput(initial.pricePaisa) : '',
    quantity: initial.quantity !== undefined ? String(initial.quantity) : '1',
    unitsPerPack: initial.unitsPerPack ? String(initial.unitsPerPack) : '',
    remember: mode === 'add',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const pricePaisa = parseTakaToPaisa(f.price)
    const quantity = parseQuantity(f.quantity)
    if (!f.brandName.trim()) errs.brandName = t('required')
    if (pricePaisa === null) errs.price = t('invalidPrice')
    if (quantity === null) errs.quantity = t('invalidQty')
    const units = f.unitsPerPack.trim() === '' ? null : /^\d{1,4}$/.test(f.unitsPerPack.trim()) && Number(f.unitsPerPack) > 0 ? Number(f.unitsPerPack) : NaN
    if (Number.isNaN(units)) errs.unitsPerPack = t('invalidQty')
    setErrors(errs)
    if (Object.keys(errs).length) return
    onSubmit({
      brandName: f.brandName.trim(),
      genericName: f.genericName.trim(),
      strength: f.strength.trim(),
      dosageForm: f.dosageForm.trim(),
      manufacturer: f.manufacturer.trim(),
      packSize: f.packSize.trim(),
      pricePaisa: pricePaisa!,
      quantity: quantity!,
      unitsPerPack: units,
      remember: f.remember,
    })
  }

  const field = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className={`input ${errors[k] ? 'input-error' : ''}`}
        value={f[k] as string}
        onChange={set(k)}
        aria-invalid={!!errors[k]}
        {...props}
      />
      {errors[k] && <span className="mt-1 block text-xs text-red-600">{errors[k]}</span>}
    </label>
  )

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {field('brandName', `${t('medicineName')} *`, { autoComplete: 'off' })}
      <div className="grid grid-cols-2 gap-3">
        {mode === 'add' && field('genericName', t('genericName'))}
        {field('strength', t('strength'), { placeholder: '500 mg' })}
        {mode === 'add' && field('dosageForm', t('dosageForm'), { placeholder: 'Tablet' })}
        {field('packSize', t('packSize'), { placeholder: '10 tablets' })}
        {mode === 'add' && field('manufacturer', t('manufacturer'))}
      </div>
      {mode === 'add' && field('unitsPerPack', t('unitsPerPackField'), { inputMode: 'numeric', placeholder: '10' })}
      <div className="grid grid-cols-2 gap-3">
        {field('price', `${priceLabel ?? t('pricePerPack')} *`, { inputMode: 'decimal', placeholder: '0.00' })}
        {field('quantity', `${t('quantityLong')} *`, { inputMode: 'decimal' })}
      </div>
      {mode === 'add' && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={f.remember} onChange={set('remember')} className="h-4 w-4 accent-brand-600" />
          {t('saveToMyList')}
        </label>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn-primary">{mode === 'add' ? t('add') : t('save')}</button>
      </div>
    </form>
  )
}
