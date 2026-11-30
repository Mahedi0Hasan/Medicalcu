import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { STRINGS, type StringKey } from '../i18n/strings'
import type { Lang } from '../types'
import { KEYS, readJSON, writeJSON } from '../utils/storage'
import { SettingsContext, type Settings } from './settings'

// Demo data is off by default now that a real (dated) catalogue is bundled.
const DEFAULTS: Settings = { lang: 'en', showDemo: false }

export function SettingsProvider({ children, initial }: { children: ReactNode; initial?: Partial<Settings> }) {
  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULTS,
    ...readJSON<Partial<Settings>>(KEYS.settings, {}),
    ...initial,
  }))

  useEffect(() => {
    writeJSON(KEYS.settings, settings)
    document.documentElement.lang = settings.lang === 'bn' ? 'bn' : 'en'
  }, [settings])

  const setLang = useCallback((lang: Lang) => setSettings((s) => ({ ...s, lang })), [])
  const setShowDemo = useCallback((showDemo: boolean) => setSettings((s) => ({ ...s, showDemo })), [])
  const t = useCallback((key: StringKey) => STRINGS[settings.lang][key] ?? STRINGS.en[key], [settings.lang])

  const value = useMemo(() => ({ ...settings, setLang, setShowDemo, t }), [settings, setLang, setShowDemo, t])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
