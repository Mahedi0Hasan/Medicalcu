import { AlertCircle, CheckCircle2 } from 'lucide-react'
import type { ToastMsg } from '../../hooks/useToast'

export function Toast({ toast, onDismiss }: { toast: ToastMsg | null; onDismiss?: () => void }) {
  if (!toast) return null
  const Icon = toast.tone === 'ok' ? CheckCircle2 : AlertCircle
  return (
    <div role="status" className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 sm:bottom-6 no-print">
      <div className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg animate-in ${toast.tone === 'ok' ? 'bg-slate-900' : 'bg-red-700'}`}>
        <Icon className="h-4 w-4 shrink-0" />
        <span>{toast.text}</span>
        {toast.action && (
          <button
            type="button"
            className="rounded-lg bg-white/15 px-3 py-1 text-sm font-bold text-white hover:bg-white/25"
            onClick={() => {
              toast.action!.onClick()
              onDismiss?.()
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
    </div>
  )
}
