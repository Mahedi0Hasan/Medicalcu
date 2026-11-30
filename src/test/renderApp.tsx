import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { SettingsProvider } from '../hooks/SettingsProvider'

export function renderApp(path = '/', lang: 'en' | 'bn' = 'en') {
  const user = userEvent.setup()
  const utils = render(
    <MemoryRouter initialEntries={[path]}>
      <SettingsProvider initial={{ lang, showDemo: true }}>
        <App />
      </SettingsProvider>
    </MemoryRouter>,
  )
  return { user, ...utils }
}
