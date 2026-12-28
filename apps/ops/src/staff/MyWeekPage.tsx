import {
  deriveVisitClockState,
  type CleanerShiftCard,
  type CleanerWeekResponse,
  type NativeOpenShiftCard,
} from '@freshnest/shared'
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MapPin,
  RefreshCw,
  Users,
  WifiOff,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import Spinner from '../components/Spinner'

export interface MyWeekPageProps {
  weekData: CleanerWeekResponse | null
  shifts: CleanerShiftCard[]
  loading: boolean
  fromCache: boolean
  error: string | null
  onPrevWeek: () => void
  onThisWeek: () => void
  onNextWeek: () => void
  onReload: () => void
  openShifts?: NativeOpenShiftCard[]
  openShiftsLoading?: boolean
  onClaimOpenShift?: (visitId: string) => Promise<void>
}

function formatDayHeading(ymd: string, lang: 'en' | 'fr'): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(dt)
}

function formatTimeRange(startMs: number, endMs: number, lang: 'en' | 'fr'): string {
  const fmt = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${fmt.format(new Date(startMs))} – ${fmt.format(new Date(endMs))}`
}

function formatWeekRangeLabel(startYmd: string, endYmd: string, lang: 'en' | 'fr'): string {
  const fmt = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
      timeZone: 'America/Toronto',
      month: 'short',
      day: 'numeric',
    }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)))
  }
  return `${fmt(startYmd)} – ${fmt(endYmd)}`
}

export default function MyWeekPage({
  weekData,
  shifts,
  loading,
  fromCache,
  error,
  onPrevWeek,
  onThisWeek,
  onNextWeek,
  onReload,
  openShifts = [],
  openShiftsLoading = false,
  onClaimOpenShift,
}: MyWeekPageProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const todayYmd = weekData?.todayYmd ?? ''
  const [activeTab, setActiveTab] = useState<'schedule' | 'open'>('schedule')
  const [claimingId, setClaimingId] = useState<string | null>(null)
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)

  const handleClaim = async (visitId: string) => {
    if (!onClaimOpenShift || claimingId) return
    setClaimingId(visitId)
    setClaimFeedback(null)
    setClaimError(null)
    try {
      await onClaimOpenShift(visitId)
      setClaimFeedback(t('cleanerWeek.openShifts.claimedSuccess'))
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : t('cleanerWeek.openShifts.claimError'))
    } finally {
      setClaimingId(null)
    }
  }

  // Group shifts by dateYmd; put Today at the very top when present in the viewed week
  const dayGroups = useMemo(() => {
    const map = new Map<string, CleanerShiftCard[]>()
    for (const s of shifts) {
      const list = map.get(s.dateYmd) ?? []
      list.push(s)
      map.set(s.dateYmd, list)
    }
    const entries = [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
    const todayIdx = entries.findIndex(([ymd]) => ymd === todayYmd)
    if (todayIdx > 0) {
      const [todayEntry] = entries.splice(todayIdx, 1)
      entries.unshift(todayEntry)
    }
    return entries
  }, [shifts, todayYmd])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
            <CalendarDays className="h-6 w-6 text-slate-brand" aria-hidden="true" />
            {t('cleanerWeek.title')}
          </h2>
          {weekData && (
            <p className="mt-0.5 font-body text-base text-text-muted">
              {formatWeekRangeLabel(weekData.weekStartYmd, weekData.weekEndYmd, activeLang)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onReload}
          disabled={loading}
          aria-label={t('cleanerWeek.refresh')}
          className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
        >
          <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t('cleanerWeek.refresh')}</span>
        </button>
      </div>

      {/* Sub-tabs: My Schedule | Open Shifts (P3-E61 W2-8) */}
      <div role="tablist" aria-label={t('cleanerWeek.title')} className="grid grid-cols-2 gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'schedule'}
          onClick={() => setActiveTab('schedule')}
          className={`inline-flex min-h-[48px] items-center justify-center rounded px-4 py-2 font-body text-base font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            activeTab === 'schedule'
              ? 'bg-slate-brand text-white'
              : 'border border-sand bg-white text-charcoal hover:bg-cream'
          }`}
        >
          {t('cleanerWeek.tabs.mySchedule')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'open'}
          onClick={() => setActiveTab('open')}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded px-4 py-2 font-body text-base font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            activeTab === 'open'
              ? 'bg-slate-brand text-white'
              : 'border border-sand bg-white text-charcoal hover:bg-cream'
          }`}
        >
          <span>{t('cleanerWeek.tabs.openShifts')}</span>
          {openShifts.length > 0 && (
            <span
              className={`rounded px-2 py-0.5 text-sm font-bold tabular-nums ${
                activeTab === 'open' ? 'bg-white/20 text-white' : 'bg-slate-pale text-slate-dark'
              }`}
            >
              {openShifts.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'open' ? (
        <div className="space-y-4">
          {claimFeedback && (
            <div role="status" className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 p-4 font-body text-base text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{claimFeedback}</span>
            </div>
          )}
          {claimError && (
            <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
              {claimError}
            </div>
          )}

          {openShiftsLoading ? (
            <div role="status" className="flex flex-col items-center gap-3 py-12 text-text-muted">
              <Spinner className="size-8 text-slate-brand" />
              <p className="font-body text-base">{t('ops.common.loading')}</p>
            </div>
          ) : openShifts.length === 0 ? (
            <div className="rounded border border-sand bg-white p-8 text-center shadow-soft">
              <CalendarDays className="mx-auto mb-3 h-10 w-10 text-text-muted" aria-hidden="true" />
              <p className="font-body text-base font-medium text-charcoal">
                {t('cleanerWeek.openShifts.empty')}
              </p>
              <p className="mt-1 font-body text-sm text-text-muted">
                {t('cleanerWeek.openShifts.emptyHint')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {openShifts.map((os) => (
                <article
                  key={os.visitId}
                  className="rounded border border-sand bg-white p-4 shadow-soft"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-display text-lg font-bold capitalize text-charcoal">
                      {formatDayHeading(os.dateYmd, activeLang)}
                    </p>
                    {os.isHandoff && (
                      <span className="rounded bg-amber-100 px-2.5 py-0.5 font-body text-sm font-semibold text-amber-950">
                        {t('cleanerWeek.openShifts.handoffBadge')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-2 font-body text-base font-semibold text-slate-dark">
                    <Clock className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                    <span>
                      {os.startTime} – {os.endTime}
                    </span>
                  </p>
                  <p className="mt-2 font-display text-xl font-bold text-charcoal">{os.siteName}</p>
                  {os.area && (
                    <p className="mt-1 flex items-center gap-1.5 font-body text-base text-text-muted">
                      <MapPin className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
                      <span>{os.area}</span>
                    </p>
                  )}
                  {os.generalNotes && (
                    <p className="mt-2 rounded bg-cream p-3 font-body text-base text-charcoal">
                      {os.generalNotes}
                    </p>
                  )}
                  <div className="mt-4">
                    <button
                      type="button"
                      disabled={claimingId === os.visitId || !onClaimOpenShift}
                      onClick={() => void handleClaim(os.visitId)}
                      className="inline-flex min-h-[48px] w-full items-center justify-center rounded bg-slate-brand px-5 py-2.5 font-body text-base font-semibold text-white shadow-soft hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
                    >
                      {claimingId === os.visitId
                        ? t('cleanerWeek.openShifts.claimingButton')
                        : t('cleanerWeek.openShifts.claimButton')}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Week navigation */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onPrevWeek}
          className="inline-flex min-h-[48px] items-center justify-center gap-1 rounded border border-sand bg-white px-3 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          <span>{t('cleanerWeek.prevWeek')}</span>
        </button>
        <button
          type="button"
          onClick={onThisWeek}
          className="inline-flex min-h-[48px] items-center justify-center rounded border border-sand bg-slate-pale px-3 py-2 font-body text-base font-semibold text-slate-dark hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          {t('cleanerWeek.thisWeek')}
        </button>
        <button
          type="button"
          onClick={onNextWeek}
          className="inline-flex min-h-[48px] items-center justify-center gap-1 rounded border border-sand bg-white px-3 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span>{t('cleanerWeek.nextWeek')}</span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {fromCache && (
        <div role="status" className="flex items-center gap-2.5 rounded border border-amber-300 bg-amber-50 p-4 font-body text-base text-amber-950">
          <WifiOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t('cleanerWeek.offlineBanner')}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {loading && !weekData ? (
        <div role="status" className="flex flex-col items-center gap-3 py-12 text-text-muted">
          <Spinner className="size-8 text-slate-brand" />
          <p className="font-body text-base">{t('ops.common.loading')}</p>
        </div>
      ) : weekData && !weekData.linkedToCamelo ? (
        <div className="rounded border border-sand bg-white p-6 shadow-soft">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-6 w-6 shrink-0 text-slate-brand" aria-hidden="true" />
            <div className="space-y-2">
              <h3 className="font-display text-xl font-bold text-charcoal">
                {t('cleanerWeek.unlinkedTitle')}
              </h3>
              <p className="font-body text-base text-text-muted">{t('cleanerWeek.unlinkedBody')}</p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onReload}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                  {t('cleanerWeek.refresh')}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : dayGroups.length === 0 ? (
        <div className="rounded border border-sand bg-white p-8 text-center shadow-soft">
          <CalendarDays className="mx-auto mb-3 h-10 w-10 text-text-muted" aria-hidden="true" />
          <p className="font-body text-base font-medium text-charcoal">{t('cleanerWeek.emptyWeek')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {dayGroups.map(([ymd, dayShifts]) => {
            const isToday = ymd === todayYmd
            return (
              <section key={ymd} aria-label={formatDayHeading(ymd, activeLang)} className="space-y-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-xl font-bold capitalize text-charcoal">
                    {formatDayHeading(ymd, activeLang)}
                  </h3>
                  {isToday && (
                    <span className="rounded bg-slate-brand px-2.5 py-0.5 font-body text-sm font-semibold text-white">
                      {t('cleanerWeek.todayBadge')}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {dayShifts.map((shift) => {
                    const clockState = deriveVisitClockState(shift.events)
                    return (
                      <Link
                        key={shift.visitKey}
                        to={`/me/jobs/${encodeURIComponent(shift.visitKey)}`}
                        className="block rounded border border-sand bg-white p-4 shadow-soft transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2 font-body text-base font-semibold text-slate-dark">
                            <Clock className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                            <span>{formatTimeRange(shift.startAtMs, shift.endAtMs, activeLang)}</span>
                          </div>

                          <span
                            className={`rounded px-2.5 py-0.5 font-body text-sm font-semibold ${
                              clockState.status === 'clocked_in'
                                ? 'bg-emerald-100 text-emerald-900'
                                : clockState.status === 'on_break'
                                  ? 'bg-amber-100 text-amber-900'
                                  : clockState.status === 'clocked_out'
                                    ? 'bg-slate-pale text-slate-dark'
                                    : clockState.status === 'on_the_way'
                                      ? 'bg-blue-100 text-blue-900'
                                      : 'bg-cream text-charcoal'
                            }`}
                          >
                            {t(`cleanerWeek.status.${clockState.status}`)}
                          </span>
                        </div>

                        <p className="mt-2 font-display text-xl font-bold text-charcoal">
                          {shift.siteName}
                        </p>

                        {shift.address && (
                          <p className="mt-1 flex items-start gap-1.5 font-body text-base text-text-muted">
                            <MapPin className="mt-1 h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
                            <span>{shift.address}</span>
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-3 font-body text-sm text-text-muted">
                          {shift.teammates.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-4 w-4 text-slate-brand" aria-hidden="true" />
                              {shift.teammates.join(', ')}
                            </span>
                          )}
                          {shift.photoCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Camera className="h-4 w-4 text-slate-brand" aria-hidden="true" />
                              {t('cleanerWeek.photoCount', { count: shift.photoCount })}
                            </span>
                          )}
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
        </>
      )}
    </div>
  )
}
