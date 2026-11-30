import { ClipboardList, Pencil, Trash2 } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import type { BillItem } from '../../types'
import { formatTaka, lineSubtotal } from '../../utils/money'
import { Card } from '../common/Card'
import { SourceBadge } from '../common/SourceBadge'
import { QuantityStepper } from './QuantityStepper'
import { SellUnitSelect } from './SellUnitSelect'
import { sellLabel } from '../../utils/sellLabel'

interface Props {
  items: BillItem[]
  onQuantity: (id: string, q: number) => void
  onSellUnits: (id: string, units: number | null) => void
  onEdit: (item: BillItem) => void
  onRemove: (id: string) => void
  onClear: () => void
}

export function BillingTable({ items, onQuantity, onSellUnits, onEdit, onRemove, onClear }: Props) {
  const { t, lang } = useSettings()
  const label = (i: BillItem) => `${i.name} ${i.strength}`.trim()

  return (
    <Card
      title={
        <>
          {t('billTitle')}
          {items.length > 0 && (
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
              {lang === 'bn' ? `${items.length.toLocaleString('bn-BD')} ${t('items')}` : `${items.length} ${t('items')}`}
            </span>
          )}
        </>
      }
      icon={<ClipboardList className="h-4 w-4" />}
      actions={
        items.length > 0 && (
          <button type="button" className="btn-ghost text-red-600 hover:bg-red-50" onClick={onClear}>
            <Trash2 className="h-4 w-4" /> {t('clearBill')}
          </button>
        )
      }
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <div className="rounded-full bg-brand-50 p-3 text-brand-600"><ClipboardList className="h-6 w-6" /></div>
          <p className="max-w-xs text-sm text-slate-500">{t('emptyBill')}</p>
        </div>
      ) : (
        <>
          {/* Desktop / tablet table */}
          <div className="-mx-4 hidden overflow-x-auto sm:-mx-5 md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-2 font-medium">{t('medicineName')}</th>
                  <th className="px-2 py-2 font-medium">{t('sellAs')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('price')}</th>
                  <th className="px-2 py-2 text-center font-medium">{t('quantity')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('subtotal')}</th>
                  <th className="px-5 py-2"><span className="sr-only">{t('actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60" data-testid="bill-row">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{i.name}</p>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {i.strength}
                        <SourceBadge source={i.source} />
                      </p>
                    </td>
                    <td className="px-2 py-3"><SellUnitSelect item={i} onChange={(u) => onSellUnits(i.id, u)} label={label(i)} /></td>
                    <td className="px-2 py-3 text-right tabular-nums">{formatTaka(i.unitPricePaisa, lang)}</td>
                    <td className="px-2 py-3 text-center"><QuantityStepper value={i.quantity} onChange={(q) => onQuantity(i.id, q)} label={label(i)} /></td>
                    <td className="px-2 py-3 text-right font-semibold tabular-nums" data-testid="row-subtotal">{formatTaka(lineSubtotal(i.unitPricePaisa, i.quantity), lang)}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn-icon" onClick={() => onEdit(i)} aria-label={`${t('edit')} ${label(i)}`}><Pencil className="h-4 w-4" /></button>
                        <button type="button" className="btn-icon hover:bg-red-50 hover:text-red-600" onClick={() => onRemove(i.id)} aria-label={`${t('delete')} ${label(i)}`}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {items.map((i) => (
              <li key={i.id} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{i.name} <span className="font-normal text-slate-500">{i.strength}</span></p>
                    <p className="text-xs text-slate-500">{sellLabel(i, lang, t('wholePack'))} · {formatTaka(i.unitPricePaisa, lang)}</p>
                    <div className="mt-1"><SourceBadge source={i.source} /></div>
                    <div className="mt-2"><SellUnitSelect item={i} onChange={(u) => onSellUnits(i.id, u)} label={`${label(i)} (m)`} /></div>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="btn-icon" onClick={() => onEdit(i)} aria-label={`${t('edit')} ${label(i)} (m)`}><Pencil className="h-4 w-4" /></button>
                    <button type="button" className="btn-icon hover:bg-red-50 hover:text-red-600" onClick={() => onRemove(i.id)} aria-label={`${t('delete')} ${label(i)} (m)`}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <QuantityStepper value={i.quantity} onChange={(q) => onQuantity(i.id, q)} label={`${label(i)} (m)`} />
                  <p className="font-bold tabular-nums text-slate-900">{formatTaka(lineSubtotal(i.unitPricePaisa, i.quantity), lang)}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
