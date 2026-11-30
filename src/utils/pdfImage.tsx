import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { InvoiceView, type InvoiceBill } from '../components/BillSummary/InvoiceView'
import type { StringKey } from '../i18n/strings'
import type { Lang } from '../types'

/**
 * PDF for bills with Bangla text. jsPDF's fonts cannot shape Bengali script, so the
 * invoice is rendered with the browser's own text engine and placed in the PDF as an image.
 */
export async function downloadBillPdfImage(bill: InvoiceBill, t: (k: StringKey) => string, lang: Lang, fileName: string) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')])
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(<InvoiceView bill={bill} t={t} lang={lang} />))
    await document.fonts?.ready
    const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff' })
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const pageW = doc.internal.pageSize.getWidth()
    const pageH = doc.internal.pageSize.getHeight()
    const imgH = (canvas.height * pageW) / canvas.width
    const img = canvas.toDataURL('image/jpeg', 0.92)
    // Long bills: draw the same tall image shifted up on each new page.
    for (let y = 0; y < imgH; y += pageH) {
      if (y > 0) doc.addPage()
      doc.addImage(img, 'JPEG', 0, -y, pageW, imgH)
    }
    doc.save(fileName)
  } finally {
    root.unmount()
    host.remove()
  }
}
