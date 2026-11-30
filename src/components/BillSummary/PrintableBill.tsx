import { createPortal } from 'react-dom'
import { useSettings } from '../../hooks/settings'
import { InvoiceView, type InvoiceBill } from './InvoiceView'

/** Rendered off-screen and shown only by @media print (supports Bangla text natively). */
export function PrintableBill({ bill }: { bill: InvoiceBill | null }) {
  const { t, lang } = useSettings()
  if (!bill) return null
  return createPortal(
    <div className="print-only" id="print-root">
      <InvoiceView bill={bill} t={t} lang={lang} />
    </div>,
    document.body,
  )
}
