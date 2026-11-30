import { createPortal } from 'react-dom'
import { useSettings } from '../../hooks/settings'
import type { Bill } from '../../types'
import { formatDateTime } from '../../utils/date'
import { formatNumber, formatTaka, lineSubtotal } from '../../utils/money'
import { sellLabel } from '../BillingTable/SellUnitSelect'

type PrintBill = Pick<Bill, 'items' | 'subtotalPaisa' | 'discountPercent' | 'discountAmountPaisa' | 'finalAmountPaisa' | 'createdAt'> &
  Partial<Pick<Bill, 'id' | 'customerName'>>

/** Rendered off-screen and shown only by @media print (supports Bangla text natively). */
export function PrintableBill({ bill }: { bill: PrintBill | null }) {
  const { t, lang } = useSettings()
  if (!bill) return null
  const hasDemo = bill.items.some((i) => i.source === 'demo')
  return createPortal(
    <div className="print-only" id="print-root">
      <div className="mx-auto max-w-[720px] p-6 text-[12px] text-black">
        <div className="flex items-start justify-between border-b-2 border-black pb-3">
          <div>
            <h1 className="text-xl font-bold">{t('appName')}</h1>
            <p>{t('invoice')}{bill.id ? ` #${bill.id.slice(0, 8).toUpperCase()}` : ''}</p>
          </div>
          <div className="text-right">
            <p>{t('dateTime')}: {formatDateTime(bill.createdAt, lang)}</p>
            {bill.customerName && <p>{bill.customerName}</p>}
          </div>
        </div>
        {hasDemo && <p className="mt-2 border border-black p-1 text-center font-bold">{t('demoBadge')}</p>}
        <table className="mt-3 w-full border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1">#</th>
              <th className="py-1">{t('medicineName')}</th>
              <th className="py-1">{t('strength')}</th>
              <th className="py-1 text-right">{t('quantityLong')}</th>
              <th className="py-1 text-right">{t('price')}</th>
              <th className="py-1 text-right">{t('itemSubtotal')}</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((i, idx) => (
              <tr key={i.id} className="border-b border-gray-300">
                <td className="py-1">{formatNumber(idx + 1, lang)}</td>
                <td className="py-1">{i.name} ({sellLabel(i, lang, t('wholePack'))}){i.source === 'demo' ? ' *' : ''}</td>
                <td className="py-1">{i.strength}</td>
                <td className="py-1 text-right">{formatNumber(i.quantity, lang)}</td>
                <td className="py-1 text-right">{formatTaka(i.unitPricePaisa, lang)}</td>
                <td className="py-1 text-right">{formatTaka(lineSubtotal(i.unitPricePaisa, i.quantity), lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="ml-auto mt-3 w-64">
          <tbody>
            <tr><td>{t('grandTotal')}</td><td className="text-right">{formatTaka(bill.subtotalPaisa, lang)}</td></tr>
            <tr><td>{t('discountPercent')}</td><td className="text-right">{formatNumber(bill.discountPercent, lang, 2)}%</td></tr>
            <tr><td>{t('discountAmount')}</td><td className="text-right">−{formatTaka(bill.discountAmountPaisa, lang)}</td></tr>
            <tr className="border-t-2 border-black text-base font-bold"><td>{t('finalPayable')}</td><td className="text-right">{formatTaka(bill.finalAmountPaisa, lang)}</td></tr>
          </tbody>
        </table>
        <p className="mt-6 text-center text-[10px]">{t('generatedBy')} · {t('aboutText')}</p>
      </div>
    </div>,
    document.body,
  )
}
