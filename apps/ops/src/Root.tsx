// Role-gated OpsRoot (ADR-024):
// - Unauthenticated: SignInGate (Firebase Auth Google for Office + Email/Password & Magic Link for Staff/Contractors)
// - Staff / Contractor (`role === 'staff'`): lazy-loads StaffShell ONLY — never fetches OfficeApp, Camelo reports, or /api/*
// - Office (`role === 'office'`): lazy-loads OfficeApp (grouped sidebar + clean root URLs)
// - Legacy dev/E2E cleaner harness (`role === 'cleaner'`): lazy-loads MyWeekView (unreachable in prod while SCHEDULE_STAFF="off")
import { Suspense, lazy, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import SignInGate from './components/SignInGate'
import Spinner from './components/Spinner'
import { useEditor } from './components/useEditor'
import { forgetLoaded } from './lib/queries'

const OfficeApp = lazy(() => import('./App'))
const StaffShell = lazy(() => import('./components/layout/StaffShell'))
const MyWeekView = lazy(() => import('./components/MyWeekView'))

function ShellLoader({ label }: { label: string }) {
  return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-warm-white text-text-muted">
      <Spinner className="size-10 text-slate-brand" />
      <p className="font-body text-base">{label}</p>
    </div>
  )
}

export default function Root() {
  const { t } = useTranslation()
  const session = useEditor()
  const { editor, note, signIn, expire, signOut } = session
  const leave = useCallback(() => {
    signOut()
    forgetLoaded()
  }, [signOut])

  if (!editor) return <SignInGate note={note} onSignedIn={signIn} />

  if (editor.role === 'staff') {
    return (
      <Suspense fallback={<ShellLoader label={t('ops.common.loadingStaff')} />}>
        <StaffShell editor={editor} onSignOut={leave} />
      </Suspense>
    )
  }

  if (editor.role === 'cleaner') {
    return (
      <Suspense fallback={<ShellLoader label={t('ops.common.loadingStaff')} />}>
        <MyWeekView editor={editor} onExpired={expire} onSignOut={leave} />
      </Suspense>
    )
  }

  return (
    <Suspense fallback={<ShellLoader label={t('ops.common.loadingReport')} />}>
      <OfficeApp session={session} />
    </Suspense>
  )
}
