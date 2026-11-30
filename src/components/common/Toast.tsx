import { CheckCircle2, AlertCircle } from 'lucide-react'
import type { ToastMsg } from '../../hooks/useToast'

export function Toast({ toast }: { toast: ToastMsg | null }) {
  if (!toast) return null
  const Icon = toast.tone === 'ok' ? CheckCircle2 : AlertCircle
  return (
    <div role="status" className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 sm:bottom-6 no-print">
      <div className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg animate-in ${toast.tone === 'ok' ? 'bg-brand-700' : 'bg-red-600'}`}>
        <Icon className="h-4 w-4" />
        {toast.text}
      </div>
    </div>
  )
}
