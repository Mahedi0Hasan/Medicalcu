import { Database, Download, FlaskConical, Globe, Info, LogOut, Trash2, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Card } from '../../components/common/Card'
import { useAuth } from '../../hooks/auth'
import { useSettings } from '../../hooks/settings'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'
import { listManualMedicines, removeManualMedicine } from '../../services/medicineApi'
import { isSupabaseConfigured } from '../../services/supabase'
import { formatTaka } from '../../utils/money'

function AccountCard() {
  const { t } = useSettings()
  const { user, signIn, signUp, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = (kind: 'in' | 'up') => async (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    const err = await (kind === 'in' ? signIn : signUp)(email.trim(), password)
    setBusy(false)
    setMsg(err ?? (kind === 'up' ? 'Check your email to confirm your account.' : null))
  }

  return (
    <Card title={t('account')} icon={<User className="h-4 w-4" />}>
      {!isSupabaseConfigured ? (
        <p className="text-sm text-slate-600">{t('cloudNotConfigured')}</p>
      ) : user ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">{t('signedInAs')} <strong className="text-slate-900">{user.email}</strong></p>
          <button type="button" className="btn-secondary" onClick={signOut}><LogOut className="h-4 w-4" /> {t('signOut')}</button>
        </div>
      ) : (
        <form onSubmit={submit('in')} className="space-y-3">
          <p className="text-xs text-slate-500">{t('cloudSignInHint')}</p>
          <label className="block"><span className="label">{t('email')}</span><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="block"><span className="label">{t('password')}</span><input className="input" type="password" autoComplete="current-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {msg && <p className="text-xs text-slate-600" role="status">{msg}</p>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={busy}>{t('signIn')}</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => submit('up')()}>{t('signUp')}</button>
          </div>
        </form>
      )}
    </Card>
  )
}

export function Settings() {
  const { t, lang, setLang, showDemo, setShowDemo } = useSettings()
  const [manual, setManual] = useState(listManualMedicines)
  const install = useInstallPrompt()

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Card title={t('language')} icon={<Globe className="h-4 w-4" />}>
        <div className="grid grid-cols-2 gap-2">
          {(['en', 'bn'] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l}
              className={`rounded-xl border px-4 py-3 text-sm font-semibold transition ${lang === l ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              {l === 'en' ? 'English' : 'বাংলা'}
            </button>
          ))}
        </div>
      </Card>

      <Card title={t('dataSource')} icon={<Database className="h-4 w-4" />}>
        <label className="flex items-start justify-between gap-4">
          <span>
            <span className="flex items-center gap-2 text-sm font-medium text-slate-800"><FlaskConical className="h-4 w-4 text-amber-600" />{t('demoData')}</span>
            <span className="mt-0.5 block text-xs text-slate-500">{t('demoDataHelp')}</span>
          </span>
          <input type="checkbox" role="switch" className="mt-1 h-5 w-9 cursor-pointer appearance-none rounded-full bg-slate-300 transition before:block before:h-4 before:w-4 before:translate-x-0.5 before:rounded-full before:bg-white before:transition checked:bg-brand-600 checked:before:translate-x-[18px]" checked={showDemo} onChange={(e) => setShowDemo(e.target.checked)} aria-label={t('demoData')} />
        </label>
        <div className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-800">{t('datasetTitle')}</p>
          <p className="mt-1">{t('datasetText')}</p>
          <p className="mt-2">
            <a className="font-medium text-brand-700 underline" href="https://github.com/WSAyan/medicinedb" target="_blank" rel="noreferrer">medicinedb</a>
            {' · '}
            <a className="font-medium text-brand-700 underline" href="/data/medicinedb-LICENSE.txt" target="_blank" rel="noreferrer">{t('datasetLicense')} (MIT)</a>
          </p>
        </div>
      </Card>

      <AccountCard />

      <Card title={t('manualMedicines')}>
        <p className="mb-3 text-xs text-slate-500">{t('manualMedicinesHelp')}</p>
        {manual.length === 0 ? (
          <p className="text-sm text-slate-400">—</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {manual.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate"><strong>{m.brandName}</strong> {m.strength} <span className="text-slate-500">{m.packSize}</span></span>
                <span className="flex items-center gap-2">
                  {m.pricePaisa !== null && <span className="tabular-nums">{formatTaka(m.pricePaisa, lang)}</span>}
                  <button type="button" className="btn-icon hover:text-red-600" aria-label={`${t('remove')} ${m.brandName}`} onClick={() => { removeManualMedicine(m.id); setManual(listManualMedicines()) }}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t('about')} icon={<Info className="h-4 w-4" />}>
        <p className="text-sm text-slate-600">{t('aboutText')}</p>
        {install && <button type="button" className="btn-primary mt-4" onClick={install}><Download className="h-4 w-4" /> {t('installApp')}</button>}
        <p className="mt-3 text-xs text-slate-400">v{__APP_VERSION__}</p>
      </Card>
    </div>
  )
}
