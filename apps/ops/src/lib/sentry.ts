import * as Sentry from '@sentry/react'

let initialized = false

/**
 * Initializes Sentry error monitoring for production builds when VITE_SENTRY_DSN is configured.
 * No-ops in dev, unit tests, and pretend-Camelo E2E so zero external network calls occur locally.
 */
export function initOpsSentry(): void {
  if (initialized || !import.meta.env.PROD) return
  const dsn = (import.meta.env.VITE_SENTRY_DSN ?? '').trim()
  if (!dsn) return
  initialized = true
  Sentry.init({
    dsn,
    environment: (import.meta.env.VITE_FIRESTORE_DB_ID ?? '(default)') === 'freshnest-dev' ? 'staging' : 'production',
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
  })
}
