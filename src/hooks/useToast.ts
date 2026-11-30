import { useCallback, useRef, useState } from 'react'

export interface ToastAction { label: string; onClick: () => void }
export interface ToastMsg { id: number; text: string; tone: 'ok' | 'error'; action?: ToastAction }

export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null)
  const seq = useRef(0)
  const show = useCallback((text: string, tone: ToastMsg['tone'] = 'ok', action?: ToastAction) => {
    const id = ++seq.current
    setToast({ id, text, tone, action })
    // Toasts with an action (Undo) stay a little longer.
    window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), action ? 6000 : 3500)
  }, [])
  const dismiss = useCallback(() => setToast(null), [])
  return { toast, show, dismiss }
}
