import { Download, Loader2, Printer, Save } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import type { BillTotals } from '../../types'
import { formatTaka } from '../../utils/money'

interface Props {
  totals: BillTotals
  disabled: boolean
  saving: boolean
  customerName: string
  onCustomerName: (v: string) => void
  onSave: () => void
  onSaveAndPrint: () => void
  onPrint: () => void
  onPdf: () => void
}

export function BillSummary({ totals, disabled, saving, customerName, onCustomerName, onSave, onSaveAndPrint, onPrint, onPdf }: Props) {
  const { t, lang } = useSettings()
  return (
    <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 text-white shadow-lg" aria-label={t('billSummary')}>
      <div className="p-5">
        <p className="text-sm font-medium text-brand-100">{t('billSummary')}</p>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between text-brand-50"><dt>{t('grandTotal')}</dt><dd className="tabular-nums" data-testid="grand-total">{formatTaka(totals.subtotalPaisa, lang)}</dd></div>
          <div className="flex justify-between text-brand-50"><dt>{t('discountAmount')} ({lang === 'bn' ? totals.discountPercent.toLocaleString('bn-BD') : totals.discountPercent}%)</dt><dd className="tabular-nums">−{formatTaka(totals.discountAmountPaisa, lang)}</dd></div>
        </dl>
        <div className="mt-4 border-t border-white/20 pt-4">
          <p className="text-xs uppercase tracking-wider text-brand-100">{t('finalPayable')}</p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight" data-testid="final-amount">{formatTaka(totals.finalAmountPaisa, lang)}</p>
        </div>
      </div>
      <div className="space-y-3 bg-black/10 p-4">
        <input
          className="w-full rounded-xl border-0 bg-white/15 px-3 py-2.5 text-sm text-white placeholder:text-brand-100 outline-none ring-1 ring-white/20 focus:ring-2 focus:ring-white/60"
          placeholder={t('customerName')}
          value={customerName}
          onChange={(e) => onCustomerName(e.target.value)}
          aria-label={t('customerName')}
          maxLength={80}
        />
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={onSaveAndPrint} disabled={disabled || saving} className="col-span-3 flex items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-brand-800 transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} {t('saveAndPrint')}
          </button>
          {[
            { key: 'saveBill', label: t('saveOnly'), icon: Save, onClick: onSave, off: disabled || saving },
            { key: 'print', label: t('printBill'), icon: Printer, onClick: onPrint, off: disabled },
            { key: 'pdf', label: t('downloadPdf'), icon: Download, onClick: onPdf, off: disabled },
          ].map(({ key, label, icon: Icon, onClick, off }) => (
            <button
              key={key}
              type="button"
              onClick={onClick}
              disabled={off}
              aria-label={key === 'saveBill' ? t('saveBill') : undefined}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white/15 py-2.5 text-sm font-semibold ring-1 ring-white/25 transition hover:bg-white/25 disabled:opacity-40"
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
