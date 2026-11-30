import { useSettings } from '../../hooks/settings'
import { canSellByUnits } from '../../hooks/useBill'
import type { BillItem } from '../../types'
import { formatNumber, formatTaka } from '../../utils/money'
import { bundlePricePaisa, SELL_OPTIONS, unitWord } from '../../utils/units'

/** "10 tablets" / "১০ ট্যাবলেট", or the pack size when sold by the whole pack. */
export function sellLabel(i: Pick<BillItem, 'sellUnits' | 'dosageForm' | 'packSize'>, lang: 'en' | 'bn', wholePack = 'Whole pack'): string {
  if (i.sellUnits) return `${formatNumber(i.sellUnits, lang)} ${unitWord(i.dosageForm, lang, i.sellUnits)}`
  return i.packSize || wholePack
}

export function SellUnitSelect({ item, onChange, label }: { item: BillItem; onChange: (units: number | null) => void; label: string }) {
  const { t, lang } = useSettings()
  if (!canSellByUnits(item)) return <span className="text-slate-600">{item.packSize || '—'}</span>
  const pack = item.packPricePaisa!
  const per = item.unitsPerPack!
  return (
    <select
      className="max-w-[13rem] rounded-lg border border-slate-200 bg-white py-1.5 pl-2 pr-7 text-xs font-medium text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
      value={item.sellUnits ?? 'pack'}
      onChange={(e) => onChange(e.target.value === 'pack' ? null : Number(e.target.value))}
      aria-label={`${t('sellAs')} ${label}`}
    >
      <option value="pack">
        {t('wholePack')} ({formatNumber(per, lang)} {unitWord(item.dosageForm, lang, per)}) · {formatTaka(pack, lang)}
      </option>
      {SELL_OPTIONS.map((n) => (
        <option key={n} value={n}>
          {formatNumber(n, lang)} {unitWord(item.dosageForm, lang, n)} · {formatTaka(bundlePricePaisa(pack, per, n), lang)}
        </option>
      ))}
    </select>
  )
}
