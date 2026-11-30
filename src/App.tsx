import { Route, Routes } from 'react-router-dom'
import { Header } from './components/Header/Header'
import { BillHistory } from './pages/BillHistory/BillHistory'
import { Dashboard } from './pages/Dashboard/Dashboard'
import { Settings } from './pages/Settings/Settings'

export default function App() {
  return (
    <div className="min-h-dvh bg-slate-50/60">
      <Header />
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 md:pb-10 no-print">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/bills" element={<BillHistory />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </div>
  )
}
