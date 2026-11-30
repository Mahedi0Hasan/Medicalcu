import { Calculator, History, Settings as SettingsIcon, WifiOff } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useSettings } from '../../hooks/settings'
import { useOnline } from '../../hooks/useOnline'
import { Logo } from './Logo'

const NAV = [
  { to: '/', key: 'navDashboard', icon: Calculator },
  { to: '/bills', key: 'navHistory', icon: History },
  { to: '/settings', key: 'navSettings', icon: SettingsIcon },
] as const

export function Header() {
  const { t, lang, setLang } = useSettings()
  const online = useOnline()
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur no-print">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex min-w-0 items-center gap-2.5">
            <Logo />
            <div className="min-w-0 leading-tight">
              <p className="truncate font-bold text-slate-900">{t('appName')}</p>
              <p className="hidden truncate text-xs text-slate-500 sm:block">{t('tagline')}</p>
            </div>
          </NavLink>
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(({ to, key, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`
                }
              >
                <Icon className="h-4 w-4" />
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {!online && (
              <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800" title={t('offline')}>
                <WifiOff className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{t('offlineShort')}</span>
              </span>
            )}
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label={t('language')}>
              {(['en', 'bn'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  aria-pressed={lang === l}
                  className={`rounded-md px-2.5 py-1.5 transition ${lang === l ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'}`}
                >
                  {l === 'en' ? 'EN' : 'বাং'}
                </button>
              ))}
            </div>
          </div>
        </div>
        {!online && <div className="bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-800 sm:hidden">{t('offline')}</div>}
      </header>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden no-print"
        aria-label="Bottom"
      >
        {NAV.map(({ to, key, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? 'text-brand-700' : 'text-slate-600'}`
            }
          >
            <Icon className="h-5 w-5" />
            {t(key)}
          </NavLink>
        ))}
      </nav>
    </>
  )
}
