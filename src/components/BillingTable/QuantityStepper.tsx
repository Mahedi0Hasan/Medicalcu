import { Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSettings } from '../../hooks/settings'
import { parseQuantity } from '../../utils/money'

export function QuantityStepper({ value, onChange, label }: { value: number; onChange: (q: number) => void; label: string }) {
  const { t } = useSettings()
  const [text, setText] = useState(String(value))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    setText(String(value))
    setInvalid(false)
  }, [value])

  const commit = (raw: string) => {
    const q = parseQuantity(raw)
    if (q === null) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (q !== value) onChange(q)
  }

  const step = (delta: number) => {
    const next = Number((value + delta).toFixed(3))
    if (next > 0) onChange(next)
  }

  return (
    <div className="inline-flex flex-col items-center">
      <div className={`inline-flex items-center rounded-lg border bg-white ${invalid ? 'border-red-400' : 'border-slate-200'}`}>
        <button type="button" className="px-2 py-1.5 text-slate-500 hover:text-brand-700 disabled:opacity-30" onClick={() => step(-1)} disabled={value <= 1} aria-label={`${t('decrease')} ${label}`}>
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          className="w-14 border-x border-slate-200 py-1 text-center text-sm font-semibold tabular-nums outline-none focus:bg-brand-50"
          inputMode="decimal"
          value={text}
          aria-label={`${t('quantityLong')} ${label}`}
          aria-invalid={invalid}
          onChange={(e) => {
            setText(e.target.value)
            const q = parseQuantity(e.target.value)
            setInvalid(q === null)
            if (q !== null) onChange(q)
          }}
          onBlur={(e) => {
            commit(e.target.value)
            if (parseQuantity(e.target.value) === null) {
              setText(String(value))
              setInvalid(false)
            }
          }}
        />
        <button type="button" className="px-2 py-1.5 text-slate-500 hover:text-brand-700" onClick={() => step(1)} aria-label={`${t('increase')} ${label}`}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      {invalid && <span className="mt-0.5 text-[10px] text-red-600">{t('invalidQty')}</span>}
    </div>
  )
}
