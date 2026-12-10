// Team → Attendance (/attendance) — Office-only unplanned absenteeism & coverage tracker (P3-E47).
// Fully bilingual EN/FR, Fresh Nest Tailwind v4 tokens, 16px body floor, 48px touch targets.
import { useQuery } from '@tanstack/react-query'
import { CalendarOff, Download, Edit2, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useId, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../admin/components/ui/ConfirmDialog'
import { attendanceAction, isSignInError } from '../../api'
import {
  ATTENDANCE_COVERAGES,
  ATTENDANCE_NOTICES,
  ATTENDANCE_RANGES,
  ATTENDANCE_TYPES,
  NO_ATTENDANCE_FILTERS,
  type AttendanceFilters,
  type AttendanceRangeKey,
  type CleanerAttendanceRow,
  attendanceCsv,
  attendanceDateRange,
  attendanceOverview,
  cleanerAttendanceTotals,
  countWorkedDays,
  filterAttendance,
  formatPercent,
  isShortNotice,
} from '../../lib/attendance'
import { download } from '../../lib/download'
import { attendanceChanged, attendanceQuery, periodQuery, queryClient } from '../../lib/queries'
import { type Sort, nextSort, sortRows } from '../../lib/sort'
import { addDays } from '../../lib/week'
import type { AbsencePrefill, AttendanceRecord, Timesheet } from '../../types'
import Spinner from '../Spinner'
import HelpLink from '../HelpLink'
import type { Editor } from '../useEditor'

/** Locale-aware calendar date label (en-CA / fr-CA) for YYYY-MM-DD dates (ADR-020). */
function formatLocalDay(date: string, lang: string): string {
  const locale = lang === 'fr' ? 'fr-CA' : 'en-CA'
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

function AttendanceSortHeader({
  label,
  active,
  dir,
  right = false,
  onSort,
}: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  right?: boolean
  onSort: () => void
}) {
  return (
    <th
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 py-1 font-semibold uppercase ${right ? 'text-right' : 'text-left'}`}
    >
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex min-h-[48px] items-center gap-1 rounded px-1 font-body text-sm font-semibold uppercase hover:text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand ${
          right ? 'flex-row-reverse' : ''
        } ${active ? 'text-charcoal' : 'text-text-muted'}`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className={`text-xs ${active ? '' : 'opacity-40'}`}>
          {active ? (dir === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  )
}

interface Props {
  editor: Editor | null
  today: string
  onExpired: (message: string) => void
  onLogAbsence: (prefill?: AbsencePrefill) => void
  onEditAbsence: (record: AttendanceRecord) => void
}

const CONTROL_CLS =
  'min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand'

/**
 * Fetches Camelo timesheets a week at a time (4 concurrent requests) to compute distinct worked days
 * per employee for fair absence-rate percentages. Capped at <=90 days like Client feedback.
 */
function useWorkedDays(
  token: string | undefined,
  from: string,
  to: string,
  enabled: boolean,
  onExpired: (message: string) => void,
): Map<string, number> | null {
  const [state, setState] = useState<{ key: string; map: Map<string, number> } | null>(null)
  const key = `${from}|${to}`

  useEffect(() => {
    if (!token || !enabled) return
    const ctrl = new AbortController()
    const starts: string[] = []
    for (let d = from; d <= to; d = addDays(d, 7)) starts.push(d)
    ;(async () => {
      const sheets: Timesheet[] = []
      for (let i = 0; i < starts.length; i += 4) {
        if (ctrl.signal.aborted) return
        const batch = await Promise.all(starts.slice(i, i + 4).map((d) => queryClient.fetchQuery(periodQuery(d, token))))
        for (const b of batch) sheets.push(...b.timesheets.filter((t) => t.from.slice(0, 10) >= from && t.from.slice(0, 10) <= to))
      }
      if (!ctrl.signal.aborted) setState({ key, map: countWorkedDays(sheets) })
    })().catch((e: unknown) => {
      if (ctrl.signal.aborted) return
      if (isSignInError(e)) onExpired('Your Google sign-in has expired. Sign in again to continue.')
    })
    return () => ctrl.abort()
  }, [token, from, to, enabled, key, onExpired])

  return state?.key === key ? state.map : null
}

type SortKey = 'name' | 'total' | 'absenceRate' | 'shortNotice' | 'noShows' | 'coveredForOthers'

export default function AttendanceView({ editor, today, onExpired, onLogAbsence, onEditAbsence }: Props) {
  const { t, i18n } = useTranslation()
  const filterId = useId()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const [range, setRange] = useState<AttendanceRangeKey>('90')
  const [filters, setFilters] = useState<AttendanceFilters>(NO_ATTENDANCE_FILTERS)
  const [showMobileFilters, setShowMobileFilters] = useState(false)
  const [sort, setSort] = useState<Sort<SortKey>>({ key: 'total', dir: 'desc' })
  const [removing, setRemoving] = useState<AttendanceRecord | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const window = useMemo(() => attendanceDateRange(today, range), [today, range])
  const token = editor?.token ?? ''

  const listQ = useQuery({
    ...attendanceQuery(window.from, window.to, token),
    enabled: !!token,
  })

  const expired = isSignInError(listQ.error)
  useEffect(() => {
    if (expired) onExpired('Your Google sign-in has expired. Sign in again to continue.')
  }, [expired, onExpired])

  const workedDays = useWorkedDays(token || undefined, window.from, window.to, window.canComputeRate, onExpired)

  const entries = useMemo(() => listQ.data ?? [], [listQ.data])
  const filtered = useMemo(() => filterAttendance(entries, filters), [entries, filters])
  const overview = useMemo(() => attendanceOverview(filtered), [filtered])
  const summaryRows = useMemo(
    () => cleanerAttendanceTotals(entries, today, window.canComputeRate ? workedDays : null),
    [entries, today, window.canComputeRate, workedDays],
  )

  const sortedRows = useMemo(
    () =>
      sortRows<CleanerAttendanceRow>(
        summaryRows,
        (r) => (sort.key === 'name' ? r.name : r[sort.key]),
        sort.dir,
      ),
    [summaryRows, sort],
  )

  const cleanerOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of entries) map.set(e.employeeId, e.employeeName)
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [entries])

  const hiddenFilterCount = [filters.employeeId, filters.type, filters.notice, filters.coverage].filter(Boolean).length
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(NO_ATTENDANCE_FILTERS)

  const sortBy = (key: SortKey) => setSort((s) => nextSort(s, key, ['name']))

  const handleConfirmRemove = async () => {
    if (!removing || !token) return
    setActionError(null)
    try {
      await attendanceAction({ action: 'remove', id: removing.id }, token)
      attendanceChanged()
      setRemoving(null)
    } catch (err: unknown) {
      if (isSignInError(err)) {
        onExpired('Your Google sign-in has expired. Sign in again to continue.')
        return
      }
      setActionError(err instanceof Error ? err.message : t('ops.attendance.modal.saveError'))
      setRemoving(null)
    }
  }

  const handleDownloadCsv = () => {
    const csv = attendanceCsv(filtered, {
      headers: [
        t('ops.attendance.csv.date'),
        t('ops.attendance.csv.employee'),
        t('ops.attendance.csv.type'),
        t('ops.attendance.csv.scope'),
        t('ops.attendance.csv.hours'),
        t('ops.attendance.csv.notice'),
        t('ops.attendance.csv.coverage'),
        t('ops.attendance.csv.coveredBy'),
        t('ops.attendance.csv.clients'),
        t('ops.attendance.csv.note'),
        t('ops.attendance.csv.loggedBy'),
      ],
      typeLabel: (v) => t(`ops.attendance.types.${v}`),
      scopeLabel: (v) => t(`ops.attendance.scopes.${v}`),
      noticeLabel: (v) => t(`ops.attendance.notices.${v}`),
      coverageLabel: (v) => t(`ops.attendance.coverages.${v}`),
    })
    download(`attendance-${window.from}-to-${window.to}.csv`, csv)
  }

  const activeCleanerName = filters.employeeId
    ? cleanerOptions.find((c) => c.id === filters.employeeId)?.name ?? null
    : null

  return (
    <div className="space-y-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="font-body text-base text-text-muted">{t('ops.attendance.subtitle')}</p>
          <p className="inline-flex items-center gap-1.5 font-body text-sm text-text-muted">
            <ShieldCheck className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
            <span>{t('ops.attendance.privateNote')}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <HelpLink href="/docs/admin/team-and-attendance.html#attendance-tracker-attendance" labelKey="ops.help.attendance" />
          <button
            type="button"
            onClick={() => onLogAbsence()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t('ops.attendance.logBtn')}</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
          >
            <Download className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
            <span>{t('ops.attendance.downloadCsv')}</span>
          </button>
        </div>
      </div>

      {/* Filters Bar (all inputs paired with visible <label htmlFor> per WCAG AA / P3 Margaret) */}
      <div className="rounded border border-sand bg-white p-4 shadow-soft print:hidden">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${filterId}-period`} className="font-body text-sm font-medium text-charcoal">
              {t('ops.attendance.filters.periodLabel')}
            </label>
            <select
              id={`${filterId}-period`}
              value={range}
              onChange={(e) => setRange(e.target.value as AttendanceRangeKey)}
              className={CONTROL_CLS}
            >
              {ATTENDANCE_RANGES.map((r) => (
                <option key={r} value={r}>
                  {t(`ops.attendance.ranges.${r}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1 lg:col-span-2">
            <label htmlFor={`${filterId}-search`} className="font-body text-sm font-medium text-charcoal">
              {t('ops.attendance.filters.searchLabel')}
            </label>
            <input
              id={`${filterId}-search`}
              type="search"
              placeholder={t('ops.attendance.filters.searchPlaceholder')}
              value={filters.query}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
              className={`${CONTROL_CLS} w-full`}
            />
          </div>

          <button
            type="button"
            aria-expanded={showMobileFilters}
            aria-controls="attendance-extra-filters"
            onClick={() => setShowMobileFilters((v) => !v)}
            className={`${CONTROL_CLS} text-left font-medium sm:hidden`}
          >
            {t('ops.attendance.filters.toggleMobile')}
            {hiddenFilterCount > 0 ? ` (${hiddenFilterCount})` : ''} {showMobileFilters ? '▲' : '▼'}
          </button>

          <div
            id="attendance-extra-filters"
            className={`${showMobileFilters ? 'grid grid-cols-1 gap-3' : 'hidden'} sm:contents`}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor={`${filterId}-cleaner`} className="font-body text-sm font-medium text-charcoal">
                {t('ops.attendance.filters.cleanerLabel')}
              </label>
              <select
                id={`${filterId}-cleaner`}
                value={filters.employeeId}
                onChange={(e) => setFilters({ ...filters, employeeId: e.target.value })}
                className={CONTROL_CLS}
              >
                <option value="">{t('ops.attendance.filters.allCleaners')}</option>
                {cleanerOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${filterId}-type`} className="font-body text-sm font-medium text-charcoal">
                {t('ops.attendance.filters.typeLabel')}
              </label>
              <select
                id={`${filterId}-type`}
                value={filters.type}
                onChange={(e) => setFilters({ ...filters, type: e.target.value as AttendanceFilters['type'] })}
                className={CONTROL_CLS}
              >
                <option value="">{t('ops.attendance.filters.allTypes')}</option>
                {ATTENDANCE_TYPES.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`ops.attendance.types.${opt}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${filterId}-notice`} className="font-body text-sm font-medium text-charcoal">
                {t('ops.attendance.filters.noticeLabel')}
              </label>
              <select
                id={`${filterId}-notice`}
                value={filters.notice}
                onChange={(e) => setFilters({ ...filters, notice: e.target.value as AttendanceFilters['notice'] })}
                className={CONTROL_CLS}
              >
                <option value="">{t('ops.attendance.filters.allNotices')}</option>
                {ATTENDANCE_NOTICES.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`ops.attendance.notices.${opt}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={`${filterId}-coverage`} className="font-body text-sm font-medium text-charcoal">
                {t('ops.attendance.filters.coverageLabel')}
              </label>
              <select
                id={`${filterId}-coverage`}
                value={filters.coverage}
                onChange={(e) => setFilters({ ...filters, coverage: e.target.value as AttendanceFilters['coverage'] })}
                className={CONTROL_CLS}
              >
                <option value="">{t('ops.attendance.filters.allCoverages')}</option>
                {ATTENDANCE_COVERAGES.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`ops.attendance.coverages.${opt}`)}
                  </option>
                ))}
              </select>
            </div>

            {hasFilters && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setFilters(NO_ATTENDANCE_FILTERS)}
                  className="min-h-[48px] rounded px-3 font-body text-base font-medium text-slate-brand underline hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
                >
                  {t('ops.attendance.filters.clear')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error Alerts */}
      {(listQ.error && !expired) || actionError ? (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-4 font-body text-base text-red-900">
          {actionError ?? (listQ.error instanceof Error ? listQ.error.message : t('common.error'))}
        </div>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded border border-sand bg-white p-4 shadow-soft">
          <span className="block font-display text-3xl font-bold text-charcoal tabular-nums">{overview.total}</span>
          <span className="font-body text-sm text-text-muted">{t('ops.attendance.kpi.total')}</span>
        </div>
        <div className="rounded border border-sand bg-white p-4 shadow-soft">
          <span className="block font-display text-3xl font-bold text-charcoal tabular-nums">{overview.sick}</span>
          <span className="font-body text-sm text-text-muted">{t('ops.attendance.kpi.sick')}</span>
        </div>
        <div className="rounded border border-sand bg-white p-4 shadow-soft">
          <span
            className={`block font-display text-3xl font-bold tabular-nums ${overview.noShows > 0 ? 'text-red-700' : 'text-charcoal'}`}
          >
            {overview.noShows}
          </span>
          <span className="font-body text-sm text-text-muted">{t('ops.attendance.kpi.noShows')}</span>
        </div>
        <div className="rounded border border-sand bg-white p-4 shadow-soft">
          <span
            className={`block font-display text-3xl font-bold tabular-nums ${overview.shortNotice > 0 ? 'text-amber-800' : 'text-charcoal'}`}
          >
            {overview.shortNotice}
          </span>
          <span className="font-body text-sm text-text-muted">{t('ops.attendance.kpi.shortNotice')}</span>
        </div>
        <div className="col-span-2 rounded border border-sand bg-white p-4 shadow-soft lg:col-span-1">
          <span className="block font-display text-3xl font-bold text-emerald-800 tabular-nums">
            {formatPercent(overview.coverageRate)}
          </span>
          <span className="block font-body text-sm text-text-muted">{t('ops.attendance.kpi.coverageRate')}</span>
          {overview.total > 0 && (
            <span className="block font-body text-sm text-text-muted">
              {t('ops.attendance.kpi.coveredSub', { covered: overview.coveredCount, total: overview.total })}
            </span>
          )}
        </div>
      </div>

      {/* Loading */}
      {listQ.isLoading ? (
        <div className="flex items-center justify-center gap-3 rounded border border-sand bg-white p-10 font-body text-base text-text-muted">
          <Spinner className="size-5" />
          <span>{t('ops.common.loading')}</span>
        </div>
      ) : (
        <>
          {/* Per-Cleaner Summary Table */}
          {sortedRows.length > 0 && (
            <section className="overflow-hidden rounded border border-sand bg-white shadow-soft">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-sand bg-warm-white px-4 py-3">
                <div>
                  <h2 className="font-sub text-2xl text-charcoal">{t('ops.attendance.table.heading')}</h2>
                  <p className="font-body text-sm text-text-muted">{t('ops.attendance.table.clickToFilter')}</p>
                </div>
                <p className="font-body text-sm text-text-muted">{t('ops.attendance.thresholds.legend')}</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse font-body text-base">
                  <thead>
                    <tr className="border-b border-sand bg-cream/60 text-sm text-text-muted">
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.cleaner')}
                        active={sort.key === 'name'}
                        dir={sort.dir}
                        onSort={() => sortBy('name')}
                      />
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.absences')}
                        right
                        active={sort.key === 'total'}
                        dir={sort.dir}
                        onSort={() => sortBy('total')}
                      />
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.rate')}
                        right
                        active={sort.key === 'absenceRate'}
                        dir={sort.dir}
                        onSort={() => sortBy('absenceRate')}
                      />
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.shortNotice')}
                        right
                        active={sort.key === 'shortNotice'}
                        dir={sort.dir}
                        onSort={() => sortBy('shortNotice')}
                      />
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.noShows')}
                        right
                        active={sort.key === 'noShows'}
                        dir={sort.dir}
                        onSort={() => sortBy('noShows')}
                      />
                      <th className="px-3 py-3 text-left font-semibold uppercase">{t('ops.attendance.table.patterns')}</th>
                      <AttendanceSortHeader
                        label={t('ops.attendance.table.coveredForOthers')}
                        right
                        active={sort.key === 'coveredForOthers'}
                        dir={sort.dir}
                        onSort={() => sortBy('coveredForOthers')}
                      />
                      <th className="px-4 py-3 text-left font-semibold uppercase">{t('ops.attendance.table.status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand">
                    {sortedRows.map((row) => {
                      const active = filters.employeeId === row.id
                      return (
                        <tr
                          key={row.id}
                          className={active ? 'bg-slate-pale/60' : 'hover:bg-warm-white'}
                        >
                          <th scope="row" className="px-4 py-2 text-left font-semibold text-charcoal">
                            <button
                              type="button"
                              onClick={() =>
                                setFilters((prev) => ({ ...prev, employeeId: prev.employeeId === row.id ? '' : row.id }))
                              }
                              className="min-h-[48px] rounded px-1 text-left underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-slate-brand"
                            >
                              {row.name}
                            </button>
                          </th>
                          <td className="px-3 py-2 text-right font-semibold text-charcoal tabular-nums">{row.total}</td>
                          <td className="px-3 py-2 text-right text-charcoal tabular-nums">
                            {window.canComputeRate ? formatPercent(row.absenceRate) : '–'}
                          </td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${row.shortNotice > 0 ? 'font-semibold text-amber-800' : 'text-text-muted'}`}
                          >
                            {row.shortNotice}
                          </td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${row.noShows > 0 ? 'font-semibold text-red-700' : 'text-text-muted'}`}
                          >
                            {row.noShows}
                          </td>
                          <td className="px-3 py-2">
                            {row.topDays.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {row.topDays.map((d) => (
                                  <span
                                    key={d.dow}
                                    className="inline-flex items-center rounded border border-sand bg-cream px-2 py-0.5 font-body text-sm text-charcoal tabular-nums"
                                  >
                                    {t(`ops.attendance.days.${d.dow}`)} ×{d.count}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-text-muted">–</span>
                            )}
                          </td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${row.coveredForOthers > 0 ? 'font-semibold text-emerald-800' : 'text-text-muted'}`}
                          >
                            {row.coveredForOthers}
                          </td>
                          <td className="px-4 py-2">
                            {row.threshold === 'flag' ? (
                              <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2.5 py-1 font-body text-sm font-bold text-red-900">
                                <span aria-hidden="true">●</span>
                                {t('ops.attendance.thresholds.flag')}
                              </span>
                            ) : row.threshold === 'watch' ? (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2.5 py-1 font-body text-sm font-bold text-amber-900">
                                <span aria-hidden="true">▲</span>
                                {t('ops.attendance.thresholds.watch')}
                              </span>
                            ) : (
                              <span className="text-text-muted">–</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-sand bg-warm-white px-4 py-2 font-body text-sm text-text-muted">
                {window.canComputeRate ? t('ops.attendance.table.rateHint') : t('ops.attendance.table.rateUnavailable')}
              </div>
            </section>
          )}

          {/* Chronological Absence Log */}
          <section className="overflow-hidden rounded border border-sand bg-white shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand bg-warm-white px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="font-sub text-2xl text-charcoal">{t('ops.attendance.log.heading')}</h2>
                <span className="font-body text-sm text-text-muted">
                  {t('ops.attendance.log.count', { count: filtered.length })}
                </span>
                {activeCleanerName && (
                  <span className="inline-flex items-center rounded bg-slate-pale px-2.5 py-0.5 font-body text-sm font-semibold text-slate-dark">
                    {t('ops.attendance.table.filteringBy', { name: activeCleanerName })}
                  </span>
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                <CalendarOff className="h-10 w-10 text-slate-light" aria-hidden="true" />
                <p className="font-body text-base text-text-muted">
                  {hasFilters ? t('ops.attendance.log.emptyFiltered') : t('ops.attendance.log.empty')}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-sand">
                {filtered.map((entry) => {
                  const short = isShortNotice(entry.notice)
                  const isNoShow = entry.type === 'no_show'
                  return (
                    <li key={entry.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-body text-base font-bold text-charcoal">{entry.employeeName}</span>
                          <span className="font-body text-base text-text-muted">· {formatLocalDay(entry.date, activeLang)}</span>
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 font-body text-sm font-semibold ${
                              isNoShow
                                ? 'bg-red-100 text-red-900'
                                : entry.type === 'sick'
                                  ? 'bg-slate-pale text-slate-dark'
                                  : 'bg-cream text-charcoal'
                            }`}
                          >
                            {t(`ops.attendance.types.${entry.type}`)}
                          </span>
                          <span className="inline-flex items-center rounded border border-sand bg-warm-white px-2 py-0.5 font-body text-sm text-charcoal">
                            {t(`ops.attendance.scopes.${entry.scope}`)}
                            {entry.hoursMissed !== null ? ` · ${t('ops.attendance.log.hoursMissed', { hours: entry.hoursMissed })}` : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 font-body text-sm">
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 font-medium ${
                              short ? 'bg-amber-100 text-amber-900' : 'bg-cream text-charcoal'
                            }`}
                          >
                            {t(`ops.attendance.notices.${entry.notice}`)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 font-medium ${
                              entry.coverage === 'covered'
                                ? 'bg-emerald-100 text-emerald-900'
                                : entry.coverage === 'cancelled'
                                  ? 'bg-red-100 text-red-900'
                                  : 'bg-cream text-charcoal'
                            }`}
                          >
                            {entry.coverage === 'covered' && entry.coveredBy
                              ? t('ops.attendance.log.coveredBy', { name: entry.coveredBy.name })
                              : t(`ops.attendance.coverages.${entry.coverage}`)}
                          </span>
                        </div>

                        {entry.affectedClients.length > 0 && (
                          <p className="font-body text-sm text-text-muted">
                            {t('ops.attendance.log.clients', { list: entry.affectedClients.join(', ') })}
                          </p>
                        )}

                        {entry.note && <p className="font-body text-base text-charcoal whitespace-pre-wrap">{entry.note}</p>}

                        <p className="font-body text-sm text-text-muted">
                          {t('ops.attendance.log.recordedBy', { email: entry.createdBy })}
                          {entry.updatedBy ? ` · ${t('ops.attendance.log.editedBy', { email: entry.updatedBy })}` : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 print:hidden">
                        <button
                          type="button"
                          onClick={() => onEditAbsence(entry)}
                          className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-sand bg-white px-3.5 py-2 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                        >
                          <Edit2 className="h-4 w-4 text-slate-brand" aria-hidden="true" />
                          <span>{t('ops.attendance.log.edit')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemoving(entry)}
                          className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-sand bg-white px-3.5 py-2 font-body text-base font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span>{t('ops.attendance.log.remove')}</span>
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={!!removing}
        tone="danger"
        title={t('ops.attendance.log.confirmRemoveTitle')}
        body={
          removing
            ? t('ops.attendance.log.confirmRemoveBody', {
                name: removing.employeeName,
                date: formatLocalDay(removing.date, activeLang),
              })
            : ''
        }
        confirmLabel={t('ops.attendance.log.confirmRemoveBtn')}
        cancelLabel={t('ops.attendance.log.cancel')}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => setRemoving(null)}
      />
    </div>
  )
}
