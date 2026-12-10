import {
  CAPACITY_BOUNDS,
  CAPACITY_DURATION_OPTIONS,
  CAPACITY_WEEKDAYS,
  DEFAULT_CAPACITY_SETTINGS,
  buildCapacityWeek,
  formatDurationLabel,
  formatMinutesClock,
  formatOpenSlotsClipboard,
  formatStartWindow,
  type CapacityDay,
  type CapacityOpenSlot,
  type CapacityPatch,
  type CapacitySettings,
  type CapacityStateFilter,
  type CapacityTeamLane,
  type CapacityVisit,
} from '@freshnest/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import HelpLink from '../HelpLink'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Minus,
  PhoneCall,
  Plus,
  RotateCcw,
  Settings2,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isSignInError, saveCapacitySettings } from '../../api'
import { settingsQuery, weekQuery } from '../../lib/queries'
import { TARGETS } from '../../lib/targets'
import { addDays, mondayOf } from '../../lib/week'
import Spinner from '../Spinner'
import type { Editor } from '../useEditor'

interface Props {
  editor: Editor
  today: string
  settings?: CapacitySettings
  onExpired: (message: string) => void
}

const TIME_OPTIONS = Array.from({ length: (21 - 5) * 2 + 1 }, (_, i) => 5 * 60 + i * 30)

function formatDateHeading(date: string, locale: 'en' | 'fr'): string {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toLocaleDateString(locale === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

function formatWeekRange(weekStart: string, locale: 'en' | 'fr'): string {
  const [y1, m1, d1] = weekStart.split('-').map(Number)
  const sat = addDays(weekStart, 5)
  const [y2, m2, d2] = sat.split('-').map(Number)
  const startDt = new Date(Date.UTC(y1, m1 - 1, d1))
  const endDt = new Date(Date.UTC(y2, m2 - 1, d2))
  const tag = locale === 'fr' ? 'fr-CA' : 'en-CA'
  const s = startDt.toLocaleDateString(tag, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
  const e = endDt.toLocaleDateString(tag, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${s} – ${e}`
}

function formatShortDay(date: string, locale: 'en' | 'fr'): { weekday: string; dateNum: string } {
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const tag = locale === 'fr' ? 'fr-CA' : 'en-CA'
  return {
    weekday: dt.toLocaleDateString(tag, { timeZone: 'UTC', weekday: 'short' }),
    dateNum: dt.toLocaleDateString(tag, { timeZone: 'UTC', month: 'short', day: 'numeric' }),
  }
}

function formatHoursDecimal(minutes: number, locale: 'en' | 'fr'): string {
  const hrs = Math.round((minutes / 60) * 10) / 10
  const s = Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1)
  return locale === 'fr' ? `${s.replace('.', ',')} h` : `${s}h`
}

function statusPillClasses(status: CapacityDay['status']): string {
  if (status === 'open') return 'border border-emerald-700/30 bg-emerald-50 text-emerald-900'
  if (status === 'tight') return 'border border-amber-700/35 bg-amber-50 text-amber-950'
  return 'border border-sand-dark bg-cream text-charcoal'
}

function visitBlockClasses(v: CapacityVisit): string {
  if (v.isUnassigned) {
    return 'border-2 border-dashed border-orange-700 bg-orange-50 text-orange-950'
  }
  if (v.publishStatus === 'unpublished') {
    return 'border-2 border-dashed border-amber-700 bg-amber-50 text-amber-950'
  }
  if (v.publishStatus === 'mixed') {
    return 'border-2 border-dashed border-slate-brand bg-slate-pale text-charcoal'
  }
  return 'border border-slate-dark bg-slate-brand text-white'
}

function laneTitle(
  lane: CapacityTeamLane,
  laneIndex: number,
  t: (k: string, opts?: Record<string, unknown>) => string,
): string {
  if (lane.kind === 'open_team') return t('ops.capacity.lane.openTeam', { number: laneIndex + 1 })
  if (lane.kind === 'unassigned') return t('ops.capacity.lane.unassigned')
  const names = lane.cleaners.map((p) => p.name || t('ops.capacity.lane.unnamed')).join(' & ')
  return names || t('ops.capacity.lane.teamNumber', { number: laneIndex + 1 })
}

function OpenSlotPill({
  slot,
  locale,
  t,
}: {
  slot: CapacityOpenSlot
  locale: 'en' | 'fr'
  t: (k: string, opts?: Record<string, unknown>) => string
}) {
  const hasWarn = slot.overDailyLimit || slot.overWeeklyLimit
  const range = formatStartWindow(slot.earliestStartMin, slot.latestStartMin, locale)
  return (
    <span
      className={`inline-flex flex-wrap items-center gap-1.5 rounded border px-2.5 py-1 font-body text-sm font-semibold tabular-nums ${
        hasWarn
          ? 'border-amber-700/50 bg-amber-50 text-amber-950'
          : 'border-emerald-700/40 bg-emerald-50 text-emerald-950'
      }`}
    >
      <span>
        {slot.isAllDay ? t('ops.capacity.slot.allDay', { range }) : t('ops.capacity.slot.startRange', { range })}
      </span>
      {slot.overDailyLimit && (
        <span className="inline-flex items-center gap-1 rounded bg-amber-200/80 px-1.5 py-0.5 text-xs font-bold text-amber-950">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('ops.capacity.warnings.overDaily', { hours: TARGETS.longDayHours })}
        </span>
      )}
      {slot.overWeeklyLimit && (
        <span className="inline-flex items-center gap-1 rounded bg-amber-200/80 px-1.5 py-0.5 text-xs font-bold text-amber-950">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('ops.capacity.warnings.overWeekly', { hours: TARGETS.overtimeHours })}
        </span>
      )}
    </span>
  )
}

function VisitBadges({
  visit,
  t,
}: {
  visit: CapacityVisit
  t: (k: string, opts?: Record<string, unknown>) => string
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {visit.publishStatus === 'unpublished' && (
        <span className="rounded border border-amber-700/40 bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-950">
          {t('ops.capacity.badges.unpublished')}
        </span>
      )}
      {visit.publishStatus === 'mixed' && (
        <span className="rounded border border-slate-brand/40 bg-slate-pale px-1.5 py-0.5 text-xs font-bold text-charcoal">
          {t('ops.capacity.badges.mixed')}
        </span>
      )}
      {visit.isUnassigned && (
        <span className="rounded border border-orange-700/40 bg-orange-100 px-1.5 py-0.5 text-xs font-bold text-orange-950">
          {t('ops.capacity.badges.unassigned')}
        </span>
      )}
      {visit.isSolo && (
        <span className="rounded border border-slate-brand/35 bg-cream px-1.5 py-0.5 text-xs font-bold text-charcoal">
          {t('ops.capacity.badges.solo')}
        </span>
      )}
    </span>
  )
}

function DayCard({
  day,
  settings,
  locale,
  onAdjustTeams,
  t,
}: {
  day: CapacityDay
  settings: CapacitySettings
  locale: 'en' | 'fr'
  onAdjustTeams: (date: string, delta: number) => void
  t: (k: string, opts?: Record<string, unknown>) => string
}) {
  const allMinStarts = day.visits.map((v) => v.startMin)
  const allMaxEnds = day.visits.map((v) => v.endMin)
  const timelineStart = Math.floor(Math.min(settings.windowStartMinutes, 8 * 60, ...allMinStarts) / 60) * 60
  const timelineEnd = Math.ceil(Math.max(settings.windowEndMinutes + 120, 17 * 60, ...allMaxEnds) / 60) * 60
  const totalSpan = Math.max(60, timelineEnd - timelineStart)

  const pctOf = (min: number) => Math.max(0, Math.min(100, ((min - timelineStart) / totalSpan) * 100))
  const windowLeftPct = pctOf(settings.windowStartMinutes)
  const windowWidthPct = Math.max(0, pctOf(settings.windowEndMinutes) - windowLeftPct)
  const cutoffPct = pctOf(settings.windowEndMinutes)

  const hourTicks: number[] = []
  for (let m = timelineStart; m <= timelineEnd; m += 60) hourTicks.push(m)

  return (
    <section
      id={`capacity-day-${day.date}`}
      data-testid={`capacity-day-${day.date}`}
      className="overflow-hidden rounded border border-sand bg-white shadow-sm"
    >
      {/* Day Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-sand bg-warm-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="font-display text-2xl font-bold text-charcoal capitalize">
            {formatDateHeading(day.date, locale)}
          </h3>
          <span className={`rounded px-2.5 py-0.5 font-body text-sm font-semibold ${statusPillClasses(day.status)}`}>
            {t(`ops.capacity.status.${day.status}`)}
          </span>
          <span className="font-body text-sm text-text-muted tabular-nums">
            {t('ops.capacity.day.meta', {
              slots: day.openSlotCount,
              visits: day.visits.length,
              pct: day.utilizationPct,
            })}
          </span>
        </div>

        {/* Inline temporary per-day team adjuster */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-body text-sm font-medium text-charcoal">
            {t('ops.capacity.day.targetTeams', { count: day.effectiveTeams })}
          </span>
          {day.isOverridden && (
            <span className="rounded border border-slate-brand/30 bg-slate-pale px-2 py-0.5 font-body text-xs font-semibold text-charcoal">
              {t('ops.capacity.day.adjusted')}
            </span>
          )}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => onAdjustTeams(day.date, -1)}
              disabled={day.effectiveTeams <= CAPACITY_BOUNDS.teams.min}
              aria-label={t('ops.capacity.day.decreaseTeams', { date: day.date })}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-white text-charcoal transition-colors hover:border-slate-brand hover:bg-cream disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onAdjustTeams(day.date, 1)}
              disabled={day.effectiveTeams >= CAPACITY_BOUNDS.teams.max}
              aria-label={t('ops.capacity.day.increaseTeams', { date: day.date })}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-white text-charcoal transition-colors hover:border-slate-brand hover:bg-cream disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {day.lanes.length === 0 ? (
        <div className="px-4 py-6 font-body text-base text-text-muted">{t('ops.capacity.day.noTeams')}</div>
      ) : (
        <>
          {/* Desktop & Tablet Horizontal Timeline (>= md) */}
          <div className="hidden md:block">
            {/* Time Axis Header */}
            <div className="grid grid-cols-[14rem_1fr] border-b border-sand bg-cream/60 px-4 py-2">
              <div className="font-body text-sm font-semibold text-text-muted">{t('ops.capacity.timeline.teamCol')}</div>
              <div className="relative h-6">
                {hourTicks.map((tick) => {
                  const left = pctOf(tick)
                  const isEdgeRight = left > 94
                  return (
                    <span
                      key={tick}
                      style={{ left: `${left}%` }}
                      className={`absolute top-0 font-body text-xs font-medium text-text-muted tabular-nums ${
                        isEdgeRight ? '-translate-x-full' : left > 4 ? '-translate-x-1/2' : ''
                      }`}
                    >
                      {formatMinutesClock(tick, locale)}
                    </span>
                  )
                })}
              </div>
            </div>

            {/* Lane Rows */}
            <div className="divide-y divide-sand">
              {day.lanes.map((lane, idx) => (
                <div key={lane.key} className="px-4 py-3">
                  <div className="grid grid-cols-[14rem_1fr] items-center gap-3">
                    {/* Lane Label */}
                    <div className="min-w-0 pr-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`truncate font-body text-base font-semibold ${
                            lane.kind === 'open_team'
                              ? 'text-emerald-900'
                              : lane.kind === 'unassigned'
                                ? 'text-orange-950'
                                : 'text-charcoal'
                          }`}
                        >
                          {laneTitle(lane, idx, t)}
                        </span>
                        {lane.hasSoloVisit && (
                          <span className="rounded border border-slate-brand/35 bg-cream px-1.5 py-0.5 text-xs font-bold text-charcoal">
                            {t('ops.capacity.badges.solo')}
                          </span>
                        )}
                      </div>
                      <p className="font-body text-sm text-text-muted tabular-nums">
                        {lane.kind === 'open_team'
                          ? t('ops.capacity.lane.availableAllDay')
                          : t('ops.capacity.lane.bookedSummary', {
                              visits: lane.visits.length,
                              hours: formatHoursDecimal(lane.bookedMinutes, locale),
                            })}
                      </p>
                    </div>

                    {/* Visual Timeline Track */}
                    <div className="relative h-14 overflow-hidden rounded border border-sand bg-warm-white">
                      {/* Shaded start-time window band (default 8am–3pm) */}
                      <div
                        style={{ left: `${windowLeftPct}%`, width: `${windowWidthPct}%` }}
                        className="pointer-events-none absolute inset-y-0 bg-slate-pale/30"
                        aria-hidden="true"
                      />
                      {/* Hourly grid lines */}
                      {hourTicks.map((tick) => (
                        <div
                          key={tick}
                          style={{ left: `${pctOf(tick)}%` }}
                          className="pointer-events-none absolute inset-y-0 border-l border-sand/70"
                          aria-hidden="true"
                        />
                      ))}
                      {/* Start-window cutoff marker (3:00 PM) */}
                      <div
                        style={{ left: `${cutoffPct}%` }}
                        className="pointer-events-none absolute inset-y-0 z-10 border-l-2 border-dashed border-slate-dark/60"
                        aria-hidden="true"
                      />

                      {/* Open capacity bands */}
                      {lane.openSlots.map((slot) => {
                        const left = pctOf(slot.earliestStartMin)
                        const visualEnd = Math.min(
                          timelineEnd,
                          Math.max(slot.latestStartMin + 30, slot.gapEndMin),
                        )
                        const width = Math.max(3, pctOf(visualEnd) - left)
                        const hasWarn = slot.overDailyLimit || slot.overWeeklyLimit
                        return (
                          <div
                            key={slot.key}
                            style={{ left: `${left}%`, width: `${width}%` }}
                            title={formatStartWindow(slot.earliestStartMin, slot.latestStartMin, locale)}
                            className={`absolute top-1.5 bottom-1.5 z-10 flex items-center overflow-hidden rounded border border-dashed px-2 text-xs font-semibold ${
                              hasWarn
                                ? 'border-amber-700/60 bg-amber-100/70 text-amber-950'
                                : 'border-emerald-700/50 bg-emerald-100/70 text-emerald-950'
                            }`}
                          >
                            <span className="truncate tabular-nums">
                              {t('ops.capacity.timeline.openBlock', {
                                range: formatStartWindow(slot.earliestStartMin, slot.latestStartMin, locale),
                              })}
                            </span>
                          </div>
                        )
                      })}

                      {/* Booked visit blocks */}
                      {lane.visits.map((v) => {
                        const left = pctOf(v.startMin)
                        const width = Math.max(2.5, pctOf(v.endMin) - left)
                        const timeRange = `${formatMinutesClock(v.startMin, locale)} – ${formatMinutesClock(v.endMin, locale)}`
                        const label = v.clientName || v.siteName || t('ops.capacity.visit.noClient')
                        return (
                          <div
                            key={v.key}
                            style={{ left: `${left}%`, width: `${width}%` }}
                            title={`${label} (${timeRange})`}
                            className={`absolute top-1 bottom-1 z-20 flex flex-col justify-center overflow-hidden rounded px-2 text-xs leading-tight shadow-xs ${visitBlockClasses(v)}`}
                          >
                            <span className="truncate font-semibold">{label}</span>
                            <span className="truncate tabular-nums">{timeRange}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Exact Scannable Open Start Windows & Visit Badges below lane track */}
                  <div className="mt-2 flex flex-wrap items-center gap-2 md:pl-[14.75rem]">
                    {lane.openSlots.length > 0 ? (
                      lane.openSlots.map((slot) => <OpenSlotPill key={slot.key} slot={slot} locale={locale} t={t} />)
                    ) : (
                      <span className="font-body text-sm text-text-muted">{t('ops.capacity.lane.noOpenings')}</span>
                    )}
                    {lane.visits
                      .filter((v) => v.publishStatus !== 'published' || v.isUnassigned)
                      .map((v) => (
                        <span
                          key={`meta-${v.key}`}
                          className="inline-flex items-center gap-1.5 rounded border border-sand bg-warm-white px-2 py-0.5 font-body text-xs text-charcoal"
                        >
                          <span className="font-medium">
                            {v.clientName || v.siteName || t('ops.capacity.visit.noClient')} (
                            {formatMinutesClock(v.startMin, locale)})
                          </span>
                          <VisitBadges visit={v} t={t} />
                        </span>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Mobile Stacked Card View (< md) */}
          <div className="divide-y divide-sand md:hidden">
            {day.lanes.map((lane, idx) => (
              <div key={lane.key} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="font-body text-base font-bold text-charcoal">{laneTitle(lane, idx, t)}</h4>
                    {lane.hasSoloVisit && (
                      <span className="rounded border border-slate-brand/35 bg-cream px-1.5 py-0.5 text-xs font-bold text-charcoal">
                        {t('ops.capacity.badges.solo')}
                      </span>
                    )}
                  </div>
                  <span className="font-body text-sm text-text-muted tabular-nums">
                    {lane.kind === 'open_team'
                      ? t('ops.capacity.lane.availableAllDay')
                      : formatHoursDecimal(lane.bookedMinutes, locale)}
                  </span>
                </div>

                {lane.visits.length > 0 && (
                  <ul className="space-y-2">
                    {lane.visits.map((v) => (
                      <li
                        key={v.key}
                        className={`rounded px-3 py-2 font-body text-base ${visitBlockClasses(v)}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">
                            {v.clientName || v.siteName || t('ops.capacity.visit.noClient')}
                          </span>
                          <span className="text-sm tabular-nums">
                            {formatMinutesClock(v.startMin, locale)} – {formatMinutesClock(v.endMin, locale)}
                          </span>
                        </div>
                        {(v.publishStatus !== 'published' || v.isUnassigned || v.isSolo) && (
                          <div className="mt-1">
                            <VisitBadges visit={v} t={t} />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap gap-2">
                  {lane.openSlots.length > 0 ? (
                    lane.openSlots.map((slot) => <OpenSlotPill key={slot.key} slot={slot} locale={locale} t={t} />)
                  ) : (
                    <span className="font-body text-sm text-text-muted">{t('ops.capacity.lane.noOpenings')}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* On Call Backup Strip */}
      {day.onCall.length > 0 && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-sand bg-cream/70 px-4 py-2.5 font-body text-base text-charcoal">
          <PhoneCall className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
          <span className="font-semibold">{t('ops.capacity.day.onCallBackup')}</span>
          <span className="text-text-muted">
            {day.onCall
              .map((oc) => {
                const name = oc.person?.name || t('ops.capacity.lane.unnamed')
                const span = `${formatMinutesClock(oc.startMin, locale)}–${formatMinutesClock(oc.endMin, locale)}`
                return `${name} (${span})`
              })
              .join(' · ')}
          </span>
        </footer>
      )}
    </section>
  )
}

export default function CapacityView({ editor, today, settings, onExpired }: Props) {
  const { t, i18n } = useTranslation()
  const locale: 'en' | 'fr' = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const queryClient = useQueryClient()

  const thisWeek = useMemo(() => mondayOf(today), [today])
  const nextWeek = useMemo(() => addDays(thisWeek, 7), [thisWeek])
  const plusTwoWeeks = useMemo(() => addDays(thisWeek, 14), [thisWeek])

  // Defaults to Next week (Mon–Sat) per P3-E49 design decision
  const [weekStart, setWeekStart] = useState<string>(nextWeek)
  const [visitDurationMinutes, setVisitDurationMinutes] = useState<number>(120)
  const [stateFilter, setStateFilter] = useState<CapacityStateFilter>('all')
  const [dayTeamOverrides, setDayTeamOverrides] = useState<Record<string, number>>({})
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)

  const activeSettings = settings ?? DEFAULT_CAPACITY_SETTINGS

  // Local draft overrides for the collapsible Capacity settings panel (null = synced with saved activeSettings)
  const [draftSettings, setDraftSettings] = useState<CapacityPatch | null>(null)
  const draftTeams = draftSettings?.teamsByDay ?? activeSettings.teamsByDay
  const draftStart = draftSettings?.windowStartMinutes ?? activeSettings.windowStartMinutes
  const draftEnd = draftSettings?.windowEndMinutes ?? activeSettings.windowEndMinutes
  const draftBuffer = draftSettings?.bufferMinutes ?? activeSettings.bufferMinutes

  const patchDraft = (update: (cur: CapacityPatch) => CapacityPatch) => {
    setDraftSettings((prev) =>
      update(
        prev ?? {
          teamsByDay: { ...activeSettings.teamsByDay },
          windowStartMinutes: activeSettings.windowStartMinutes,
          windowEndMinutes: activeSettings.windowEndMinutes,
          bufferMinutes: activeSettings.bufferMinutes,
        },
      ),
    )
  }

  const token = editor.token
  const weekQ = useQuery({ ...weekQuery(weekStart, token), enabled: !!token })

  useEffect(() => {
    if (isSignInError(weekQ.error)) {
      onExpired(
        weekQ.error.reason === 'not_signed_in'
          ? t('ops.capacity.errors.sessionExpired')
          : weekQ.error.message,
      )
    }
  }, [weekQ.error, onExpired, t])

  const saveSettingsMutation = useMutation({
    mutationFn: (patch: CapacityPatch) => saveCapacitySettings(patch, token),
    onSuccess: (updated) => {
      queryClient.setQueryData(settingsQuery(token).queryKey, updated)
      setDraftSettings(null)
      setSaveNotice(t('ops.capacity.settings.saved'))
      setTimeout(() => setSaveNotice(null), 4000)
    },
    onError: (err) => {
      if (isSignInError(err)) {
        onExpired(t('ops.capacity.errors.sessionExpired'))
      }
    },
  })

  const report = useMemo(
    () =>
      buildCapacityWeek({
        weekStart,
        shifts: weekQ.data?.shifts ?? [],
        settings: activeSettings,
        stateFilter,
        visitDurationMinutes,
        dayTeamOverrides,
        longDayMinutes: TARGETS.longDayHours * 60,
        overtimeMinutes: TARGETS.overtimeHours * 60,
      }),
    [weekStart, weekQ.data?.shifts, activeSettings, stateFilter, visitDurationMinutes, dayTeamOverrides],
  )

  const overrideCount = useMemo(
    () => report.days.filter((d) => d.isOverridden).length,
    [report.days],
  )

  const handleAdjustTeams = (date: string, delta: number) => {
    const day = report.days.find((d) => d.date === date)
    if (!day) return
    const nextVal = Math.max(
      CAPACITY_BOUNDS.teams.min,
      Math.min(CAPACITY_BOUNDS.teams.max, day.effectiveTeams + delta),
    )
    setDayTeamOverrides((prev) => {
      const copy = { ...prev }
      if (nextVal === day.defaultTeams) {
        delete copy[date]
      } else {
        copy[date] = nextVal
      }
      return copy
    })
  }

  const handleCopyOpenSlots = async () => {
    const text = formatOpenSlotsClipboard(report, locale)
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 3000)
  }

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault()
    if (draftStart >= draftEnd) return
    saveSettingsMutation.mutate({
      teamsByDay: draftTeams,
      windowStartMinutes: draftStart,
      windowEndMinutes: draftEnd,
      bufferMinutes: draftBuffer,
    })
  }

  const scrollToDay = (date: string) => {
    const el = document.getElementById(`capacity-day-${date}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const errorMsg =
    weekQ.error && !isSignInError(weekQ.error)
      ? weekQ.error.message || t('ops.capacity.errors.loadFailed')
      : null

  return (
    <div className="space-y-5">
      {/* Page Header & Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-6 w-6 text-slate-brand" aria-hidden="true" />
            <h2 className="font-display text-3xl font-bold text-charcoal">{t('ops.capacity.title')}</h2>
          </div>
          <p className="mt-1 font-body text-base text-text-muted">
            {t('ops.capacity.subtitle', {
              start: formatMinutesClock(activeSettings.windowStartMinutes, locale),
              end: formatMinutesClock(activeSettings.windowEndMinutes, locale),
              buffer: activeSettings.bufferMinutes,
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <HelpLink href="/docs/admin/schedule-and-capacity.html#upcoming-week-capacity-report-schedule-view-capacity" labelKey="ops.help.capacity" />
          <button
            type="button"
            onClick={() => void handleCopyOpenSlots()}
            disabled={weekQ.isLoading}
            className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            {copied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
            <span>{copied ? t('ops.capacity.actions.copied') : t('ops.capacity.actions.copyOpenSlots')}</span>
          </button>

          <button
            type="button"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen((o) => {
                if (o) setDraftSettings(null)
                return !o
              })
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Settings2 className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            <span>{t('ops.capacity.settings.toggle')}</span>
            {settingsOpen ? (
              <ChevronUp className="h-4 w-4 text-text-muted" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Week Navigation Bar + Quick Week Shortcuts */}
      <nav
        aria-label={t('ops.capacity.weekNav.aria')}
        className="flex flex-col gap-3 rounded border border-sand bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'this', week: thisWeek, label: t('ops.capacity.weekNav.thisWeek') },
            { id: 'next', week: nextWeek, label: t('ops.capacity.weekNav.nextWeek') },
            { id: 'plus2', week: plusTwoWeeks, label: t('ops.capacity.weekNav.plusTwoWeeks') },
          ].map((preset) => {
            const active = weekStart === preset.week
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => setWeekStart(preset.week)}
                className={`min-h-[48px] rounded px-3.5 py-2 font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                  active
                    ? 'bg-slate-brand text-white'
                    : 'border border-sand bg-warm-white text-charcoal hover:border-slate-brand hover:bg-cream'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <button
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            aria-label={t('ops.capacity.weekNav.prevWeek')}
            className="inline-flex min-h-[48px] items-center gap-1 rounded border border-sand bg-white px-3 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            <span className="hidden lg:inline">{t('ops.capacity.weekNav.prev')}</span>
          </button>
          <span className="px-2 text-center font-display text-lg font-bold text-charcoal tabular-nums">
            {formatWeekRange(weekStart, locale)}
          </span>
          <button
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            aria-label={t('ops.capacity.weekNav.nextWeekBtn')}
            className="inline-flex min-h-[48px] items-center gap-1 rounded border border-sand bg-white px-3 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <span className="hidden lg:inline">{t('ops.capacity.weekNav.next')}</span>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Collapsible Capacity Settings Panel (Owner & Manager editable) */}
      {settingsOpen && (
        <form
          onSubmit={handleSaveSettings}
          data-testid="capacity-settings-panel"
          className="space-y-4 rounded border border-sand bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-2xl font-bold text-charcoal">{t('ops.capacity.settings.heading')}</h3>
              <p className="font-body text-base text-text-muted">{t('ops.capacity.settings.description')}</p>
            </div>
            {activeSettings.updatedBy && (
              <span className="font-body text-sm text-text-muted">
                {t('ops.capacity.settings.lastSavedBy', { email: activeSettings.updatedBy })}
              </span>
            )}
          </div>

          {/* Mon–Sat team counts */}
          <div>
            <p className="mb-2 font-body text-base font-semibold text-charcoal">
              {t('ops.capacity.settings.teamsHeading')}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {CAPACITY_WEEKDAYS.map((wd) => (
                <label key={wd} className="flex flex-col gap-1 font-body text-base font-medium text-charcoal">
                  <span>{t(`ops.capacity.weekdays.${wd}`)}</span>
                  <input
                    type="number"
                    min={CAPACITY_BOUNDS.teams.min}
                    max={CAPACITY_BOUNDS.teams.max}
                    value={draftTeams[wd]}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10)
                      const clamped = Number.isNaN(n)
                        ? 0
                        : Math.max(CAPACITY_BOUNDS.teams.min, Math.min(CAPACITY_BOUNDS.teams.max, n))
                      patchDraft((cur) => ({
                        ...cur,
                        teamsByDay: { ...cur.teamsByDay, [wd]: clamped },
                      }))
                    }}
                    className="min-h-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base text-charcoal tabular-nums focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Start Window & Travel Buffer */}
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 font-body text-base font-medium text-charcoal">
              <span>{t('ops.capacity.settings.windowStart')}</span>
              <select
                value={draftStart}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  patchDraft((cur) => ({ ...cur, windowStartMinutes: v }))
                }}
                className="min-h-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                {TIME_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {formatMinutesClock(m, locale)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 font-body text-base font-medium text-charcoal">
              <span>{t('ops.capacity.settings.windowEnd')}</span>
              <select
                value={draftEnd}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  patchDraft((cur) => ({ ...cur, windowEndMinutes: v }))
                }}
                className="min-h-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                {TIME_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {formatMinutesClock(m, locale)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 font-body text-base font-medium text-charcoal">
              <span>{t('ops.capacity.settings.bufferMinutes')}</span>
              <input
                type="number"
                min={CAPACITY_BOUNDS.bufferMinutes.min}
                max={CAPACITY_BOUNDS.bufferMinutes.max}
                step={5}
                value={draftBuffer}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value, 10)
                  const clamped = Number.isNaN(n)
                    ? 0
                    : Math.max(CAPACITY_BOUNDS.bufferMinutes.min, Math.min(CAPACITY_BOUNDS.bufferMinutes.max, n))
                  patchDraft((cur) => ({ ...cur, bufferMinutes: clamped }))
                }}
                className="min-h-[48px] rounded border border-sand bg-warm-white px-3 font-body text-base text-charcoal tabular-nums focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </label>
          </div>

          {draftStart >= draftEnd && (
            <p role="alert" className="font-body text-base font-medium text-red-700">
              {t('ops.capacity.settings.invalidWindow')}
            </p>
          )}
          {saveSettingsMutation.isError && !isSignInError(saveSettingsMutation.error) && (
            <p role="alert" className="font-body text-base font-medium text-red-700">
              {saveSettingsMutation.error instanceof Error
                ? saveSettingsMutation.error.message
                : t('ops.capacity.settings.saveError')}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={draftStart >= draftEnd || saveSettingsMutation.isPending}
              className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {saveSettingsMutation.isPending
                ? t('ops.capacity.settings.saving')
                : t('ops.capacity.settings.saveBtn')}
            </button>
            {saveNotice && (
              <span role="status" className="font-body text-base font-medium text-emerald-800">
                {saveNotice}
              </span>
            )}
          </div>
        </form>
      )}

      {/* Filter & Duration Controls + Legend */}
      <div className="flex flex-col gap-3 rounded border border-sand bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Visit duration filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-body text-base font-semibold text-charcoal">
              {t('ops.capacity.filters.fitVisit')}
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('ops.capacity.filters.fitVisit')}>
              {CAPACITY_DURATION_OPTIONS.map((mins) => {
                const active = visitDurationMinutes === mins
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVisitDurationMinutes(mins)}
                    className={`min-h-[48px] min-w-[56px] rounded px-3.5 py-2 font-body text-base font-semibold tabular-nums transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      active
                        ? 'bg-slate-brand text-white'
                        : 'border border-sand bg-warm-white text-charcoal hover:border-slate-brand hover:bg-cream'
                    }`}
                  >
                    {formatDurationLabel(mins, locale)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Published vs Unpublished toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-body text-base font-semibold text-charcoal">
              {t('ops.capacity.filters.shiftsLabel')}
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('ops.capacity.filters.shiftsLabel')}>
              {(
                [
                  { id: 'all', label: t('ops.capacity.filters.allShifts') },
                  { id: 'published', label: t('ops.capacity.filters.publishedOnly') },
                  { id: 'unpublished', label: t('ops.capacity.filters.unpublishedOnly') },
                ] as const
              ).map((opt) => {
                const active = stateFilter === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStateFilter(opt.id)}
                    className={`min-h-[48px] rounded px-3.5 py-2 font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
                      active
                        ? 'bg-slate-brand text-white'
                        : 'border border-sand bg-warm-white text-charcoal hover:border-slate-brand hover:bg-cream'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Visual Legend + Reset Temporary Overrides */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand pt-3 font-body text-sm text-text-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-5 rounded bg-slate-brand" aria-hidden="true" />
              {t('ops.capacity.legend.published')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3.5 w-5 rounded border-2 border-dashed border-amber-700 bg-amber-50"
                aria-hidden="true"
              />
              {t('ops.capacity.legend.unpublished')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3.5 w-5 rounded border-2 border-dashed border-orange-700 bg-orange-50"
                aria-hidden="true"
              />
              {t('ops.capacity.legend.unassigned')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3.5 w-5 rounded border border-dashed border-emerald-700 bg-emerald-100"
                aria-hidden="true"
              />
              {t('ops.capacity.legend.openSlot')}
            </span>
          </div>

          {overrideCount > 0 && (
            <button
              type="button"
              onClick={() => setDayTeamOverrides({})}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-sand bg-warm-white px-3.5 py-2 font-body text-base font-semibold text-charcoal hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <RotateCcw className="h-4 w-4 text-slate-brand" aria-hidden="true" />
              {t('ops.capacity.actions.resetOverrides', { count: overrideCount })}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 px-4 py-3 font-body text-base text-red-800">
          {errorMsg}
        </div>
      )}

      {weekQ.isLoading ? (
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-text-muted">
          <Spinner className="size-10 text-slate-brand" />
          <p className="font-body text-base">{t('ops.capacity.loading')}</p>
        </div>
      ) : (
        <>
          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded border border-sand bg-white p-4 shadow-sm">
              <p className="font-body text-sm font-medium text-text-muted">{t('ops.capacity.kpi.openSlots')}</p>
              <p className="mt-1 font-display text-3xl font-bold text-emerald-900 tabular-nums">
                {report.totals.openSlots}
              </p>
              <p className="mt-0.5 font-body text-sm text-text-muted">
                {t('ops.capacity.kpi.openSlotsSub', {
                  days: report.totals.daysWithOpenings,
                  teams: report.totals.openTeams,
                })}
              </p>
            </div>

            <div className="rounded border border-sand bg-white p-4 shadow-sm">
              <p className="font-body text-sm font-medium text-text-muted">{t('ops.capacity.kpi.visits')}</p>
              <p className="mt-1 font-display text-3xl font-bold text-charcoal tabular-nums">
                {report.totals.visits}
              </p>
              <p className="mt-0.5 font-body text-sm text-text-muted tabular-nums">
                {t('ops.capacity.kpi.visitsSub', {
                  published: report.totals.publishedVisits,
                  unpublished: report.totals.unpublishedVisits,
                })}
              </p>
            </div>

            <div className="rounded border border-sand bg-white p-4 shadow-sm">
              <p className="font-body text-sm font-medium text-text-muted">{t('ops.capacity.kpi.unassigned')}</p>
              <p
                className={`mt-1 font-display text-3xl font-bold tabular-nums ${
                  report.totals.unassignedVisits > 0 ? 'text-orange-800' : 'text-charcoal'
                }`}
              >
                {report.totals.unassignedVisits}
              </p>
              <p className="mt-0.5 font-body text-sm text-text-muted">
                {report.totals.unassignedVisits > 0
                  ? t('ops.capacity.kpi.unassignedWarn')
                  : t('ops.capacity.kpi.unassignedClear')}
              </p>
            </div>

            <div className="rounded border border-sand bg-white p-4 shadow-sm">
              <p className="font-body text-sm font-medium text-text-muted">{t('ops.capacity.kpi.utilization')}</p>
              <p className="mt-1 font-display text-3xl font-bold text-slate-dark tabular-nums">
                {t('ops.capacity.kpi.utilizationPct', { pct: report.totals.utilizationPct })}
              </p>
              <p className="mt-0.5 font-body text-sm text-text-muted tabular-nums">
                {t('ops.capacity.kpi.utilizationSub', {
                  booked: formatHoursDecimal(report.totals.bookedMinutes, locale),
                  available: formatHoursDecimal(report.totals.availableMinutes, locale),
                })}
              </p>
            </div>
          </div>

          {/* Mon–Sat At-a-Glance Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {report.days.map((day) => {
              const { weekday, dateNum } = formatShortDay(day.date, locale)
              const firstSlot = day.lanes.flatMap((l) => l.openSlots).sort((a, b) => a.earliestStartMin - b.earliestStartMin)[0]
              return (
                <div
                  key={day.date}
                  className="flex flex-col justify-between rounded border border-sand bg-white p-3 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => scrollToDay(day.date)}
                    className="min-h-[48px] w-full rounded text-left focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-lg font-bold text-charcoal capitalize">{weekday}</span>
                      <span className={`rounded px-1.5 py-0.5 font-body text-xs font-semibold ${statusPillClasses(day.status)}`}>
                        {t(`ops.capacity.status.${day.status}`)}
                      </span>
                    </div>
                    <p className="font-body text-sm text-text-muted">{dateNum}</p>
                    <p className="mt-2 font-body text-base font-semibold text-charcoal tabular-nums">
                      {t('ops.capacity.summary.slotsCount', { count: day.openSlotCount })}
                    </p>
                    <p className="truncate font-body text-sm text-text-muted tabular-nums">
                      {firstSlot
                        ? t('ops.capacity.summary.fromTime', {
                            time: formatMinutesClock(firstSlot.earliestStartMin, locale),
                          })
                        : t('ops.capacity.summary.noOpenings')}
                    </p>
                  </button>

                  <div className="mt-2 flex items-center justify-between border-t border-sand pt-2">
                    <span className="inline-flex items-center gap-1 font-body text-sm font-medium text-text-muted tabular-nums">
                      <Users className="h-3.5 w-3.5 text-slate-brand" aria-hidden="true" />
                      {t('ops.capacity.summary.teamsShort', { count: day.effectiveTeams })}
                    </span>
                    {day.unpublishedVisits > 0 && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-body text-xs font-semibold text-amber-950 tabular-nums">
                        {t('ops.capacity.summary.draftCount', { count: day.unpublishedVisits })}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Day-by-Day Capacity Cards (Mon–Sat) */}
          <div className="space-y-4">
            {report.days.map((day) => (
              <DayCard
                key={day.date}
                day={day}
                settings={activeSettings}
                locale={locale}
                onAdjustTeams={handleAdjustTeams}
                t={t}
              />
            ))}
          </div>

          {/* Conditional Sunday Card (shown ONLY if Sunday shifts exist) */}
          {report.sunday && (
            <section
              data-testid="capacity-sunday-notice"
              className="rounded border border-sand bg-white p-4 shadow-sm"
            >
              <h3 className="font-display text-xl font-bold text-charcoal">
                {t('ops.capacity.sunday.heading', { date: formatDateHeading(report.sunday.date, locale) })}
              </h3>
              <p className="mt-1 font-body text-base text-text-muted">{t('ops.capacity.sunday.note')}</p>
              <ul className="mt-3 space-y-2">
                {report.sunday.visits.map((v) => (
                  <li
                    key={v.key}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded px-3 py-2 font-body text-base ${visitBlockClasses(v)}`}
                  >
                    <span className="font-semibold">
                      {v.clientName || v.siteName || t('ops.capacity.visit.noClient')}
                      {v.cleaners.length > 0 && ` — ${v.cleaners.map((c) => c.name).filter(Boolean).join(' & ')}`}
                    </span>
                    <span className="flex items-center gap-2 text-sm tabular-nums">
                      <span>
                        {formatMinutesClock(v.startMin, locale)} – {formatMinutesClock(v.endMin, locale)}
                      </span>
                      <VisitBadges visit={v} t={t} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
