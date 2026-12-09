import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { SessionProvider } from './context/SessionProvider.tsx'
import { watchBars } from './utils/accent'
import { FoundForm } from './components/Found/FoundForm'
import { AppErrorBoundary } from './components/AppShell/AppErrorBoundary'

watchBars()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      {location.hash.startsWith('#/found/') ? (
        <FoundForm code={location.hash.slice('#/found/'.length)} />
      ) : (
        <SessionProvider>
          <App />
        </SessionProvider>
      )}
    </AppErrorBoundary>
  </StrictMode>,
)
