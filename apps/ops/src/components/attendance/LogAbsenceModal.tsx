// Quick-log & edit modal for unplanned employee absences (P3-E47).
// Shared across /today, /live, /schedule, /attendance, and Ctrl/⌘-K command palette.
// Fully bilingual EN/FR, WCAG AA (16px body text, 48px touch targets, visible labels),
// with Ontario ESA / PIPEDA medical-privacy reminder and 409 duplicate recovery.
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import { type FormEvent, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminDialog } from '../../admin/components/ui/AdminDialog'
import { PHONE_STICKY_ACTIONS } from '../../admin/components/ui/dialogClasses'
import { ApiError, attendanceAction, isSignInError } from '../../api'
import {
  ATTENDANCE_COVERAGES,
  ATTENDANCE_NOTICES,
  ATTENDANCE_SCOPES,
  ATTENDANCE_TYPES,
} from '../../lib/attendance'
import { attendanceChanged, employeesQuery } from '../../lib/queries'
import type {
  AbsencePrefill,
  AttendanceCoverage,
  AttendanceNotice,
  AttendanceRecord,
  AttendanceScope,
  AttendanceType,
} from '../../types'
import Spinner from '../Spinner'

export interface LogAbsenceModalProps {
  open: boolean
  token: string
  today: string
  /** Optional pre-fill values (e.g. from Live board or Schedule). */
  prefill?: AbsencePrefill | null
  /** When set, opens directly in edit mode for this existing record. */
  editRecord?: AttendanceRecord | null
  onClose: () => void
  onSaved?: (entries: AttendanceRecord[]) => void
  onExpired: (message: string) => void
}

const INPUT_CLS =
  'min-h-[48px] w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:bg-cream disabled:text-text-muted'

export function LogAbsenceModal({
  open,
  token,
  today,
  prefill,
  editRecord,
  onClose,
  onSaved,
  onExpired,
}: LogAbsenceModalProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const idPrefix = useId()

  // Active record being edited (can start from `editRecord` OR be switched into via 409 duplicate recovery)
  const [editing, setEditing] = useState<AttendanceRecord | null>(editRecord ?? null)
  const [duplicate, setDuplicate] = useState<AttendanceRecord | null>(null)

  const [employeeId, setEmployeeId] = useState(() => editRecord?.employeeId ?? prefill?.employeeId ?? '')
  const [date, setDate] = useState(() => editRecord?.date ?? prefill?.date ?? today)
  const [throughDate, setThroughDate] = useState('')
  const [type, setType] = useState<AttendanceType>(() => editRecord?.type ?? prefill?.type ?? 'sick')
  const [scope, setScope] = useState<AttendanceScope>(() => editRecord?.scope ?? 'full_day')
  const [hoursMissed, setHoursMissed] = useState(() => {
    const val = editRecord ? editRecord.hoursMissed : prefill?.hoursMissed
    return val != null && val > 0 ? String(val) : ''
  })
  const [notice, setNotice] = useState<AttendanceNotice>(() => editRecord?.notice ?? prefill?.notice ?? 'same_morning')
  const [coverage, setCoverage] = useState<AttendanceCoverage>(() => editRecord?.coverage ?? 'covered')
  const [coveredById, setCoveredById] = useState(() => editRecord?.coveredBy?.id ?? '')
  const [affectedClients, setAffectedClients] = useState<string[]>(() => editRecord?.affectedClients ?? prefill?.affectedClients ?? [])
  const [note, setNote] = useState(() => editRecord?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const staffQ = useQuery({ ...employeesQuery(token), enabled: open && !!token })
  const staffExpired = isSignInError(staffQ.error)
  useEffect(() => {
    if (staffExpired) onExpired('Your Google sign-in has expired. Sign in again to continue.')
  }, [staffExpired, onExpired])

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const emp of staffQ.data ?? []) map.set(emp.id, emp.name)
    if (prefill?.employeeId && prefill.employeeName && !map.has(prefill.employeeId)) {
      map.set(prefill.employeeId, prefill.employeeName)
    }
    if (editing) {
      if (!map.has(editing.employeeId)) map.set(editing.employeeId, editing.employeeName)
      if (editing.coveredBy && !map.has(editing.coveredBy.id)) {
        map.set(editing.coveredBy.id, editing.coveredBy.name)
      }
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [staffQ.data, prefill, editing])

  const replacementOptions = useMemo(
    () => employeeOptions.filter((e) => e.id !== employeeId),
    [employeeOptions, employeeId],
  )

  const switchToEditDuplicate = (existing: AttendanceRecord) => {
    setDuplicate(null)
    setError(null)
    setEditing(existing)
    setEmployeeId(existing.employeeId)
    setDate(existing.date)
    setThroughDate('')
    setType(existing.type)
    setScope(existing.scope)
    setHoursMissed(existing.hoursMissed !== null ? String(existing.hoursMissed) : '')
    setNotice(existing.notice)
    setCoverage(existing.coverage)
    setCoveredById(existing.coveredBy?.id ?? '')
    setAffectedClients(existing.affectedClients)
    setNote(existing.note ?? '')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setDuplicate(null)

    const selectedEmp = employeeOptions.find((emp) => emp.id === employeeId)
    if (!editing && !selectedEmp) {
      setError(t('ops.attendance.modal.employeePlaceholder'))
      return
    }

    if (!editing && throughDate) {
      if (throughDate < date) {
        setError(t('ops.attendance.modal.dateOrderError'))
        return
      }
      const span = Math.round((Date.parse(`${throughDate}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000) + 1
      if (span > 14) {
        setError(t('ops.attendance.modal.dateOrderError'))
        return
      }
    }

    if (coverage === 'covered' && coveredById && coveredById === employeeId) {
      setError(t('ops.attendance.modal.selfCoverError'))
      return
    }

    const parsedHours = hoursMissed.trim() === '' ? null : Number(hoursMissed.replace(',', '.'))
    const cleanHours = parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0 && parsedHours <= 24 ? parsedHours : null
    const replacement = coverage === 'covered' && coveredById ? replacementOptions.find((r) => r.id === coveredById) ?? null : null

    setBusy(true)
    try {
      if (editing) {
        const res = await attendanceAction<{ entry: AttendanceRecord }>(
          {
            action: 'update',
            id: editing.id,
            type,
            scope,
            hoursMissed: cleanHours,
            notice,
            coverage,
            coveredBy: replacement,
            affectedClients,
            note: note.trim() || null,
          },
          token,
        )
        attendanceChanged()
        onSaved?.([res.entry])
        onClose()
      } else {
        const res = await attendanceAction<{ entry: AttendanceRecord; entries: AttendanceRecord[] }>(
          {
            action: 'create',
            employeeId: selectedEmp!.id,
            employeeName: selectedEmp!.name,
            date,
            throughDate: throughDate || null,
            type,
            scope,
            hoursMissed: cleanHours,
            notice,
            coverage,
            coveredBy: replacement,
            affectedClients,
            note: note.trim() || null,
          },
          token,
        )
        attendanceChanged()
        onSaved?.(res.entries)
        onClose()
      }
    } catch (err: unknown) {
      if (isSignInError(err)) {
        onExpired('Your Google sign-in has expired. Sign in again to continue.')
        return
      }
      if (err instanceof ApiError && err.status === 409 && err.data && typeof err.data === 'object' && 'existing' in err.data) {
        const existing = (err.data as { existing?: AttendanceRecord }).existing
        if (existing) {
          setDuplicate(existing)
          setBusy(false)
          return
        }
      }
      setError(err instanceof Error ? err.message : t('ops.attendance.modal.saveError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/50 p-4 overflow-y-auto"
      panelClassName="bg-white border border-sand rounded shadow-lg max-w-2xl w-full p-6 my-8 flex flex-col gap-5 max-h-[90vh] overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-4 border-b border-sand pb-3">
        <h2 id={titleId} className="font-display text-3xl font-bold text-charcoal">
          {editing ? t('ops.attendance.modal.editTitle') : t('ops.attendance.modal.createTitle')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('admin.dialog.close')}
          className="hidden md:inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-white font-body text-xl text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      {duplicate && (
        <div role="alert" className="rounded border border-amber-300 bg-amber-50 p-4 font-body text-base text-amber-950 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{t('ops.attendance.modal.duplicateTitle')}</span>
          </div>
          <p>{t('ops.attendance.modal.duplicateBody', { name: duplicate.employeeName, date: duplicate.date })}</p>
          <button
            type="button"
            onClick={() => switchToEditDuplicate(duplicate)}
            className="inline-flex min-h-[48px] items-center rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            {t('ops.attendance.modal.editExistingBtn')}
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 font-body text-base text-red-900">
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        {/* Employee */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${idPrefix}-emp`} className="font-body text-base font-medium text-charcoal">
            {t('ops.attendance.modal.employeeLabel')} <span className="text-red-700" aria-hidden="true">*</span>
          </label>
          <select
            id={`${idPrefix}-emp`}
            required
            aria-required="true"
            disabled={!!editing}
            value={employeeId}
            onChange={(e) => {
              const next = e.target.value
              setEmployeeId(next)
              if (coveredById === next) setCoveredById('')
            }}
            className={INPUT_CLS}
          >
            <option value="">{t('ops.attendance.modal.employeePlaceholder')}</option>
            {employeeOptions.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date & Optional Through Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-date`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.dateLabel')} <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <input
              id={`${idPrefix}-date`}
              type="date"
              required
              aria-required="true"
              disabled={!!editing}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={INPUT_CLS}
            />
          </div>
          {!editing && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${idPrefix}-through`} className="font-body text-base font-medium text-charcoal">
                {t('ops.attendance.modal.throughDateLabel')}
              </label>
              <input
                id={`${idPrefix}-through`}
                type="date"
                min={date}
                value={throughDate}
                onChange={(e) => setThroughDate(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
          )}
        </div>
        {!editing && (
          <p className="-mt-2 font-body text-sm text-text-muted">{t('ops.attendance.modal.throughDateHint')}</p>
        )}

        {/* Type & Notice */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-type`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.typeLabel')} <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <select
              id={`${idPrefix}-type`}
              required
              aria-required="true"
              value={type}
              onChange={(e) => {
                const next = e.target.value as AttendanceType
                setType(next)
                if (next === 'no_show') setNotice('none')
                if (next === 'left_early') setScope('partial_day')
              }}
              className={INPUT_CLS}
            >
              {ATTENDANCE_TYPES.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`ops.attendance.types.${opt}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-notice`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.noticeLabel')} <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <select
              id={`${idPrefix}-notice`}
              required
              aria-required="true"
              value={notice}
              onChange={(e) => setNotice(e.target.value as AttendanceNotice)}
              className={INPUT_CLS}
            >
              {ATTENDANCE_NOTICES.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`ops.attendance.notices.${opt}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scope & Hours Missed */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-scope`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.scopeLabel')}
            </label>
            <select
              id={`${idPrefix}-scope`}
              value={scope}
              onChange={(e) => setScope(e.target.value as AttendanceScope)}
              className={INPUT_CLS}
            >
              {ATTENDANCE_SCOPES.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`ops.attendance.scopes.${opt}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-hours`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.hoursMissedLabel')}
            </label>
            <input
              id={`${idPrefix}-hours`}
              type="number"
              inputMode="decimal"
              min="0.25"
              max="24"
              step="0.25"
              placeholder={t('ops.attendance.modal.hoursMissedPlaceholder')}
              value={hoursMissed}
              onChange={(e) => setHoursMissed(e.target.value)}
              className={INPUT_CLS}
            />
          </div>
        </div>

        {/* Coverage & Covered By */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-coverage`} className="font-body text-base font-medium text-charcoal">
              {t('ops.attendance.modal.coverageLabel')} <span className="text-red-700" aria-hidden="true">*</span>
            </label>
            <select
              id={`${idPrefix}-coverage`}
              required
              aria-required="true"
              value={coverage}
              onChange={(e) => {
                const next = e.target.value as AttendanceCoverage
                setCoverage(next)
                if (next !== 'covered') setCoveredById('')
              }}
              className={INPUT_CLS}
            >
              {ATTENDANCE_COVERAGES.map((opt) => (
                <option key={opt} value={opt}>
                  {t(`ops.attendance.coverages.${opt}`)}
                </option>
              ))}
            </select>
          </div>

          {coverage === 'covered' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${idPrefix}-coveredby`} className="font-body text-base font-medium text-charcoal">
                {t('ops.attendance.modal.coveredByLabel')}
              </label>
              <select
                id={`${idPrefix}-coveredby`}
                value={coveredById}
                onChange={(e) => setCoveredById(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">{t('ops.attendance.modal.coveredByPlaceholder')}</option>
                {replacementOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {affectedClients.length > 0 && (
          <p className="rounded border border-sand bg-warm-white px-3 py-2 font-body text-sm text-text-muted">
            {t('ops.attendance.log.clients', { list: affectedClients.join(', ') })}
          </p>
        )}

        {/* Note + Ontario ESA / PIPEDA Privacy Reminder */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${idPrefix}-note`} className="font-body text-base font-medium text-charcoal">
            {t('ops.attendance.modal.noteLabel')}
          </label>
          <textarea
            id={`${idPrefix}-note`}
            rows={3}
            maxLength={1000}
            placeholder={t('ops.attendance.modal.notePlaceholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
          />
          <div className="flex items-start gap-2 rounded border border-sand bg-cream px-3 py-2 font-body text-sm text-charcoal">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
            <span>{t('ops.attendance.modal.privacyReminder')}</span>
          </div>
        </div>

        {/* Sticky Actions */}
        <div className={`flex flex-col-reverse gap-3 border-t border-sand pt-4 sm:flex-row sm:justify-end ${PHONE_STICKY_ACTIONS}`}>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[48px] rounded border border-slate-brand px-6 py-2 font-body text-base font-medium text-slate-brand transition-colors hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            {t('ops.attendance.modal.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || (!editing && !employeeId)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded bg-slate-brand px-6 py-2 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
          >
            {busy && <Spinner className="size-4" />}
            <span>
              {busy
                ? t('ops.attendance.modal.saving')
                : editing
                  ? t('ops.attendance.modal.saveChanges')
                  : t('ops.attendance.modal.save')}
            </span>
          </button>
        </div>
      </form>
    </AdminDialog>
  )
}
