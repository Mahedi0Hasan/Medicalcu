import { Database, FlaskConical, PencilLine, Wifi } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import type { PriceSource } from '../../types'

const STYLES: Record<PriceSource, string> = {
  oushodh: 'bg-brand-50 text-brand-700 ring-brand-200',
  catalog: 'bg-sky-50 text-sky-700 ring-sky-200',
  manual: 'bg-slate-100 text-slate-700 ring-slate-200',
  demo: 'bg-amber-50 text-amber-800 ring-amber-300',
}
const ICONS = { oushodh: Wifi, catalog: Database, manual: PencilLine, demo: FlaskConical }

export function SourceBadge({ source, long = false }: { source: PriceSource; long?: boolean }) {
  const { t } = useSettings()
  const Icon = ICONS[source]
  const label =
    long && source === 'demo' ? t('demoBadge') : long && source === 'manual' ? t('manualBadge') : t(`sourceLabel_${source}`)
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${STYLES[source]}`}
      data-testid={`source-${source}`}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {label}
    </span>
  )
}

export function Pill({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'amber' | 'green' }) {
  const cls = {
    slate: 'bg-slate-100 text-slate-600',
    amber: 'bg-amber-50 text-amber-800',
    green: 'bg-brand-50 text-brand-700',
  }[tone]
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>
}
