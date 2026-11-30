import { Check, Clock, Plus } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import type { Medicine } from '../../types'
import { formatDate } from '../../utils/date'
import { formatNumber, formatTaka } from '../../utils/money'
import { bundlePricePaisa, isCountableForm, unitWord } from '../../utils/units'
import { Pill, SourceBadge } from '../common/SourceBadge'

interface Props {
  medicines: Medicine[]
  addedIds: Set<string>
  onSelect: (m: Medicine) => void
}

export function MedicineList({ medicines, addedIds, onSelect }: Props) {
  const { t, lang } = useSettings()
  return (
    <ul className="divide-y divide-slate-100" aria-label={t('results')}>
      {medicines.map((m) => {
        const added = addedIds.has(m.id)
        const noPrice = m.pricePaisa === null
        return (
          <li key={m.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="font-semibold text-slate-900">{m.brandName}</p>
                {m.strength && <span className="text-sm text-slate-600">{m.strength}</span>}
                {m.dosageForm && <Pill>{m.dosageForm}</Pill>}
              </div>
              <p className="truncate text-sm text-slate-500">
                {[m.genericName, m.manufacturer].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                {m.packSize && <span>{t('packSize')}: {m.packSize}</span>}
                <SourceBadge source={m.source} long />
                {m.cached && <Pill>{t('cachedBadge')}</Pill>}
                {m.stale && <Pill tone="amber">{t('staleBadge')}</Pill>}
                {m.verifiedAt && (
                  <span className="inline-flex items-center gap-1" title={t('lastUpdated')}>
                    <Clock className="h-3 w-3" /> {formatDate(m.verifiedAt, lang)}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <p className={`text-sm font-bold ${noPrice ? 'text-slate-400' : 'text-slate-900'}`}>
                {noPrice ? t('priceUnknown') : formatTaka(m.pricePaisa!, lang)}
              </p>
              {!noPrice && m.unitsPerPack && isCountableForm(m.dosageForm) && (
                <p className="-mt-1 text-[11px] font-medium text-brand-700" data-testid="per10">
                  {formatNumber(10, lang)} {unitWord(m.dosageForm, lang)}: {formatTaka(bundlePricePaisa(m.pricePaisa!, m.unitsPerPack, 10), lang)}
                </p>
              )}
              <button
                type="button"
                onClick={() => onSelect(m)}
                className={added ? 'btn-chip-active' : 'btn-chip'}
                aria-label={`${t('add')} ${m.brandName} ${m.strength}`}
              >
                {added ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {added ? t('added') : t('add')}
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
