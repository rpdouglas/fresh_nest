import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Globe } from 'lucide-react'
import SEO from '@/components/seo/SEO'
import { createAdminBooking } from '@/lib/firebase/firestore'
import type { AdminBookingFormData } from '@/lib/schemas/bookingSchema'
import { LoginPanel } from '../LoginPanel'
import { AccessDeniedPanel } from '../AccessDeniedPanel'
import { AdminBookingModal } from '../AdminBookingModal'
import { NewAgreementModal } from '../agreements/NewAgreementModal'
import { RegisterStaffModal } from '../RegisterStaffModal'
import { BOOKING_COUNTS_QUERY_KEY } from '../hooks/useBookingCounts'
import { AGREEMENTS_QUERY_KEY, useRecentBookingsForPrefill } from '../hooks/useAgreements'
import { useAdminNavBadges } from '../hooks/useAdminNavBadges'
import { usePolicySettings } from '../hooks/usePolicySettings'
import { useStaff, type RegisterStaffInput } from '../hooks/useStaff'
import {
  AdminAuthProvider,
  AdminShellActionsProvider,
  useAdminAuthContext,
  type AdminAuthState,
} from './AdminAuthContext'
import { AdminSidebar } from './AdminSidebar'
import { AdminBottomNav } from './AdminBottomNav'
import { AdminMoreSheet } from './AdminMoreSheet'
import { AdminTopBar } from './AdminTopBar'
import { AdminCommandPalette } from './AdminCommandPalette'
import { resolveAdminPageTitleKey, resolveLegacyTabRedirect } from './adminNav'

function AdminSectionLoader() {
  return (
    <div className="min-h-[30vh] flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-slate-brand border-t-transparent rounded animate-spin" />
    </div>
  )
}

function AdminQuickActionModals({
  adminEmail,
  bookingOpen,
  agreementOpen,
  agreementModalKey,
  staffOpen,
  onCloseBooking,
  onCloseAgreement,
  onCloseStaff,
}: {
  adminEmail: string
  bookingOpen: boolean
  agreementOpen: boolean
  agreementModalKey: number
  staffOpen: boolean
  onCloseBooking: () => void
  onCloseAgreement: () => void
  onCloseStaff: () => void
}) {
  const queryClient = useQueryClient()
  const { policy } = usePolicySettings(agreementOpen || staffOpen)
  const prefillQuery = useRecentBookingsForPrefill(agreementOpen)
  const { registerStaff } = useStaff(staffOpen)

  const handleCreateBooking = async (data: AdminBookingFormData, email: string) => {
    await createAdminBooking(data, email)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['bookings'] }),
      queryClient.invalidateQueries({ queryKey: BOOKING_COUNTS_QUERY_KEY }),
    ])
  }

  const handleRegisterStaff = async (input: RegisterStaffInput) => {
    await registerStaff(input)
  }

  return (
    <>
      {bookingOpen && (
        <AdminBookingModal
          isOpen
          onClose={onCloseBooking}
          onSubmit={handleCreateBooking}
          adminEmail={adminEmail}
        />
      )}

      {agreementOpen && (
        <NewAgreementModal
          key={agreementModalKey}
          open
          onClose={onCloseAgreement}
          onCreated={() => {
            void queryClient.invalidateQueries({ queryKey: AGREEMENTS_QUERY_KEY })
          }}
          bookings={prefillQuery.data ?? []}
          policy={policy}
        />
      )}

      {staffOpen && (
        <RegisterStaffModal
          isOpen
          onClose={onCloseStaff}
          onRegister={handleRegisterStaff}
          policy={policy}
        />
      )}
    </>
  )
}

function AdminShellInner() {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const {
    user,
    loading,
    checkingAccess,
    isAuthorized,
    isOwner,
    authError,
    handleSignIn,
    handleSignOut,
  } = useAdminAuthContext()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [bookingModalOpen, setBookingModalOpen] = useState(false)
  const [agreementModalOpen, setAgreementModalOpen] = useState(false)
  const [agreementModalKey, setAgreementModalKey] = useState(0)
  const [staffModalOpen, setStaffModalOpen] = useState(false)

  // Keep <html lang="..."> synced since /admin/* is outside public marketing Layout
  useEffect(() => {
    document.documentElement.lang = i18n.language
  }, [i18n.language])

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  // Global Ctrl+K / Cmd+K command palette shortcut
  useEffect(() => {
    if (!isAuthorized) return
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isAuthorized])

  const badges = useAdminNavBadges(isAuthorized, location.pathname)

  const openCommandPalette = useCallback(() => setPaletteOpen(true), [])
  const openNewBooking = useCallback(() => setBookingModalOpen(true), [])
  const openNewAgreement = useCallback(() => {
    setAgreementModalKey((k) => k + 1)
    setAgreementModalOpen(true)
  }, [])
  const openRegisterStaff = useCallback(() => setStaffModalOpen(true), [])

  const shellActions = useMemo(
    () => ({
      openCommandPalette,
      openNewBooking,
      openNewAgreement,
      openRegisterStaff,
    }),
    [openCommandPalette, openNewBooking, openNewAgreement, openRegisterStaff],
  )

  const currentLang = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const nextLang = currentLang === 'fr' ? 'en' : 'fr'

  // Loading / auth verification gate
  if (loading || checkingAccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-warm-white px-4">
        <SEO title={t('admin.meta.title')} description={t('admin.meta.description')} noindex />
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-slate-brand border-t-transparent rounded animate-spin" />
          {checkingAccess && (
            <p className="font-body text-base text-text-muted">
              {t('admin.login.checkingAccess')}
            </p>
          )}
        </div>
      </div>
    )
  }

  // Unauthenticated or unauthorized gate — clean standalone card with EN/FR toggle, zero marketing chrome
  if (!user || !isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col bg-warm-white">
        <SEO title={t('admin.meta.title')} description={t('admin.meta.description')} noindex />
        <header className="h-16 bg-white border-b border-sand px-4 md:px-6 flex items-center justify-between">
          <Link
            to="/"
            className="min-h-[48px] inline-flex items-center gap-2.5 rounded px-2 text-charcoal hover:text-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <span className="w-9 h-9 rounded bg-slate-brand text-white font-display text-xl font-bold inline-flex items-center justify-center">
              FN
            </span>
            <span className="font-display text-xl font-bold text-charcoal">Fresh Nest</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              void i18n.changeLanguage(nextLang)
            }}
            aria-label={t('admin.shell.switchLanguage')}
            className="min-h-[48px] min-w-[48px] px-3 rounded border border-sand bg-white hover:bg-cream text-charcoal font-body text-base font-medium inline-flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Globe className="w-4 h-4 text-slate-brand" aria-hidden="true" />
            <span>{t('admin.shell.switchLanguageShort')}</span>
          </button>
        </header>

        <main id="admin-main-content" className="flex-1 flex items-center justify-center p-4 md:p-8">
          {user && !isAuthorized ? (
            <AccessDeniedPanel
              user={user}
              handleSignOut={handleSignOut}
              authError={authError}
            />
          ) : (
            <LoginPanel handleSignIn={handleSignIn} authError={authError} />
          )}
        </main>
      </div>
    )
  }

  // Backward-compatible ?tab= redirects (P3-E43): `/admin?tab=pipeline` -> `/admin/leads`
  const legacyTab = searchParams.get('tab')
  if (legacyTab) {
    const targetPath = resolveLegacyTabRedirect(legacyTab, isOwner)
    if (targetPath) {
      const preserved = new URLSearchParams(searchParams)
      preserved.delete('tab')
      const qs = preserved.toString()
      return <Navigate to={qs ? `${targetPath}?${qs}` : targetPath} replace />
    }
  }

  const pageTitle = t(resolveAdminPageTitleKey(location.pathname))

  return (
    <AdminShellActionsProvider actions={shellActions}>
      <div className="min-h-screen flex bg-warm-white text-charcoal">
        <SEO title={t('admin.meta.title')} description={t('admin.meta.description')} noindex />

        <a
          href="#admin-main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:min-h-[48px] focus:px-4 focus:py-2 focus:rounded focus:bg-slate-brand focus:text-white focus:font-body focus:text-base"
        >
          {t('admin.nav.skipToContent')}
        </a>

        <AdminSidebar
          isOwner={isOwner}
          badges={badges}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <AdminTopBar
            title={pageTitle}
            user={user}
            isOwner={isOwner}
            onSignOut={handleSignOut}
            onOpenPalette={openCommandPalette}
          />

          <main
            id="admin-main-content"
            role="main"
            tabIndex={-1}
            className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-8"
          >
            <div className="max-w-[1440px] mx-auto w-full">
              <Suspense fallback={<AdminSectionLoader />}>
                <Outlet />
              </Suspense>
            </div>
          </main>
        </div>

        <AdminBottomNav
          badges={badges}
          moreOpen={moreOpen}
          onOpenMore={() => setMoreOpen(true)}
        />

        <AdminMoreSheet
          open={moreOpen}
          onClose={() => setMoreOpen(false)}
          isOwner={isOwner}
          badges={badges}
        />

        {paletteOpen && (
          <AdminCommandPalette
            open
            onClose={() => setPaletteOpen(false)}
            isOwner={isOwner}
            onNewBooking={openNewBooking}
            onNewAgreement={openNewAgreement}
            onRegisterStaff={openRegisterStaff}
          />
        )}

        <AdminQuickActionModals
          adminEmail={user.email ?? ''}
          bookingOpen={bookingModalOpen}
          agreementOpen={agreementModalOpen}
          agreementModalKey={agreementModalKey}
          staffOpen={staffModalOpen}
          onCloseBooking={() => setBookingModalOpen(false)}
          onCloseAgreement={() => setAgreementModalOpen(false)}
          onCloseStaff={() => setStaffModalOpen(false)}
        />
      </div>
    </AdminShellActionsProvider>
  )
}

interface AdminLayoutProps {
  /** Optional auth context override for unit tests. */
  authOverride?: AdminAuthState
}

/**
 * P3-E43: Standalone Admin Portal shell outside public marketing `Layout`.
 * Zero public Navbar, Footer, CookieBanner, InstallPrompt, `JsonLd`, or marketing GA4 page views.
 */
export default function AdminLayout({ authOverride }: AdminLayoutProps = {}) {
  return (
    <AdminAuthProvider value={authOverride}>
      <AdminShellInner />
    </AdminAuthProvider>
  )
}
