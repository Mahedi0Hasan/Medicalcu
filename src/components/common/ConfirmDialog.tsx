import { AlertTriangle } from 'lucide-react'
import { useSettings } from '../../hooks/settings'
import { Modal } from './Modal'

/** In-app replacement for window.confirm (which looks foreign inside an installed app). */
export function ConfirmDialog({
  open, title, message, confirmLabel, onConfirm, onCancel,
}: { open: boolean; title: string; message: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useSettings()
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <div className="flex gap-3">
        <div className="h-fit rounded-full bg-red-50 p-2 text-red-600"><AlertTriangle className="h-5 w-5" /></div>
        <p className="text-sm text-slate-700">{message}</p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>{t('cancel')}</button>
        <button type="button" className="btn-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}
