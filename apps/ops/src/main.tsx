import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './i18n'
import './index.css'
import Root from './Root.tsx'
import ErrorBoundary from './components/ErrorBoundary'
import OfflineNotice from './components/OfflineNotice'
import { reportError } from './lib/clientError'
import { queryClient } from './lib/queries'
import { initOpsSentry } from './lib/sentry'

initOpsSentry()

// Faults outside drawing: a click handler, a promise nobody caught.
window.addEventListener('error', (e) => reportError(e.error ?? e.message, { source: 'window' }))
window.addEventListener('unhandledrejection', (e) => reportError(e.reason, { source: 'promise' }))

// Faults while drawing: the ones ErrorBoundary caught, and any that got past it.
// Giving React these handlers replaces its own, which print to the console, so print too.
const drawingFault = (error: unknown, info: { componentStack?: string }) => {
  console.error(error)
  reportError(error, { source: 'render', componentStack: info.componentStack })
}

// The installed app (decision 0043, ADR-024): shell-only service worker keeps the app shell offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}))
}

createRoot(document.getElementById('root')!, { onCaughtError: drawingFault, onUncaughtError: drawingFault }).render(
  <StrictMode>
    <ErrorBoundary wholePage onRetry={() => window.location.reload()}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <OfflineNotice />
          <Root />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
)
