import { createContext, useContext } from 'react'
import type { StringKey } from '../i18n/strings'
import type { Lang } from '../types'

export interface Settings {
  lang: Lang
  showDemo: boolean
}

export interface SettingsCtx extends Settings {
  setLang: (l: Lang) => void
  setShowDemo: (v: boolean) => void
  t: (key: StringKey) => string
}

export const SettingsContext = createContext<SettingsCtx | null>(null)

export function useSettings(): SettingsCtx {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>')
  return ctx
}
