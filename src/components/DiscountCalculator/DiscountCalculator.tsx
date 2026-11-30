import { Percent } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import type { BillTotals } from '../../types'
import { formatTaka } from '../../utils/money'
import { Card } from '../common/Card'

const PRESETS = [0, 5, 10, 12, 15]

interface Props {
  value: string
  error: boolean
  totals: BillTotals
  onChange: (v: string) => void
}

export function DiscountCalculator({ value, error, totals, onChange }: Props) {
  const { t, lang } = useSettings()
  return (
    <Card title={t('discountTitle')} icon={<Percent className="h-4 w-4" />}>
      <label className="block">
        <span className="label">{t('discountPercent')}</span>
        <div className="relative">
          <input
            className={`input h-12 pr-10 text-lg font-semibold tabular-nums ${error ? 'input-error' : ''}`}
            inputMode="decimal"
            placeholder="0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={error}
            aria-describedby={error ? 'discount-error' : undefined}
            data-testid="discount-input"
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-semibold text-slate-400">%</span>
        </div>
      </label>
      {error && <p id="discount-error" className="mt-1 text-xs text-red-600" role="alert">{t('discountInvalid')}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p === 0 ? '' : String(p))}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${!error && totals.discountPercent === p ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {p}%
          </button>
        ))}
      </div>
      <dl className="mt-4 space-y-1.5 text-sm">
        <div className="flex justify-between text-slate-600"><dt>{t('originalSubtotal')}</dt><dd className="tabular-nums">{formatTaka(totals.subtotalPaisa, lang)}</dd></div>
        <div className="flex justify-between text-slate-600"><dt>{t('discountPercent')}</dt><dd className="tabular-nums">{lang === 'bn' ? totals.discountPercent.toLocaleString('bn-BD') : totals.discountPercent}%</dd></div>
        <div className="flex justify-between text-red-600"><dt>{t('discountAmount')}</dt><dd className="tabular-nums" data-testid="discount-amount">−{formatTaka(totals.discountAmountPaisa, lang)}</dd></div>
      </dl>
    </Card>
  )
}
