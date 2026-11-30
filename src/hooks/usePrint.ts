import { useCallback, useEffect, useState } from 'react'
import type { Bill } from '../types'

export type PrintableData = Parameters<typeof import('../utils/pdf').downloadBillPdf>[0]

/** Renders <PrintableBill> with the given data, then opens the browser print dialog. */
export function usePrint() {
  const [printData, setPrintData] = useState<PrintableData | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!pending || !printData) return
    const id = window.setTimeout(() => {
      window.print()
      setPending(false)
    }, 50)
    return () => window.clearTimeout(id)
  }, [pending, printData])

  const print = useCallback((data: PrintableData | Bill) => {
    setPrintData(data)
    setPending(true)
  }, [])

  return { printData, print }
}
