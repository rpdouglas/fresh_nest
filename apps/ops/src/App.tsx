import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { isAdminPathname, resolveAdminRouteTitleKey } from './admin/adminRoutes'
import { useAdminNavBadges } from './admin/components/hooks/useAdminNavBadges'
import type { AdminShellActions } from './admin/context/AdminAuthContext'
import { isSignInError } from './api'
import ErrorBoundary from './components/ErrorBoundary'
import FilterBar from './components/FilterBar'
import AppHeader from './components/AppHeader'
import AccountMenu from './components/AccountMenu'
import HubTabs from './components/HubTabs'
import OfficeNav from './components/layout/OfficeNav'
import Spinner from './components/Spinner'
import WeekBar from './components/WeekBar'
import SignInGate from './components/SignInGate'
import type { useEditor } from './components/useEditor'
import { isFirebaseConfigured } from './lib/firebase'
import { NO_FILTERS, filterShifts } from './lib/schedule'
import { fridayOf, lastCompletedPeriod, resolveDefaultPeriod } from './lib/payroll'
import { applyConfirmed, forgetLoaded, periodQuery, reviewQuery, settingsQuery, weekQuery } from './lib/queries'
import { setErrorReporter } from './lib/clientError'
import { ExportError, createDoc, googleClientId, preloadGoogle } from './lib/googleDoc'
import { HUBS, hubOf } from './lib/hubs'
import { buildOfficeUrl, readOfficeLocation, resolveLegacyOfficeRedirect } from './lib/routes'
import { TZ, addDays, isValidDate, mondayOf, todayIn } from './lib/week'
import {
  AttendanceView,
  CapacityView,
  ClientHoursView,
  DashboardView,
  FeedbackView,
  LiveView,
  MyWeekView,
  PricingView,
  ClientPatternsView,
  InvoicingView,
  PayrollView,
  PunctualityView,
  ReviewView,
  SchedVsActualView,
  WeekReports,
  prefetchReports,
} from './lazyReports'
import { reportTitle } from './reports'
import type { AbsencePrefill, AttendanceRecord, ReviewResponse, Shift, Timesheet, View } from './types'

const AdminWorkspace = lazy(() => import('./admin/AdminWorkspace'))
const OfficeCommandPalette = lazy(() => import('./components/layout/OfficeCommandPalette'))
const OfficeQuickModals = lazy(() => import('./admin/OfficeQuickModals'))
const LogAbsenceModal = lazy(() =>
  import('./components/attendance/LogAbsenceModal').then((m) => ({ default: m.LogAbsenceModal })),
)

/** A week of shifts or a pay period of timesheets, whichever the report on screen needs. */
interface Loaded {
  shifts: Shift[]
  timesheets: Timesheet[]
  /** Only for the unapproved-timesheets review. */
  review: ReviewResponse | null
  at: Date
}

const STORAGE_SIDEBAR_COLLAPSED = 'ops.sidebarCollapsed'

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_SIDEBAR_COLLAPSED) === '1'
  } catch {
    return false
  }
}

/** The site as the office sees it. `session` is held by Root, which lazy-loads this only for Owner/Manager. */
export default function App({ session }: { session: ReturnType<typeof useEditor> }) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed)
  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_SIDEBAR_COLLAPSED, next ? '1' : '0')
      } catch {
        // ignore storage restrictions
      }
      return next
    })
  }, [])
  const [mobileAdminOpen, setMobileAdminOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [newBookingOpen, setNewBookingOpen] = useState(false)
  const [newAgreementOpen, setNewAgreementOpen] = useState(false)
  const [registerStaffOpen, setRegisterStaffOpen] = useState(false)
  const [absenceModal, setAbsenceModal] = useState<{
    open: boolean
    prefill: AbsencePrefill | null
    editRecord: AttendanceRecord | null
  }>({ open: false, prefill: null, editRecord: null })
  const isAdminRoute = isAdminPathname(location.pathname)

  const openLogAbsence = useCallback((prefill?: AbsencePrefill) => {
    setAbsenceModal({ open: true, prefill: prefill ?? null, editRecord: null })
  }, [])
  const openEditAbsence = useCallback((record: AttendanceRecord) => {
    setAbsenceModal({ open: true, prefill: null, editRecord: record })
  }, [])
  const closeAbsenceModal = useCallback(() => {
    setAbsenceModal({ open: false, prefill: null, editRecord: null })
  }, [])

  // Global Ctrl/⌘-K (command palette) and `[` (collapse/expand desktop sidebar) shortcuts.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (isEditable) return
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
        return
      }
      if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditable) {
        e.preventDefault()
        toggleSidebarCollapsed()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleSidebarCollapsed])

  const shellActions = useMemo<AdminShellActions>(
    () => ({
      openCommandPalette: () => setPaletteOpen(true),
      openNewBooking: () => setNewBookingOpen(true),
      openNewAgreement: () => setNewAgreementOpen(true),
      openRegisterStaff: () => setRegisterStaffOpen(true),
    }),
    [],
  )

  const thisWeek = useMemo(() => mondayOf(todayIn(TZ)), [])
  const thisPeriod = useMemo(() => fridayOf(todayIn(TZ)), [])
  const lastPeriod = useMemo(() => lastCompletedPeriod(todayIn(TZ)), [])
  // Client hours opens on the seven days ending yesterday.
  const last7 = useMemo(() => addDays(todayIn(TZ), -7), [])

  const { editor, note, signIn, expire, signOut: endSignIn } = session
  const token = editor?.token ?? null

  // Explicit ?period= in the URL always takes precedence over the smart default.
  const explicitPeriod = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('period')
    return isValidDate(raw) ? fridayOf(raw) : null
  }, [location.search])

  // Check last completed period once on /pay entry to decide whether to open lastPeriod (waiting approvals)
  // or thisPeriod (all settled), and pin that initial choice while the user stays on /pay.
  const [pinnedDefaultPeriod, setPinnedDefaultPeriod] = useState<string | null>(null)
  const initialNavState = useMemo(
    () => readOfficeLocation(location.pathname, location.search, { thisWeek, lastPeriod, last7 }),
    [location.pathname, location.search, thisWeek, lastPeriod, last7],
  )
  const onPayHub =
    !isAdminRoute &&
    (initialNavState.view === 'payroll' ||
      initialNavState.view === 'review' ||
      initialNavState.view === 'schedvsactual' ||
      initialNavState.view === 'punctuality')
  const lastPeriodReviewQ = useQuery({
    ...reviewQuery(lastPeriod, token ?? ''),
    enabled: !!token && onPayHub,
  })
  const liveDefaultPeriod = useMemo(
    () => (lastPeriodReviewQ.data ? resolveDefaultPeriod(lastPeriod, thisPeriod, lastPeriodReviewQ.data.timesheets) : null),
    [lastPeriodReviewQ.data, lastPeriod, thisPeriod],
  )
  useEffect(() => {
    if (!onPayHub) {
      setPinnedDefaultPeriod((prev) => (prev === null ? prev : null))
      return
    }
    if (explicitPeriod === null && pinnedDefaultPeriod === null && liveDefaultPeriod !== null) {
      setPinnedDefaultPeriod(liveDefaultPeriod)
    }
  }, [onPayHub, explicitPeriod, pinnedDefaultPeriod, liveDefaultPeriod])

  const effectiveDefaultPeriod = pinnedDefaultPeriod ?? liveDefaultPeriod ?? lastPeriod
  const resolvingDefault = !!token && onPayHub && explicitPeriod === null && pinnedDefaultPeriod === null && liveDefaultPeriod === null
  const dateDefaults = useMemo(
    () => ({ thisWeek, lastPeriod: effectiveDefaultPeriod, last7 }),
    [thisWeek, effectiveDefaultPeriod, last7],
  )

  // Canonicalize legacy URLs (`/?view=*`, `/`, `/login`, `/admin/*`) onto clean root paths preserving dates.
  const legacyRedirect = resolveLegacyOfficeRedirect(location.pathname, location.search)
  useEffect(() => {
    if (legacyRedirect) {
      void navigate(legacyRedirect, { replace: true })
    }
  }, [legacyRedirect, navigate])

  const navState = useMemo(
    () => readOfficeLocation(location.pathname, location.search, dateDefaults),
    [location.pathname, location.search, dateDefaults],
  )
  const { weekStart, periodStart, hoursStart, view } = navState

  const reviewView = view === 'review'
  const svaView = view === 'schedvsactual'
  const punctualityView = view === 'punctuality'
  const needsReview = view === 'payroll' || reviewView || svaView || punctualityView
  const payroll = view === 'payroll' || needsReview
  const invoicingView = view === 'invoicing'
  const clientHours = view === 'clienthours' || invoicingView
  const timesheetView = payroll || clientHours
  const feedbackView = view === 'feedback'
  const attendanceView = view === 'attendance'
  const dashboardView = view === 'dashboard'
  const liveView = view === 'live'
  const pricingView = view === 'pricing'
  const patternsView = view === 'patterns'
  const capacityView = view === 'capacity'
  const myWeekView = view === 'myweek'
  const ownData = feedbackView || attendanceView || dashboardView || pricingView || patternsView || capacityView || myWeekView || liveView
  const start = payroll ? periodStart : clientHours ? hoursStart : weekStart

  const liveFirebase = Boolean(editor && isFirebaseConfigured && !editor.token.startsWith('dev:'))
  const navBadges = useAdminNavBadges(liveFirebase, location.pathname)
  const today = useMemo(() => todayIn(TZ), [])
  const [filters, setFilters] = useState(NO_FILTERS)
  const [exported, setExported] = useState<
    { status: 'working' } | { status: 'done'; url: string } | { status: 'error'; message: string } | null
  >(null)

  // faults in the site are reported as the person signed in, with the report that was open
  useEffect(() => setErrorReporter(editor?.token ?? null, view), [editor, view])

  const pageTitle = isAdminRoute
    ? t(resolveAdminRouteTitleKey(location.pathname))
    : attendanceView
      ? t('ops.attendance.title')
      : capacityView
        ? t('ops.capacity.title')
        : reportTitle(view)

  useEffect(() => {
    if (!editor) {
      document.title = 'Fresh Nest Ops'
      return
    }
    document.title = `${pageTitle} · Fresh Nest Ops`
  }, [editor, pageTitle])

  const wanted = !!token && !ownData && !isAdminRoute
  const kind = needsReview ? 'review' : timesheetView ? 'period' : 'week'
  const weekQ = useQuery({ ...weekQuery(start, token ?? ''), enabled: wanted && kind === 'week' })
  const periodQ = useQuery({ ...periodQuery(start, token ?? ''), enabled: wanted && kind === 'period' })
  const reviewQ = useQuery({ ...reviewQuery(start, token ?? ''), enabled: wanted && kind === 'review' && !resolvingDefault })
  const query = kind === 'review' ? reviewQ : kind === 'period' ? periodQ : weekQ
  const settingsQ = useQuery({ ...settingsQuery(token ?? ''), enabled: !!token && !isAdminRoute })
  const graceMinutes = settingsQ.data?.grace.minutes ?? 15
  const autoApproveSettings = settingsQ.data?.autoApprove
  const autoApproveLastRun = settingsQ.data?.autoApproveLastRun ?? null
  const capacitySettings = settingsQ.data?.capacity
  const { refetch } = query
  const { refetch: refetchLastPeriod } = lastPeriodReviewQ
  const reloadNow = useCallback(() => {
    if (resolvingDefault) {
      void refetchLastPeriod()
      return
    }
    void refetch()
  }, [resolvingDefault, refetchLastPeriod, refetch])

  const failure = wanted ? (resolvingDefault ? lastPeriodReviewQ.error : query.error) : null
  useEffect(() => {
    if (!isSignInError(failure)) return
    expire(failure.reason === 'not_signed_in' ? 'Your Google sign-in has expired. Sign in again to continue.' : failure.message)
  }, [failure, expire])

  const busy = wanted && (resolvingDefault ? lastPeriodReviewQ.isFetching : query.isFetching)
  const error = failure && !isSignInError(failure) ? failure.message || 'Something went wrong' : null

  const navigateOffice = useCallback(
    (next: typeof navState, pushHistory: boolean) => {
      const target = buildOfficeUrl(next, dateDefaults)
      const current = `${location.pathname}${location.search}`
      if (target === current) return
      // Synchronous commit avoids a 1-frame transition lag between clicking a hub and rendering its sub-tabs.
      void navigate(target, { replace: !pushHistory, flushSync: true })
    },
    [dateDefaults, location.pathname, location.search, navigate],
  )

  // A report chosen from a hub or tab pushes a history step so Back returns to the previous view.
  const chooseView = useCallback(
    (v: View) => {
      if (!isAdminRoute && v === view) return
      navigateOffice({ ...navState, view: v }, true)
    },
    [isAdminRoute, navState, navigateOffice, view],
  )

  const signOut = useCallback(() => {
    endSignIn()
    forgetLoaded()
  }, [endSignIn])

  const weekData = weekQ.data
  const periodData = periodQ.data
  const reviewData = reviewQ.data
  const loadedAt = query.dataUpdatedAt
  const loaded = useMemo((): Loaded | null => {
    if (!wanted || resolvingDefault) return null
    const at = new Date(loadedAt)
    if (kind === 'review') return reviewData ? { shifts: [], timesheets: [], review: reviewData, at } : null
    if (kind === 'period') return periodData ? { shifts: [], timesheets: periodData.timesheets, review: null, at } : null
    return weekData ? { shifts: weekData.shifts, timesheets: [], review: null, at } : null
  }, [wanted, resolvingDefault, kind, weekData, periodData, reviewData, loadedAt])

  const loadedShifts = useMemo(() => loaded?.shifts ?? [], [loaded])
  const timesheets = useMemo(() => loaded?.timesheets ?? [], [loaded])

  const canExport = view === 'teams' && !!googleClientId
  useEffect(() => {
    if (canExport && token) preloadGoogle().catch(() => {})
  }, [canExport, token])

  const exportDoc = () => {
    setExported({ status: 'working' })
    Promise.all([import('./lib/teams'), import('./lib/teamsText')])
      .then(([{ buildTeamDays }, { teamsDocTitle, teamsText }]) => {
        const visible = filterShifts(loadedShifts, filters)
        if (!visible.length) throw new ExportError('No visits match these filters.')
        return createDoc(teamsDocTitle(weekStart), teamsText(weekStart, buildTeamDays(visible)))
      })
      .then((url) => setExported({ status: 'done', url }))
      .catch((e: unknown) =>
        setExported({ status: 'error', message: e instanceof ExportError ? e.message : 'The export failed. Please try again.' }),
      )
  }

  useEffect(() => {
    if (!token) return
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetchReports)
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(prefetchReports, 2000)
    return () => clearTimeout(id)
  }, [token])

  if (!editor) return <SignInGate note={note} onSignedIn={signIn} />

  const ready = loaded !== null
  const goTo = (w: string) =>
    navigateOffice(
      payroll ? { ...navState, periodStart: w } : clientHours ? { ...navState, hoursStart: w } : { ...navState, weekStart: w },
      false,
    )

  const homePeriod = liveDefaultPeriod ?? lastPeriod
  const homePeriodLabel = homePeriod === thisPeriod ? 'This period' : 'Last period'
  const hub = hubOf(view)
  const isOwner = editor.claimRole !== 'manager'
  return (
    <div
      className={`min-h-screen bg-cream pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0 print:p-0 ${
        sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[264px]'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-slate-brand focus:px-4 focus:py-3 focus:font-body focus:text-base focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-white print:hidden"
      >
        {t('admin.nav.skipToContent')}
      </a>
      <OfficeNav
        hub={hub.id}
        view={view}
        activeAdminPath={isAdminRoute ? location.pathname : null}
        isOwner={isOwner}
        badges={navBadges}
        onHub={(id) => chooseView(HUBS.find((h) => h.id === id)!.pages[0].views[0])}
        onSelectView={chooseView}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebarCollapsed}
        mobileMenuOpen={mobileAdminOpen}
        onOpenMobileMenu={() => setMobileAdminOpen(true)}
        onCloseMobileMenu={() => setMobileAdminOpen(false)}
        onOpenPalette={() => setPaletteOpen(true)}
        onNewBooking={() => setNewBookingOpen(true)}
        onNewAgreement={() => setNewAgreementOpen(true)}
        onRegisterStaff={() => setRegisterStaffOpen(true)}
        onLogAbsence={() => openLogAbsence()}
      />
      <AppHeader
        title={pageTitle}
        busy={!isAdminRoute && busy}
        hasData={ready}
        weekStart={start}
        thisWeek={payroll ? homePeriod : clientHours ? last7 : thisWeek}
        homeLabel={payroll ? homePeriodLabel : clientHours ? 'Last 7 days' : 'This week'}
        snap={payroll ? fridayOf : clientHours ? (d) => d : mondayOf}
        onWeek={goTo}
        printable={!isAdminRoute && view !== 'dashboard' && view !== 'live'}
        searchButton={
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={t('ops.palette.triggerLabel')}
            title="Ctrl+K / ⌘K"
            className="flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded border border-sand bg-white px-3 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand lg:hidden"
          >
            <Search className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            <span className="hidden md:inline">{t('ops.palette.quickJump')}</span>
            <kbd className="hidden rounded border border-sand bg-warm-white px-1.5 py-0.5 font-body text-xs text-text-muted md:inline">
              ⌘K
            </kbd>
          </button>
        }
        account={
          <AccountMenu
            email={editor.email}
            loadedAt={ready && loaded && !ownData && !isAdminRoute ? loaded.at : null}
            busy={!isAdminRoute && busy}
            onRefresh={reloadNow}
            onSignOut={signOut}
          />
        }
        hideDates={ownData || isAdminRoute}
        onExport={!isAdminRoute && canExport && ready && loadedShifts.length > 0 ? exportDoc : undefined}
        exporting={exported?.status === 'working'}
      />
      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto px-4 py-5 outline-none sm:px-6 print:p-0 print:pt-3 ${isAdminRoute || view === 'teams' || timesheetView || dashboardView || attendanceView || capacityView ? 'max-w-[1240px]' : 'max-w-5xl'}`}
      >
        {isAdminRoute ? (
          <ErrorBoundary key={location.pathname}>
            <Suspense
              fallback={
                <div role="status" className="flex flex-col items-center gap-4 py-20 text-text-muted">
                  <Spinner className="size-10 text-slate-brand" />
                  <p>{t('ops.common.loading')}</p>
                </div>
              }
            >
              <AdminWorkspace editor={editor} onSignOut={signOut} actions={shellActions} />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <>
        <HubTabs hub={hub} view={view} onView={chooseView} />
        {!ownData && <WeekBar start={start} unit={payroll ? 'period' : 'week'} prefix={payroll ? 'Pay period' : undefined} onStep={goTo} />}
        {!payroll && !ownData && !invoicingView && (
          <ErrorBoundary quiet dataKey={loaded?.at.getTime()}>
            <FilterBar
              view={view}
              clientHours={clientHours}
              shifts={loadedShifts}
              timesheets={timesheets}
              filters={filters}
              onFilters={setFilters}
            />
          </ErrorBoundary>
        )}

        {exported?.status === 'done' && (
          <p
            role="status"
            className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900 print:hidden"
          >
            <span>Google Doc created.</span>
            <a href={exported.url} target="_blank" rel="noreferrer" className="font-semibold underline">
              Open it
            </a>
            <button className="ml-auto text-sm underline" onClick={() => setExported(null)}>
              Dismiss
            </button>
          </p>
        )}
        {exported?.status === 'error' && (
          <p
            role="alert"
            className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-red-300 bg-red-50 px-4 py-3 text-red-800 print:hidden"
          >
            <span>{exported.message}</span>
            <button className="ml-auto text-sm underline" onClick={() => setExported(null)}>
              Dismiss
            </button>
          </p>
        )}

        {error && !ownData && (
          <p role="alert" className="mb-4 rounded border border-red-300 bg-red-50 px-4 py-3 text-red-800">
            {error}
          </p>
        )}

        <ErrorBoundary key={view} dataKey={ownData ? undefined : loaded?.at.getTime()} onRetry={reloadNow}>
          <Suspense
            fallback={
              <div role="status" className="flex flex-col items-center gap-4 py-20 text-text-muted">
                <Spinner className="size-10 text-slate-brand" />
                <p>Loading the report…</p>
              </div>
            }
          >
            {feedbackView && <FeedbackView editor={editor} today={today} onExpired={expire} />}
            {attendanceView && (
              <AttendanceView
                editor={editor}
                today={today}
                onExpired={expire}
                onLogAbsence={openLogAbsence}
                onEditAbsence={openEditAbsence}
              />
            )}
            {pricingView && <PricingView editor={editor} today={today} onExpired={expire} />}
            {patternsView && <ClientPatternsView editor={editor} today={today} onExpired={expire} />}
            {capacityView && <CapacityView editor={editor} today={today} settings={capacitySettings} onExpired={expire} />}
            {myWeekView && <MyWeekView editor={editor} onExpired={expire} />}
            {liveView && <LiveView editor={editor} onExpired={expire} graceMinutes={graceMinutes} onLogAbsence={openLogAbsence} />}
            {dashboardView && (
              <DashboardView
                editor={editor}
                onExpired={expire}
                onOpen={(v, at) =>
                  navigateOffice(
                    {
                      view: v,
                      weekStart: at && (v === 'teams' || v === 'client' || v === 'staff') ? mondayOf(at) : navState.weekStart,
                      periodStart:
                        at && (v === 'payroll' || v === 'review' || v === 'schedvsactual' || v === 'punctuality')
                          ? fridayOf(at)
                          : navState.periodStart,
                      hoursStart: at && (v === 'invoicing' || v === 'clienthours') ? at : navState.hoursStart,
                    },
                    true,
                  )
                }
                graceMinutes={graceMinutes}
                autoApprove={autoApproveSettings}
                autoApproveLastRun={autoApproveLastRun}
                actions={{
                  onOpenPalette: shellActions.openCommandPalette,
                  onNewBooking: shellActions.openNewBooking,
                  onNewAgreement: shellActions.openNewAgreement,
                  onRegisterStaff: shellActions.openRegisterStaff,
                  onLogAbsence: () => openLogAbsence(),
                }}
              />
            )}

            {ready && svaView && loaded.review && <SchedVsActualView data={loaded.review} loadedAt={loaded.at.getTime()} />}
            {ready && punctualityView && loaded.review && (
              <PunctualityView
                data={loaded.review}
                loadedAt={loaded.at.getTime()}
                graceMinutes={graceMinutes}
                onOpenAttendance={() => chooseView('attendance')}
              />
            )}
            {ready && reviewView && loaded.review && (
              <ReviewView
                periodStart={periodStart}
                data={loaded.review}
                loadedAt={loaded.at.getTime()}
                editor={editor}
                isOwner={isOwner}
                autoApprove={autoApproveSettings}
                autoApproveLastRun={autoApproveLastRun}
                expire={expire}
                onChanged={reloadNow}
                onApplied={applyConfirmed}
              />
            )}
            {ready && view === 'payroll' && loaded.review && (
              <PayrollView
                periodStart={periodStart}
                timesheets={loaded.review.timesheets}
                shifts={loaded.review.shifts}
                loadedAt={loaded.at.getTime()}
                onChanged={reloadNow}
                onApplied={applyConfirmed}
                editor={editor}
                expire={expire}
              />
            )}
            {ready && invoicingView && <InvoicingView start={hoursStart} timesheets={timesheets} editor={editor} onExpired={expire} />}
            {ready && view === 'clienthours' && (
              <ClientHoursView start={hoursStart} timesheets={timesheets} filters={filters} editor={editor} onExpired={expire} />
            )}
            {ready && !timesheetView && !ownData && (
              <WeekReports
                view={view}
                weekStart={weekStart}
                shifts={loadedShifts}
                filters={filters}
                editor={editor}
                onExpired={expire}
                onLogAbsence={openLogAbsence}
              />
            )}
            {!ready && !error && !ownData && (
              <div role="status" className="flex flex-col items-center gap-4 py-20 text-text-muted">
                <Spinner className="size-10 text-slate-brand" />
                <p>Loading {needsReview ? 'timesheets and shifts' : timesheetView ? 'timesheets' : 'shifts'} from Camelo…</p>
              </div>
            )}
          </Suspense>
        </ErrorBoundary>
          </>
        )}
      </main>

      {paletteOpen && (
        <Suspense fallback={null}>
          <OfficeCommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            editor={editor}
            isOwner={isOwner}
            onSelectView={chooseView}
            onNewBooking={shellActions.openNewBooking}
            onNewAgreement={shellActions.openNewAgreement}
            onRegisterStaff={shellActions.openRegisterStaff}
            onLogAbsence={() => openLogAbsence()}
          />
        </Suspense>
      )}

      {absenceModal.open && token && (
        <Suspense fallback={null}>
          <LogAbsenceModal
            key={`${absenceModal.editRecord?.id ?? 'new'}:${absenceModal.prefill?.employeeId ?? ''}:${absenceModal.prefill?.date ?? ''}`}
            open={absenceModal.open}
            token={token}
            today={today}
            prefill={absenceModal.prefill}
            editRecord={absenceModal.editRecord}
            onClose={closeAbsenceModal}
            onExpired={expire}
          />
        </Suspense>
      )}

      {(newBookingOpen || newAgreementOpen || registerStaffOpen) && (
        <Suspense fallback={null}>
          <OfficeQuickModals
            editor={editor}
            newBookingOpen={newBookingOpen}
            newAgreementOpen={newAgreementOpen}
            registerStaffOpen={registerStaffOpen}
            onCloseNewBooking={() => setNewBookingOpen(false)}
            onCloseNewAgreement={() => setNewAgreementOpen(false)}
            onCloseRegisterStaff={() => setRegisterStaffOpen(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
