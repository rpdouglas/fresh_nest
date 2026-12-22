// Lightweight, strictly isolated Staff & Contractor shell under /me/* (ADR-024).
// Lazy-loaded ONLY for `contractor` / `staff` / `supervisor` roles — imports ZERO office views,
// ZERO Camelo report code, ZERO recharts/leaflet, and triggers ZERO office `/api/*` requests.
import { cn, resolveAnnouncementCopy, type NativeOpenShiftCard } from '@freshnest/shared'
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardList,
  CloudUpload,
  LogOut,
  Megaphone,
  Smartphone,
  User,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { isFirebaseConfigured } from '../../lib/firebase'
import AnnouncementsPage from '../../staff/AnnouncementsPage'
import JobDetailPage from '../../staff/JobDetailPage'
import LeadPage from '../../staff/LeadPage'
import MyLeadsPage from '../../staff/MyLeadsPage'
import MyWeekPage from '../../staff/MyWeekPage'
import ProfilePage from '../../staff/ProfilePage'
import { StaffProfileProvider, useStaffProfile } from '../../staff/StaffProfileContext'
import { TermsConsentOverlay } from '../../staff/TermsConsentOverlay'
import { useStaffAnnouncements } from '../../staff/useAnnouncements'
import { claimNativeOpenShift, fetchNativeOpenShifts } from '../../staff/cleanerApi'
import { useCleanerWeek } from '../../staff/useCleanerWeek'
import { useNotifications } from '../../staff/useNotifications'
import type { Editor } from '../useEditor'

function shouldOfferBrowserHandoffBanner(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (isStandalone) return false
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
}

interface StaffShellProps {
  editor: Editor
  onSignOut: () => void
}

function StaffShellContent({ editor, onSignOut }: { editor: Editor; onSignOut: () => void }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { staffProfile, isDevMock, error } = useStaffProfile()
  const isContractor = editor.claimRole === 'contractor' || staffProfile?.role === 'contractor'
  const defaultPath = isContractor ? '/me/leads' : '/me/week'
  const { notifications, unreadCount, markAllAsRead } = useNotifications()
  const {
    announcements,
    acknowledgedIds,
    unacknowledgedImportant,
    unreadCount: unreadAnnouncementsCount,
    loading: announcementsLoading,
    acknowledgingId,
    acknowledge,
  } = useStaffAnnouncements()
  const cleanerWeek = useCleanerWeek()
  const [openShifts, setOpenShifts] = useState<NativeOpenShiftCard[]>([])
  const [openShiftsLoading, setOpenShiftsLoading] = useState(false)

  const reloadOpenShifts = useCallback(async () => {
    if (isContractor || isDevMock || !isFirebaseConfigured) return
    setOpenShiftsLoading(true)
    try {
      const list = await fetchNativeOpenShifts()
      setOpenShifts(list)
    } catch {
      // Non-fatal offline
    } finally {
      setOpenShiftsLoading(false)
    }
  }, [isContractor, isDevMock])

  useEffect(() => {
    void reloadOpenShifts()
  }, [reloadOpenShifts])

  const handleClaimOpenShift = useCallback(
    async (visitId: string) => {
      await claimNativeOpenShift(visitId)
      await reloadOpenShifts()
      cleanerWeek.reload()
    },
    [reloadOpenShifts, cleanerWeek],
  )
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [handoffBannerDismissed, setHandoffBannerDismissed] = useState(false)
  const showHandoffBanner =
    !handoffBannerDismissed && !isDevMock && isFirebaseConfigured && shouldOfferBrowserHandoffBanner()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  useEffect(() => {
    document.documentElement.lang = activeLang
  }, [activeLang])

  return (
    <div className="flex min-h-screen flex-col bg-warm-white pb-24 text-charcoal">
      <a
        href="#staff-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-[48px] focus:items-center focus:rounded focus:bg-slate-brand focus:px-4 focus:py-3 focus:font-body focus:text-base focus:text-white"
      >
        {t('ops.staff.skipToContent')}
      </a>

      <header className="sticky top-0 z-40 border-b border-sand bg-white px-4 py-3 shadow-soft">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-brand font-display text-lg font-bold text-white">
              FN
            </span>
            <h1 className="truncate font-display text-2xl font-bold text-charcoal">{t('ops.staff.title')}</h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications bell (lead assignment & in-app alerts) */}
            {staffProfile && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  aria-label={t('fsm.notifications.bell')}
                  aria-expanded={notificationsOpen}
                  className="relative flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-warm-white text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <Bell className="h-5 w-5" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 flex h-5 min-w-5 items-center justify-center rounded bg-red-600 px-1 font-body text-xs font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded border border-sand bg-white text-left shadow-lg">
                    <div className="flex items-center justify-between border-b border-sand bg-cream px-4 py-3">
                      <span className="font-body text-base font-semibold text-charcoal">
                        {t('fsm.notifications.title')}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            void markAllAsRead()
                          }}
                          className="flex min-h-[48px] items-center justify-center rounded px-3 font-body text-sm font-medium text-slate-dark hover:text-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
                        >
                          {t('fsm.notifications.markAllRead')}
                        </button>
                      )}
                    </div>

                    <div className="max-h-64 divide-y divide-sand overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-6 text-center font-body text-sm font-medium text-text-muted">
                          {t('fsm.notifications.empty')}
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false)
                              if (n.type === 'lead_assigned') {
                                void navigate(n.bookingId ? `/me/leads/${n.bookingId}` : '/me/leads')
                              } else {
                                void navigate('/me/leads')
                              }
                            }}
                            className={cn(
                              'flex min-h-[48px] w-full flex-col justify-center px-4 py-3 text-left transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-inset focus:ring-slate-brand',
                              !n.read && 'border-l-4 border-slate-brand bg-slate-pale/30 font-medium',
                            )}
                          >
                            <div className="mb-1 flex items-start justify-between gap-2">
                              <span className="font-body text-sm font-semibold text-charcoal">
                                {t(`fsm.notifications.types.${n.type}`, { defaultValue: n.title })}
                              </span>
                              <span className="whitespace-nowrap font-body text-xs text-text-muted">
                                {new Date(n.createdAt).toLocaleDateString(activeLang === 'fr' ? 'fr-CA' : 'en-CA', {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </span>
                            </div>
                            <p className="mt-0.5 font-body text-base leading-snug text-charcoal">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <a
              href={activeLang === 'fr' ? '/docs/fr/staff/' : '/docs/staff/'}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('ops.staff.helpGuide')}
              title={t('ops.staff.helpGuide')}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-warm-white px-3 text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <BookOpen className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => void i18n.changeLanguage(activeLang === 'en' ? 'fr' : 'en')}
              aria-label={activeLang === 'en' ? t('ops.common.switchToFrench') : t('ops.common.switchToEnglish')}
              className="min-h-[48px] min-w-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {activeLang === 'en' ? 'FR' : 'EN'}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('ops.common.signOut')}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="staff-main-content" tabIndex={-1} className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        {error && (
          <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
            {t(error)}
          </div>
        )}

        {showHandoffBanner && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded border border-sand bg-cream p-4 shadow-soft">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <p className="font-body text-base text-charcoal">{t('ops.handoff.bannerText')}</p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/me/profile#pwa-handoff"
                className="inline-flex min-h-[48px] items-center rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                {t('ops.handoff.bannerCta')}
              </Link>
              <button
                type="button"
                onClick={() => setHandoffBannerDismissed(true)}
                aria-label={t('ops.handoff.dismissBanner')}
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-white text-charcoal hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {unacknowledgedImportant.length > 0 && (
          <section aria-label={t('announcements.staff.pinnedRegion')} className="mb-5 space-y-3">
            {unacknowledgedImportant.map((item) => {
              const copy = resolveAnnouncementCopy(item, activeLang)
              return (
                <div
                  key={item.id}
                  role="region"
                  aria-label={copy.title}
                  className="rounded border-2 border-amber-400 bg-amber-50 p-4 shadow-soft"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-amber-200 px-2.5 py-0.5 font-body text-sm font-semibold text-amber-950">
                      <Megaphone className="h-4 w-4" aria-hidden="true" />
                      {t('announcements.priority.important')}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold text-charcoal">{copy.title}</h2>
                  <p className="mt-1 whitespace-pre-line font-body text-base leading-relaxed text-charcoal">
                    {copy.body}
                  </p>
                  <div className="mt-3">
                    <button
                      type="button"
                      disabled={acknowledgingId === item.id}
                      onClick={() => void acknowledge(item.id)}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
                    >
                      <Check className="h-5 w-5" aria-hidden="true" />
                      {acknowledgingId === item.id
                        ? t('announcements.staff.acknowledging')
                        : t('announcements.staff.gotItButton')}
                    </button>
                  </div>
                </div>
              )
            })}
          </section>
        )}

        {!isContractor && cleanerWeek.pendingSyncCount > 0 && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 p-4 shadow-soft"
          >
            <div className="flex items-center gap-2.5 font-body text-base text-amber-950">
              <CloudUpload className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('cleanerWeek.pendingSyncBanner', { count: cleanerWeek.pendingSyncCount })}</span>
            </div>
            <button
              type="button"
              disabled={cleanerWeek.syncing}
              onClick={() => void cleanerWeek.syncNow()}
              className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
            >
              {cleanerWeek.syncing ? t('cleanerWeek.syncing') : t('cleanerWeek.syncNow')}
            </button>
          </div>
        )}

        <Routes>
          {!isContractor && (
            <>
              <Route
                path="/me/week"
                element={
                  <MyWeekPage
                    weekData={cleanerWeek.weekData}
                    shifts={cleanerWeek.shifts}
                    loading={cleanerWeek.loading}
                    fromCache={cleanerWeek.fromCache}
                    error={cleanerWeek.error}
                    onPrevWeek={cleanerWeek.goPrevWeek}
                    onThisWeek={cleanerWeek.goThisWeek}
                    onNextWeek={cleanerWeek.goNextWeek}
                    onReload={() => {
                      cleanerWeek.reload()
                      void reloadOpenShifts()
                    }}
                    openShifts={openShifts}
                    openShiftsLoading={openShiftsLoading}
                    onClaimOpenShift={handleClaimOpenShift}
                  />
                }
              />
              <Route
                path="/me/jobs/:id"
                element={
                  <JobDetailPage
                    shifts={cleanerWeek.shifts}
                    pendingPhotos={cleanerWeek.pendingPhotos}
                    onDataChanged={async () => {
                      await cleanerWeek.refreshQueueState()
                      cleanerWeek.reload()
                    }}
                  />
                }
              />
            </>
          )}
          <Route path="/me/leads" element={<MyLeadsPage />} />
          <Route path="/me/leads/:id" element={<LeadPage />} />
          <Route
            path="/me/announcements"
            element={
              <AnnouncementsPage
                announcements={announcements}
                acknowledgedIds={acknowledgedIds}
                loading={announcementsLoading}
                acknowledgingId={acknowledgingId}
                onAcknowledge={acknowledge}
              />
            }
          />
          <Route path="/me/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to={defaultPath} replace />} />
        </Routes>
      </main>

      <nav
        aria-label={t('ops.staff.navLabel')}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-sand bg-white pb-[env(safe-area-inset-bottom)] shadow-soft"
      >
        <div className="mx-auto flex w-full max-w-4xl">
          {!isContractor && (
            <NavLink
              to="/me/week"
              className={({ isActive }) =>
                `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 font-body text-sm font-medium transition-colors sm:flex-row sm:gap-2 sm:text-base ${
                  isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
                }`
              }
            >
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
              <span>{t('ops.staff.myWeek')}</span>
            </NavLink>
          )}
          <NavLink
            to="/me/leads"
            className={({ isActive }) =>
              `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 font-body text-sm font-medium transition-colors sm:flex-row sm:gap-2 sm:text-base ${
                isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
              }`
            }
          >
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            <span>{t('ops.staff.myLeads')}</span>
          </NavLink>
          <NavLink
            to="/me/announcements"
            className={({ isActive }) =>
              `relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 font-body text-sm font-medium transition-colors sm:flex-row sm:gap-2 sm:text-base ${
                isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
              }`
            }
          >
            <Megaphone className="h-5 w-5" aria-hidden="true" />
            <span>{t('ops.staff.announcements')}</span>
            {unreadAnnouncementsCount > 0 && (
              <span
                aria-label={t('announcements.staff.unreadBadge', { count: unreadAnnouncementsCount })}
                className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-red-600 px-1.5 font-body text-xs font-bold text-white"
              >
                {unreadAnnouncementsCount}
              </span>
            )}
          </NavLink>
          <NavLink
            to="/me/profile"
            className={({ isActive }) =>
              `flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 font-body text-sm font-medium transition-colors sm:flex-row sm:gap-2 sm:text-base ${
                isActive ? 'bg-slate-pale text-slate-dark' : 'text-text-muted hover:text-charcoal'
              }`
            }
          >
            <User className="h-5 w-5" aria-hidden="true" />
            <span>{t('ops.staff.profile')}</span>
          </NavLink>
        </div>
      </nav>

      <TermsConsentOverlay />
    </div>
  )
}

export default function StaffShell({ editor, onSignOut }: StaffShellProps) {
  return (
    <StaffProfileProvider editor={editor} onNoProfile={onSignOut}>
      <StaffShellContent editor={editor} onSignOut={onSignOut} />
    </StaffProfileProvider>
  )
}
