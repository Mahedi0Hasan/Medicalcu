import type { StringKey } from '../../i18n/strings'
import type { Bill, Lang } from '../../types'
import { formatDateTime } from '../../utils/date'
import { formatNumber, formatTaka, lineSubtotal } from '../../utils/money'
import { formatInvoiceNo } from '../../services/billingService'
import { sellLabel } from '../../utils/sellLabel'

export type InvoiceBill = Pick<Bill, 'items' | 'subtotalPaisa' | 'discountPercent' | 'discountAmountPaisa' | 'finalAmountPaisa' | 'createdAt'> &
  Partial<Pick<Bill, 'id' | 'customerName' | 'invoiceNo' | 'invoiceSeries'>>

/** The invoice layout, shared by Print and by the Bangla-capable PDF. Plain props: renders outside React context too. */
export function InvoiceView({ bill, t, lang }: { bill: InvoiceBill; t: (k: StringKey) => string; lang: Lang }) {
  const hasDemo = bill.items.some((i) => i.source === 'demo')
  const no = formatInvoiceNo(bill.invoiceNo, bill.invoiceSeries, bill.id)
  return (
    <div className="mx-auto max-w-[720px] bg-white p-6 text-[12px] text-black">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-xl font-bold">{t('appName')}</p>
          <p>{t('invoice')}{no ? ` ${no}` : ''}</p>
        </div>
        <div className="text-right">
          <p>{t('dateTime')}: {formatDateTime(bill.createdAt, lang)}</p>
          {bill.customerName && <p>{bill.customerName}</p>}
        </div>
      </div>
      {!bill.invoiceNo && !bill.id && <p className="mt-2 border-2 border-dashed border-black p-1 text-center font-bold" data-testid="draft-banner">{t('draftNotSaved')}</p>}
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
      <table className="ml-auto mt-3 w-64 [&_td]:py-1">
        <tbody>
          <tr><td>{t('grandTotal')}</td><td className="text-right">{formatTaka(bill.subtotalPaisa, lang)}</td></tr>
          <tr><td>{t('discountPercent')}</td><td className="text-right">{formatNumber(bill.discountPercent, lang, 2)}%</td></tr>
          <tr><td>{t('discountAmount')}</td><td className="text-right">−{formatTaka(bill.discountAmountPaisa, lang)}</td></tr>
          <tr className="border-t-2 border-black text-base font-bold [&>td]:pt-2"><td>{t('finalPayable')}</td><td className="text-right">{formatTaka(bill.finalAmountPaisa, lang)}</td></tr>
        </tbody>
      </table>
      <p className="mt-6 text-center text-[10px]">{t('generatedBy')} · {t('aboutText')}</p>
    </div>
  )
}
