import {
  defaultWeeklyAvailability,
  ONTARIO_LEAVE_TYPES,
  type EditableAvailabilityState,
  type OntarioLeaveType,
  type TimeOffRequestRecord,
  type WeeklyAvailabilityDay,
} from '@freshnest/shared'
import { CalendarCheck2, CalendarDays, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  cancelMyTimeOffRequest,
  fetchMyTimeOffRequests,
  requestTimeOff,
  saveMyWeeklyAvailability,
} from '../admin/lib/timeOff'
import { isFirebaseConfigured } from '../lib/firebase'

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

interface AvailabilityTimeOffSectionProps {
  staffUid: string
  initialAvailability?: WeeklyAvailabilityDay[]
  isDevMock: boolean
}

export function AvailabilityTimeOffSection({
  staffUid,
  initialAvailability,
  isDevMock,
}: AvailabilityTimeOffSectionProps) {
  const { t } = useTranslation()
  const [availability, setAvailability] = useState<WeeklyAvailabilityDay[]>(() =>
    initialAvailability && initialAvailability.length > 0
      ? initialAvailability
      : defaultWeeklyAvailability(),
  )
  const [savingAvail, setSavingAvail] = useState(false)
  const [availFeedback, setAvailFeedback] = useState<string | null>(null)
  const [availError, setAvailError] = useState<string | null>(null)

  // Time-off form
  const [startDateYmd, setStartDateYmd] = useState('')
  const [endDateYmd, setEndDateYmd] = useState('')
  const [leaveType, setLeaveType] = useState<OntarioLeaveType>('vacation')
  const [note, setNote] = useState('')
  const [submittingReq, setSubmittingReq] = useState(false)
  const [reqFeedback, setReqFeedback] = useState<string | null>(null)
  const [reqError, setReqError] = useState<string | null>(null)
  const [requests, setRequests] = useState<TimeOffRequestRecord[]>([])
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const reloadRequests = useCallback(async () => {
    if (isDevMock || !isFirebaseConfigured) return
    try {
      const list = await fetchMyTimeOffRequests(staffUid)
      setRequests(list)
    } catch {
      // Offline: keep existing list
    }
  }, [staffUid, isDevMock])

  useEffect(() => {
    void reloadRequests()
  }, [reloadRequests])

  const setDayState = (dayOfWeek: 0 | 1 | 2 | 3 | 4 | 5 | 6, state: EditableAvailabilityState) => {
    setAvailability((prev) => {
      const map = new Map(prev.map((d) => [d.dayOfWeek, d]))
      map.set(dayOfWeek, { dayOfWeek, state, startTime: null, endTime: null })
      return DAY_ORDER.map((dow) => map.get(dow) ?? { dayOfWeek: dow, state: 'available' })
    })
  }

  const handleSaveAvailability = async () => {
    if (savingAvail) return
    setSavingAvail(true)
    setAvailFeedback(null)
    setAvailError(null)
    try {
      if (!isDevMock && isFirebaseConfigured) {
        await saveMyWeeklyAvailability(availability)
      }
      setAvailFeedback(t('timeOff.staff.availabilitySaved'))
    } catch (err) {
      setAvailError(err instanceof Error ? err.message : t('timeOff.staff.saveError'))
    } finally {
      setSavingAvail(false)
    }
  }

  const handleSubmitTimeOff = async (e: FormEvent) => {
    e.preventDefault()
    if (!startDateYmd || !endDateYmd || submittingReq) {
      setReqError(t('timeOff.staff.datesRequired'))
      return
    }
    if (endDateYmd < startDateYmd) {
      setReqError(t('timeOff.staff.invalidRange'))
      return
    }
    setSubmittingReq(true)
    setReqFeedback(null)
    setReqError(null)
    try {
      if (!isDevMock && isFirebaseConfigured) {
        await requestTimeOff({
          startDateYmd,
          endDateYmd,
          leaveType,
          note: note.trim() || null,
        })
        await reloadRequests()
      }
      setStartDateYmd('')
      setEndDateYmd('')
      setNote('')
      setReqFeedback(t('timeOff.staff.requestSubmitted'))
    } catch (err) {
      setReqError(err instanceof Error ? err.message : t('timeOff.staff.requestError'))
    } finally {
      setSubmittingReq(false)
    }
  }

  const handleCancel = async (requestId: string) => {
    if (cancellingId) return
    setCancellingId(requestId)
    setReqError(null)
    try {
      await cancelMyTimeOffRequest(requestId)
      await reloadRequests()
    } catch (err) {
      setReqError(err instanceof Error ? err.message : t('timeOff.staff.cancelError'))
    } finally {
      setCancellingId(null)
    }
  }

  const dayMap = new Map(availability.map((d) => [d.dayOfWeek, d.state]))

  return (
    <div className="space-y-6">
      {/* Weekly Availability */}
      <section aria-labelledby="weekly-availability-heading" className="rounded border border-sand bg-white p-5 shadow-soft">
        <h2 id="weekly-availability-heading" className="flex items-center gap-2 font-display text-xl font-bold text-charcoal">
          <CalendarDays className="h-5 w-5 text-slate-brand" aria-hidden="true" />
          {t('timeOff.staff.availabilityTitle')}
        </h2>
        <p className="mt-1 font-body text-base text-text-muted">{t('timeOff.staff.availabilitySubtitle')}</p>

        {availError && (
          <div role="alert" className="mt-3 rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-800">
            {availError}
          </div>
        )}
        {availFeedback && (
          <div role="status" className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 font-body text-base text-emerald-900">
            {availFeedback}
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {DAY_ORDER.map((dow) => {
            const current = dayMap.get(dow) ?? 'available'
            return (
              <div
                key={dow}
                className="flex flex-col gap-2 rounded border border-sand bg-warm-white p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-body text-base font-semibold text-charcoal">
                  {t(`timeOff.daysFull.${dow}`)}
                </span>
                <div className="grid grid-cols-3 gap-1.5 sm:flex">
                  {(['available', 'preferred', 'unavailable'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDayState(dow, st)}
                      className={`min-h-[48px] rounded px-3 py-2 font-body text-sm font-medium transition-colors ${
                        current === st
                          ? st === 'preferred'
                            ? 'bg-emerald-700 text-white'
                            : st === 'available'
                              ? 'bg-slate-brand text-white'
                              : 'bg-charcoal text-white'
                          : 'border border-sand bg-white text-charcoal hover:bg-cream'
                      }`}
                    >
                      {t(`timeOff.availabilityLabels.${st}`)}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-4">
          <button
            type="button"
            disabled={savingAvail}
            onClick={() => void handleSaveAvailability()}
            className="min-h-[48px] w-full rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft hover:bg-slate-dark disabled:opacity-50 sm:w-auto"
          >
            {savingAvail ? t('timeOff.staff.saving') : t('timeOff.staff.saveAvailabilityButton')}
          </button>
        </div>
      </section>

      {/* Ontario ESA Time Off Requests */}
      <section aria-labelledby="time-off-heading" className="rounded border border-sand bg-white p-5 shadow-soft">
        <h2 id="time-off-heading" className="flex items-center gap-2 font-display text-xl font-bold text-charcoal">
          <CalendarCheck2 className="h-5 w-5 text-slate-brand" aria-hidden="true" />
          {t('timeOff.staff.requestsTitle')}
        </h2>
        <p className="mt-1 font-body text-base text-text-muted">{t('timeOff.staff.requestsSubtitle')}</p>

        {reqError && (
          <div role="alert" className="mt-3 rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-800">
            {reqError}
          </div>
        )}
        {reqFeedback && (
          <div role="status" className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 font-body text-base text-emerald-900">
            {reqFeedback}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitTimeOff(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="to-start" className="block font-body text-base font-medium text-charcoal">
                {t('timeOff.staff.startDateLabel')}
              </label>
              <input
                id="to-start"
                type="date"
                required
                value={startDateYmd}
                onChange={(e) => {
                  setStartDateYmd(e.target.value)
                  if (!endDateYmd || endDateYmd < e.target.value) setEndDateYmd(e.target.value)
                }}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>

            <div>
              <label htmlFor="to-end" className="block font-body text-base font-medium text-charcoal">
                {t('timeOff.staff.endDateLabel')}
              </label>
              <input
                id="to-end"
                type="date"
                required
                value={endDateYmd}
                onChange={(e) => setEndDateYmd(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>
          </div>

          <div>
            <label htmlFor="to-type" className="block font-body text-base font-medium text-charcoal">
              {t('timeOff.staff.leaveTypeLabel')}
            </label>
            <select
              id="to-type"
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as OntarioLeaveType)}
              className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {ONTARIO_LEAVE_TYPES.map((lt) => (
                <option key={lt} value={lt}>
                  {t(`timeOff.leaveTypes.${lt}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="to-note" className="block font-body text-base font-medium text-charcoal">
              {t('timeOff.staff.noteLabel')}
            </label>
            <input
              id="to-note"
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('timeOff.staff.notePlaceholder')}
              className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
            />
          </div>

          <button
            type="submit"
            disabled={submittingReq}
            className="min-h-[48px] w-full rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft hover:bg-slate-dark disabled:opacity-50 sm:w-auto"
          >
            {submittingReq ? t('timeOff.staff.submitting') : t('timeOff.staff.submitButton')}
          </button>
        </form>

        {requests.length > 0 && (
          <div className="mt-5 space-y-2.5 border-t border-sand pt-4">
            <h3 className="font-body text-base font-semibold text-charcoal">
              {t('timeOff.staff.yourRequestsHeading')}
            </h3>
            {requests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-sand bg-warm-white p-3"
              >
                <div>
                  <p className="font-body text-base font-semibold text-charcoal">
                    {r.startDateYmd === r.endDateYmd ? r.startDateYmd : `${r.startDateYmd} → ${r.endDateYmd}`}
                  </p>
                  <p className="font-body text-sm text-text-muted">
                    {t(`timeOff.leaveTypes.${r.leaveType}`)}
                    {r.officeNote ? ` · ${r.officeNote}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2.5 py-1 font-body text-sm font-semibold ${
                      r.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-900'
                        : r.status === 'declined'
                          ? 'bg-red-100 text-red-800'
                          : r.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-cream text-text-muted'
                    }`}
                  >
                    {t(`timeOff.status.${r.status}`)}
                  </span>

                  {r.status === 'pending' && (
                    <button
                      type="button"
                      disabled={cancellingId === r.id}
                      onClick={() => void handleCancel(r.id)}
                      className="inline-flex min-h-[48px] items-center gap-1 rounded border border-sand bg-white px-3 py-1.5 font-body text-sm font-medium text-charcoal hover:bg-cream disabled:opacity-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      {t('timeOff.staff.cancelButton')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
