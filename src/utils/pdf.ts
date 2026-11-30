import type { Bill } from '../types'
import { formatTaka, lineSubtotal } from './money'
import { formatInvoiceNo } from '../services/billingService'
import type { StringKey } from '../i18n/strings'
import type { Lang } from '../types'
import { sellLabelEn } from './units'

type PdfBill = Pick<Bill, 'items' | 'subtotalPaisa' | 'discountPercent' | 'discountAmountPaisa' | 'finalAmountPaisa' | 'createdAt'> &
  Partial<Pick<Bill, 'id' | 'customerName' | 'invoiceNo' | 'invoiceSeries'>>

const NON_LATIN = /[^\x20-\x7E]/

export function pdfFileName(createdAt: string): string {
  return `medicalcu-bill-${new Date(createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.pdf`
}

/**
 * Bangla interface, or any Bangla/other non-Latin text in the bill → image-based PDF
 * (correct Bangla). Otherwise a smaller, selectable text PDF.
 */
export async function downloadBill(bill: PdfBill, t: (k: StringKey) => string, lang: Lang): Promise<void> {
  const text = [bill.customerName ?? '', ...bill.items.map((i) => `${i.name} ${i.strength} ${i.packSize}`)].join(' ')
  if (lang === 'bn' || NON_LATIN.test(text)) {
    const { downloadBillPdfImage } = await import('./pdfImage')
    return downloadBillPdfImage(bill, t, lang, pdfFileName(bill.createdAt))
  }
  return downloadBillPdf(bill)
}

/**
 * jsPDF's built-in fonts only cover Latin text, so the PDF uses English labels
 * and "Tk" instead of "৳". Non-Latin characters typed by the user are replaced
 * with "?". Use Print → "Save as PDF" for a fully Bangla invoice.
 */
const latin = (s: string) => s.replace(/[^\x20-\x7E]/g, '?')
const tk = (paisa: number) => formatTaka(paisa, 'en', false).replace(/^/, 'Tk ')

export function pdfRows(bill: PdfBill): string[][] {
  return bill.items.map((i, idx) => [
    String(idx + 1),
    latin(`${i.name}${sellLabelEn(i) ? ` (${sellLabelEn(i)})` : ''}${i.source === 'demo' ? ' [DEMO]' : ''}`),
    latin(i.strength || '-'),
    String(Number(i.quantity.toFixed(3))),
    tk(i.unitPricePaisa),
    tk(lineSubtotal(i.unitPricePaisa, i.quantity)),
  ])
}

export async function downloadBillPdf(bill: PdfBill): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const w = doc.internal.pageSize.getWidth()
  const created = new Date(bill.createdAt)
  const stamp = created.toLocaleString('en-GB', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

  doc.setFillColor(3, 152, 85)
  doc.rect(0, 0, w, 64, 'F')
  doc.setTextColor(255)
  doc.setFont('helvetica', 'bold').setFontSize(18).text('Medicalcu', 40, 40)
  doc.setFont('helvetica', 'normal').setFontSize(10).text(`Invoice ${formatInvoiceNo(bill.invoiceNo, bill.invoiceSeries, bill.id)}`.trim(), w - 40, 32, { align: 'right' })
  doc.text(stamp, w - 40, 46, { align: 'right' })

  doc.setTextColor(30)
  let y = 90
  if (bill.customerName) {
    doc.setFontSize(11).text(`Customer: ${latin(bill.customerName)}`, 40, y)
    y += 16
  }
  if (!bill.invoiceNo && !bill.id) {
    doc.setTextColor(180, 83, 9).setFontSize(10).text('DRAFT - not saved yet (no invoice number)', 40, y)
    doc.setTextColor(30)
    y += 14
  }
  if (bill.items.some((i) => i.source === 'demo')) {
    doc.setTextColor(180, 83, 9).setFontSize(10).text('Contains DEMO items - prices are NOT real.', 40, y)
    doc.setTextColor(30)
    y += 14
  }

  autoTable(doc, {
    startY: y + 6,
    head: [['#', 'Medicine', 'Strength', 'Qty', 'Price', 'Subtotal']],
    body: pdfRows(bill),
    theme: 'striped',
    headStyles: { fillColor: [3, 152, 85] },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 24 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    margin: { left: 40, right: 40 },
  })

  const endY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20
  const rows: [string, string][] = [
    ['Grand total', tk(bill.subtotalPaisa)],
    ['Discount', `${bill.discountPercent}%`],
    ['Discount amount', `- ${tk(bill.discountAmountPaisa)}`],
  ]
  doc.setFontSize(10)
  rows.forEach(([k, v], i) => {
    doc.text(k, w - 220, endY + i * 16)
    doc.text(v, w - 40, endY + i * 16, { align: 'right' })
  })
  const fy = endY + rows.length * 16 + 8
  doc.setDrawColor(3, 152, 85).line(w - 220, fy - 4, w - 40, fy - 4)
  doc.setFont('helvetica', 'bold').setFontSize(13)
  doc.text('Final payable', w - 220, fy + 12)
  doc.text(tk(bill.finalAmountPaisa), w - 40, fy + 12, { align: 'right' })

  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120)
  doc.text('Prices as listed by their source. Confirm with the pharmacy before dispensing.', w / 2, doc.internal.pageSize.getHeight() - 30, { align: 'center' })

  doc.save(pdfFileName(bill.createdAt))
}
