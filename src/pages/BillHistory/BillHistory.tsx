import { Cloud, CloudOff, Copy, Download, Eye, History, Printer, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PrintableBill } from '../../components/BillSummary/PrintableBill'
import { Card } from '../../components/common/Card'
import { ConfirmDialog } from '../../components/common/ConfirmDialog'
import { Modal } from '../../components/common/Modal'
import { Pill, SourceBadge } from '../../components/common/SourceBadge'
import { Toast } from '../../components/common/Toast'
import { useToast } from '../../hooks/useToast'
import { useAuth } from '../../hooks/auth'
import { useSettings } from '../../hooks/settings'
import { useBills } from '../../hooks/useBills'
import { usePrint } from '../../hooks/usePrint'
import { formatInvoiceNo, searchBills } from '../../services/billingService'
import type { Bill } from '../../types'
import { formatDateTime } from '../../utils/date'
import { formatNumber, formatTaka, lineSubtotal } from '../../utils/money'
import { downloadBill } from '../../utils/pdf'
import { KEYS, writeJSON } from '../../utils/storage'
import type { BillState } from '../../hooks/useBill'

export function BillHistory() {
  const { t, lang } = useSettings()
  const { user } = useAuth()
  const { bills, syncing, syncError, refresh, remove, deviceBillCount, claimDevice } = useBills()
  const [query, setQuery] = useState('')
  const [viewing, setViewing] = useState<Bill | null>(null)
  const { printData, print } = usePrint()
  const { toast, show } = useToast()
  const navigate = useNavigate()
  const filtered = useMemo(() => searchBills(bills, query), [bills, query])

  const copyToCalculator = (b: Bill) => {
    const draft: BillState = {
      items: b.items.map((i) => ({ ...i })),
      discountInput: b.discountPercent ? String(b.discountPercent) : '',
    }
    writeJSON(KEYS.draft, draft)
    navigate('/')
  }

  const [confirming, setConfirming] = useState<Bill | null>(null)
  const onDelete = (b: Bill) => setConfirming(b)
  const doDelete = async () => {
    if (!confirming) return
    await remove(confirming)
    setConfirming(null)
    setViewing(null)
  }

  const actions = (b: Bill) => (
    <div className="flex flex-wrap gap-1">
      <button type="button" className="btn-icon" onClick={() => setViewing(b)} aria-label={t('view')} title={t('view')}><Eye className="h-4 w-4" /></button>
      <button type="button" className="btn-icon" onClick={() => print(b)} aria-label={t('printBill')} title={t('printBill')}><Printer className="h-4 w-4" /></button>
      <button type="button" className="btn-icon" onClick={() => downloadBill(b, t, lang).catch((e) => show(String(e), 'error'))} aria-label={t('downloadPdf')} title={t('downloadPdf')}><Download className="h-4 w-4" /></button>
      <button type="button" className="btn-icon" onClick={() => copyToCalculator(b)} aria-label={t('loadIntoCalculator')} title={t('loadIntoCalculator')}><Copy className="h-4 w-4" /></button>
      <button type="button" className="btn-icon hover:bg-red-50 hover:text-red-600" onClick={() => onDelete(b)} aria-label={t('delete')} title={t('delete')}><Trash2 className="h-4 w-4" /></button>
    </div>
  )

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="sr-only">{t('pageBills')}</h1>
      <Card
        title={<>{t('historyTitle')} <span className="text-xs font-normal text-slate-500">({lang === 'bn' ? `${bills.length.toLocaleString('bn-BD')} ${t('totalBills')}` : `${bills.length} ${t('totalBills')}`})</span></>}
        icon={<History className="h-4 w-4" />}
        actions={
          user && (
            <button type="button" className="btn-ghost" onClick={() => refresh()} disabled={syncing}>
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> {t('sync')}
            </button>
          )
        }
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input type="search" className="input pl-10" placeholder={t('historySearch')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('historySearch')} />
        </div>
        {!user && <p className="mt-3 text-xs text-slate-600">{t('cloudSignInHint')}</p>}
        {user && deviceBillCount > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900" data-testid="device-bills">
            <span>{formatNumber(deviceBillCount, lang)} {t('deviceBillsNote')}</span>
            <button type="button" className="btn-ghost" onClick={claimDevice} disabled={syncing}>{t('addToAccount')}</button>
          </div>
        )}
        {syncError && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">{syncError}</p>}

        {filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{t('noBills')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {filtered.map((b) => (
              <li key={b.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center" data-testid="saved-bill">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900">{formatTaka(b.finalAmountPaisa, lang)}</p>
                    {b.invoiceNo && <span className="text-xs font-medium text-slate-600">{formatInvoiceNo(b.invoiceNo, b.invoiceSeries)}</span>}
                    {b.discountPercent > 0 && <Pill tone="green">−{formatNumber(b.discountPercent, lang, 2)}%</Pill>}
                    {b.synced ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-brand-700"><Cloud className="h-3 w-3" />{t('synced')}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><CloudOff className="h-3 w-3" />{t('syncPending')}</span>
                    )}
                  </div>
                  <p className="truncate text-sm text-slate-600">
                    {b.customerName ? `${b.customerName} · ` : ''}
                    {b.items.map((i) => i.name).join(', ')}
                  </p>
                  <p className="text-xs text-slate-500">{formatDateTime(b.createdAt, lang)} · {formatNumber(b.items.length, lang)} {t('items')}</p>
                </div>
                {actions(b)}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={!!viewing} title={viewing ? formatDateTime(viewing.createdAt, lang) : ''} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-4 text-sm">
            {viewing.customerName && <p className="font-medium">{viewing.customerName}</p>}
            <ul className="divide-y divide-slate-100">
              {viewing.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium">{i.name} <span className="text-slate-500">{i.strength}</span></p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">{formatNumber(i.quantity, lang)} × {formatTaka(i.unitPricePaisa, lang)} <SourceBadge source={i.source} /></p>
                  </div>
                  <p className="font-semibold tabular-nums">{formatTaka(lineSubtotal(i.unitPricePaisa, i.quantity), lang)}</p>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-slate-100 pt-3">
              <div className="flex justify-between"><dt>{t('grandTotal')}</dt><dd>{formatTaka(viewing.subtotalPaisa, lang)}</dd></div>
              <div className="flex justify-between"><dt>{t('discountPercent')}</dt><dd>{formatNumber(viewing.discountPercent, lang, 2)}%</dd></div>
              <div className="flex justify-between text-red-600"><dt>{t('discountAmount')}</dt><dd>−{formatTaka(viewing.discountAmountPaisa, lang)}</dd></div>
              <div className="flex justify-between text-base font-bold"><dt>{t('finalPayable')}</dt><dd>{formatTaka(viewing.finalAmountPaisa, lang)}</dd></div>
            </dl>
            {actions(viewing)}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={!!confirming}
        title={t('delete')}
        message={t('confirmDelete')}
        confirmLabel={t('delete')}
        onConfirm={doDelete}
        onCancel={() => setConfirming(null)}
      />
      <PrintableBill bill={printData} />
      <Toast toast={toast} />
    </div>
  )
}
