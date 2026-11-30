import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { prefetchCatalogWhenIdle } from './services/catalogDataset'
import { AuthProvider } from './hooks/AuthProvider'
import { SettingsProvider } from './hooks/SettingsProvider'
import './styles/index.css'

registerSW({ immediate: true })
prefetchCatalogWhenIdle()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
)
