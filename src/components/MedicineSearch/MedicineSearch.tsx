import { AlertTriangle, Info, Loader2, PencilLine, Search, X } from 'lucide-react'
import { useState } from 'react'
import { useSettings } from '../../hooks/settings'
import { useMedicineSearch } from '../../hooks/useMedicineSearch'
import { MIN_QUERY_LENGTH } from '../../services/medicineApi'
import type { Medicine } from '../../types'
import { Card } from '../common/Card'
import { formatNumber } from '../../utils/money'
import { MedicineList } from '../MedicineList/MedicineList'

interface Props {
  addedIds: Set<string>
  onSelect: (m: Medicine) => void
  onManual: (prefill: string) => void
  refreshKey?: number
}

export function MedicineSearch({ addedIds, onSelect, onManual, refreshKey }: Props) {
  const { t, lang, showDemo } = useSettings()
  const [query, setQuery] = useState('')
  const { loading, data, pending } = useMedicineSearch(query, showDemo, refreshKey)
  const tooShort = query.trim().length > 0 && query.trim().length < MIN_QUERY_LENGTH
  const busy = loading || (pending && query.trim().length >= MIN_QUERY_LENGTH)

  return (
    <Card
      title={t('searchTitle')}
      icon={<Search className="h-4 w-4" />}
      actions={
        <button type="button" className="btn-ghost" onClick={() => onManual(query)}>
          <PencilLine className="h-4 w-4" /> {t('addManually')}
        </button>
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchTitle')}
          className="input h-12 pl-11 pr-10 text-base"
          autoComplete="off"
          enterKeyHint="search"
        />
        {busy ? (
          <Loader2 className="absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-brand-600" aria-label={t('searching')} />
        ) : query ? (
          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 btn-icon" onClick={() => setQuery('')} aria-label={t('clearSearch')}>
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {tooShort && <p className="mt-2 text-xs text-slate-500">{t('searchHint')}</p>}

      {data && (
        <div className="mt-4 space-y-3">
          {data.remoteError && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {t('apiError')}
            </p>
          )}
          {data.catalogError && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {navigator.onLine ? t('catalogError') : t('catalogOfflineHint')}
            </p>
          )}
          {data.results.some((m) => m.source === 'catalog') && (
            <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0" /> {t('providerNote')}
            </p>
          )}
          {data.catalogTotal !== undefined && data.catalogTotal > data.results.filter((m) => m.source === 'catalog').length && (
            <p className="text-xs text-slate-600" data-testid="showing-of">
              {t('showingOf')
                .replace('{shown}', formatNumber(data.results.filter((m) => m.source === 'catalog').length, lang))
                .replace('{total}', formatNumber(data.catalogTotal, lang))}
            </p>
          )}
          {data.results.length > 0 ? (
            <div className="max-h-[28rem] overflow-y-auto pr-1">
              <MedicineList medicines={data.results} addedIds={addedIds} onSelect={onSelect} />
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center">
              <p className="text-sm text-slate-500">{t('noResults')}</p>
              <button type="button" className="btn-secondary mt-3" onClick={() => onManual(query)}>
                <PencilLine className="h-4 w-4" /> {t('addManually')}
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
