// Unified bilingual sign-in gate for ops.freshnestco.ca (ADR-024):
// - Office (Owner / Manager): Fresh Nest Firebase Auth Google Sign-In + live `admins/{email}` verification
// - Staff & Contractors (`contractor` / `staff` / `supervisor`): Firebase Auth Email/Password or Magic Link
// - Camelo 6-digit cleaner code sign-in UI was deliberately removed per ADR-024 §4.3.
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { whoami } from '../api'
import {
  completeFirebaseMagicLink,
  exchangePwaHandoffCode,
  isFirebaseConfigured,
  isMagicLinkCallback,
  sendFirebaseMagicLink,
  signInWithFirebaseGoogle,
  signInWithFirebasePassword,
  signOutFirebase,
  type ClaimRole,
  type FirebaseSignInResult,
} from '../lib/firebase'
import Spinner from './Spinner'
import type { Editor } from './useEditor'

function isStaffClaim(role: ClaimRole | null): role is 'contractor' | 'staff' | 'supervisor' {
  return role === 'contractor' || role === 'staff' || role === 'supervisor'
}

export default function SignInGate({ note, onSignedIn }: { note: string | null; onSignedIn: (e: Editor) => void }) {
  const { t, i18n } = useTranslation()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [devEmail, setDevEmail] = useState('dev@example.com')

  const [staffOpen, setStaffOpen] = useState(() => isMagicLinkCallback())
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pendingMagicLink, setPendingMagicLink] = useState(() => isMagicLinkCallback())
  const [handoffOpen, setHandoffOpen] = useState(false)
  const [handoffCode, setHandoffCode] = useState('')

  useEffect(() => {
    if (isMagicLinkCallback()) {
      setStaffOpen(true)
      setPendingMagicLink(true)
    }
  }, [])

  // Checks an office/dev token against functions-ops `/api/whoami` (`admins/{email}` live allowlist).
  const checkWithOpsApi = useCallback(
    (token: string, claimRole?: ClaimRole) => {
      setChecking(true)
      setError(null)
      whoami(token)
        .then((who) =>
          onSignedIn({
            token,
            email: who.email,
            role: who.role === 'cleaner' ? 'cleaner' : 'office',
            claimRole,
            name: who.name,
          }),
        )
        .catch((e: unknown) => {
          const raw = e instanceof Error ? e.message : ''
          if (!claimRole && /not on|403|forbidden|not allowed/i.test(raw)) {
            setError(raw ? `${raw} ${t('ops.login.unprovisioned')}` : t('ops.login.unprovisioned'))
          } else {
            setError(raw || t('ops.login.authError'))
          }
        })
        .finally(() => setChecking(false))
    },
    [onSignedIn, t],
  )

  const finishFirebaseSignIn = useCallback(
    (result: FirebaseSignInResult) => {
      if (isStaffClaim(result.claimRole)) {
        onSignedIn({
          token: result.idToken,
          email: result.email,
          uid: result.uid,
          role: 'staff',
          claimRole: result.claimRole,
        })
        setChecking(false)
        return
      }
      // Office accounts (`owner` / `manager` or pre-approved in `admins/{email}`) verify against `/api/whoami`.
      checkWithOpsApi(result.idToken, result.claimRole ?? undefined)
    },
    [checkWithOpsApi, onSignedIn],
  )

  const handleGoogleSignIn = () => {
    if (checking) return
    setChecking(true)
    setError(null)
    setStatusMessage(null)
    signInWithFirebaseGoogle()
      .then((res) => finishFirebaseSignIn(res))
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : t('ops.login.authError'))
        setChecking(false)
      })
  }

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault()
    const cleanEmail = email.trim()
    if (!cleanEmail || checking) return

    // Finish magic-link sign-in if the user arrived via an emailed link.
    if (pendingMagicLink) {
      setChecking(true)
      setError(null)
      setStatusMessage(null)
      completeFirebaseMagicLink(cleanEmail)
        .then((res) => {
          setPendingMagicLink(false)
          finishFirebaseSignIn(res)
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : t('ops.login.authError'))
          setChecking(false)
        })
      return
    }

    if (!password) return
    setChecking(true)
    setError(null)
    setStatusMessage(null)
    signInWithFirebasePassword(cleanEmail, password)
      .then((res) => {
        if (isStaffClaim(res.claimRole) || res.claimRole === 'owner' || res.claimRole === 'manager') {
          finishFirebaseSignIn(res)
        } else {
          void signOutFirebase()
          setError(t('ops.login.roleNotAuthorized', { email: res.email || cleanEmail }))
          setChecking(false)
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('ops.login.authError'))
        setChecking(false)
      })
  }

  const handleSendMagicLink = () => {
    const cleanEmail = email.trim()
    if (!cleanEmail) {
      setError(t('ops.login.emailRequired'))
      return
    }
    if (checking) return
    setChecking(true)
    setError(null)
    setStatusMessage(null)
    sendFirebaseMagicLink(cleanEmail)
      .then(() => setStatusMessage(t('ops.login.magicLinkSent')))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : t('ops.login.authError')))
      .finally(() => setChecking(false))
  }

  const devSubmit = (e: FormEvent) => {
    e.preventDefault()
    const raw = devEmail.trim()
    if (!raw) return
    // Allow testing the isolated Staff/Contractor shell locally in DEV (`staff:<email>` or `contractor:<email>`).
    if (raw.startsWith('contractor:') || raw.startsWith('staff:')) {
      const [prefix, addr] = raw.split(':', 2)
      const cleanAddr = (addr ?? '').trim()
      if (!cleanAddr) return
      onSignedIn({
        token: `dev:${cleanAddr}`,
        email: cleanAddr,
        role: 'staff',
        claimRole: prefix === 'contractor' ? 'contractor' : 'staff',
      })
      return
    }
    checkWithOpsApi(`dev:${raw}`)
  }

  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const message = error ?? note

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <div className="w-full max-w-md rounded border border-sand bg-white p-6 shadow-soft sm:p-8">
        {/* Top bar: brand badge + EN/FR toggle */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded bg-slate-brand font-display text-xl font-bold text-white">
              FN
            </span>
            <h1 className="font-display text-2xl font-bold text-charcoal">{t('ops.login.title')}</h1>
          </div>

          <div className="flex items-center gap-1" role="group" aria-label={t('ops.common.language')}>
            {(['en', 'fr'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => void i18n.changeLanguage(lang)}
                aria-pressed={activeLang === lang}
                className={`min-h-[48px] min-w-[48px] rounded border px-3 text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                  activeLang === lang
                    ? 'border-slate-brand bg-slate-brand text-white'
                    : 'border-sand bg-warm-white text-charcoal hover:bg-cream'
                }`}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <p className="font-body text-base text-text-muted">{t('ops.login.subtitle')}</p>

        {/* Office Google Sign-In */}
        <div className="mt-5 space-y-2">
          <p className="font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
            {t('ops.login.officeHeading')}
          </p>
          <div className="flex min-h-[48px] items-center gap-3">
            {isFirebaseConfigured ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={checking}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded border border-sand bg-warm-white px-4 py-2.5 font-body text-base font-semibold text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-60"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.615 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.64 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                {t('ops.login.googleButton')}
              </button>
            ) : (
              <p className="font-body text-sm text-text-muted">{t('ops.login.googleNotConfigured')}</p>
            )}
            {checking && <Spinner className="size-5 text-slate-brand" />}
          </div>
        </div>

        {/* Staff & Contractors: Firebase Auth Email/Password + Magic Link */}
        <div className="mt-5 border-t border-sand pt-4">
          {!staffOpen ? (
            <button
              type="button"
              onClick={() => {
                setStaffOpen(true)
                setError(null)
              }}
              className="flex min-h-[48px] w-full items-center justify-center rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {t('ops.login.staffToggle')}
            </button>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-3">
              <p className="font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                {t('ops.login.staffHeading')}
              </p>
              <p className="font-body text-base text-text-muted">
                {pendingMagicLink ? t('ops.login.magicLinkPrompt') : t('ops.login.staffHint')}
              </p>
              <div>
                <label htmlFor="ops-login-email" className="mb-1 block font-body text-sm font-medium text-charcoal">
                  {t('ops.login.emailLabel')}
                </label>
                <input
                  id="ops-login-email"
                  type="email"
                  autoComplete="email"
                  placeholder={t('ops.login.emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={checking}
                  className="min-h-[48px] w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
                />
              </div>
              {!pendingMagicLink && (
                <div>
                  <label htmlFor="ops-login-password" className="mb-1 block font-body text-sm font-medium text-charcoal">
                    {t('ops.login.passwordLabel')}
                  </label>
                  <input
                    id="ops-login-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder={t('ops.login.passwordPlaceholder')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={checking}
                    className="min-h-[48px] w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  />
                </div>
              )}
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  disabled={checking || !isFirebaseConfigured || !email.trim() || (!pendingMagicLink && !password)}
                  className="min-h-[48px] w-full rounded bg-slate-brand px-4 py-2 font-body text-base font-semibold text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-60"
                >
                  {t('ops.login.passwordSubmit')}
                </button>
                {!pendingMagicLink && (
                  <button
                    type="button"
                    onClick={handleSendMagicLink}
                    disabled={checking || !isFirebaseConfigured}
                    className="min-h-[48px] w-full rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-60"
                  >
                    {t('ops.login.magicLinkButton')}
                  </button>
                )}
                {!pendingMagicLink && (
                  <button
                    type="button"
                    onClick={() => {
                      setHandoffOpen((o) => !o)
                      setError(null)
                    }}
                    className="min-h-[48px] w-full rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand transition-colors hover:bg-slate-pale"
                  >
                    {t('ops.login.handoffToggle')}
                  </button>
                )}
              </div>
              {handoffOpen && (
                <div className="mt-3 space-y-2 rounded border border-sand bg-warm-white p-3">
                  <label htmlFor="ops-handoff-code" className="block font-body text-sm font-medium text-charcoal">
                    {t('ops.login.handoffLabel')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ops-handoff-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={handoffCode}
                      onChange={(e) => setHandoffCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      disabled={checking}
                      className="min-h-[48px] min-w-0 flex-1 rounded border border-sand bg-white px-3 py-2 font-body text-base tabular-nums text-charcoal"
                    />
                    <button
                      type="button"
                      disabled={checking || handoffCode.length !== 6 || !isFirebaseConfigured}
                      onClick={() => {
                        setChecking(true)
                        setError(null)
                        exchangePwaHandoffCode(handoffCode)
                          .then((res) => finishFirebaseSignIn(res))
                          .catch((err: unknown) => {
                            setError(err instanceof Error ? err.message : t('ops.login.authError'))
                            setChecking(false)
                          })
                      }}
                      className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-semibold text-white hover:bg-slate-dark disabled:opacity-60"
                    >
                      {t('ops.login.handoffSubmit')}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Local dev / pretend-Camelo E2E sign-in (stripped in production builds) */}
        {import.meta.env.DEV && (
          <form onSubmit={devSubmit} className="mt-5 flex gap-2 border-t border-sand pt-4 text-sm">
            <input
              aria-label={t('ops.login.devEmailLabel')}
              value={devEmail}
              onChange={(e) => setDevEmail(e.target.value)}
              className="min-h-[48px] min-w-0 flex-1 rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
            />
            <button
              type="submit"
              className="min-h-[48px] rounded border border-sand bg-warm-white px-3 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
            >
              {t('ops.login.devSignIn')}
            </button>
          </form>
        )}

        {statusMessage && (
          <p role="status" className="mt-4 rounded border border-sand bg-slate-pale px-3 py-2 font-body text-base text-charcoal">
            {statusMessage}
          </p>
        )}

        {message && (
          <p role="alert" className="mt-4 rounded border border-alert/30 bg-alert/10 px-3 py-2 font-body text-base text-alert">
            {message}
          </p>
        )}
      </div>
    </main>
  )
}
