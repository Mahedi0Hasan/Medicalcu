import { useCallback, useState } from 'react'

export interface ToastMsg { text: string; tone: 'ok' | 'error' }

export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null)
  const show = useCallback((text: string, tone: ToastMsg['tone'] = 'ok') => {
    setToast({ text, tone })
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3500)
  }, [])
  return { toast, show }
}

