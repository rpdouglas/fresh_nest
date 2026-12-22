import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarCheck2, Check, Clock, Users, X } from 'lucide-react'
import { defaultWeeklyAvailability, type TimeOffRequestRecord } from '@freshnest/shared'
import Spinner from '../../components/Spinner'
import { useAdminAuthContext } from '../context/AdminAuthContext'
import {
  fetchAllTimeOffRequests,
  fetchCrewAvailability,
  reviewTimeOffRequest,
  type CrewAvailabilityRow,
} from '../lib/timeOff'

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

export default function AdminTimeOffPage() {
  const { t, i18n } = useTranslation()
  const { isAuthorized } = useAdminAuthContext()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  const [tab, setTab] = useState<'pending' | 'history' | 'availability'>('pending')
  const [requests, setRequests] = useState<TimeOffRequestRecord[]>([])
  const [crew, setCrew] = useState<CrewAvailabilityRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notesById, setNotesById] = useState<Record<string, string>>({})
  const [reviewingId, setReviewingId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!isAuthorized) return
    setLoading(true)
    setError(null)
    try {
      const [reqs, avail] = await Promise.all([fetchAllTimeOffRequests(), fetchCrewAvailability()])
      setRequests(reqs)
      setCrew(avail)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('timeOff.admin.loadError'))
    } finally {
      setLoading(false)
    }
  }, [isAuthorized, t])

  useEffect(() => {
    void reload()
  }, [reload])

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests],
  )
  const historyRequests = useMemo(
    () => requests.filter((r) => r.status !== 'pending'),
    [requests],
  )

  const handleReview = async (requestId: string, decision: 'approved' | 'declined') => {
    if (reviewingId) return
    setReviewingId(requestId)
    setError(null)
    try {
      await reviewTimeOffRequest({
        requestId,
        decision,
        officeNote: notesById[requestId]?.trim() || null,
      })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('timeOff.admin.reviewError'))
    } finally {
      setReviewingId(null)
    }
  }

  const formatDate = (ms: number | null) => {
    if (!ms) return ''
    return new Date(ms).toLocaleDateString(activeLang === 'fr' ? 'fr-CA' : 'en-CA', {
      month: 'short',
      day: 'numeric',
    })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
          <CalendarCheck2 className="h-6 w-6 text-slate-brand" aria-hidden="true" />
          {t('timeOff.admin.title')}
        </h1>
        <p className="mt-1 font-body text-base text-text-muted">{t('timeOff.admin.subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-sand pb-3">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors ${
            tab === 'pending'
              ? 'bg-slate-pale text-slate-dark'
              : 'border border-sand bg-white text-text-muted hover:text-charcoal'
          }`}
        >
          {t('timeOff.admin.tabPending', { count: pendingRequests.length })}
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors ${
            tab === 'history'
              ? 'bg-slate-pale text-slate-dark'
              : 'border border-sand bg-white text-text-muted hover:text-charcoal'
          }`}
        >
          {t('timeOff.admin.tabHistory')}
        </button>
        <button
          type="button"
          onClick={() => setTab('availability')}
          className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors ${
            tab === 'availability'
              ? 'bg-slate-pale text-slate-dark'
              : 'border border-sand bg-white text-text-muted hover:text-charcoal'
          }`}
        >
          {t('timeOff.admin.tabAvailability')}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-text-muted">
          <Spinner className="size-8 text-slate-brand" />
          <p className="font-body text-base">{t('ops.common.loading')}</p>
        </div>
      ) : tab === 'pending' ? (
        pendingRequests.length === 0 ? (
          <div className="rounded border border-sand bg-white p-10 text-center shadow-soft">
            <Clock className="mx-auto mb-3 h-10 w-10 text-text-muted" aria-hidden="true" />
            <p className="font-body text-base font-medium text-charcoal">{t('timeOff.admin.emptyPending')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingRequests.map((req) => (
              <article key={req.id} className="rounded border border-sand bg-white p-5 shadow-soft">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-bold text-charcoal">{req.staffName}</h2>
                    <p className="mt-1 font-body text-base font-semibold text-slate-dark">
                      {req.startDateYmd === req.endDateYmd
                        ? req.startDateYmd
                        : `${req.startDateYmd} → ${req.endDateYmd}`}
                    </p>
                  </div>
                  <span className="rounded bg-amber-100 px-3 py-1 font-body text-sm font-semibold text-amber-900">
                    {t(`timeOff.leaveTypes.${req.leaveType}`)}
                  </span>
                </div>

                {req.note && (
                  <p className="mt-3 rounded border border-sand bg-cream/60 p-3 font-body text-base text-charcoal">
                    {req.note}
                  </p>
                )}

                <div className="mt-4 space-y-3">
                  <input
                    type="text"
                    maxLength={300}
                    value={notesById[req.id] ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder={t('timeOff.admin.officeNotePlaceholder')}
                    aria-label={t('timeOff.admin.officeNotePlaceholder')}
                    className="min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  />

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={reviewingId === req.id}
                      onClick={() => void handleReview(req.id, 'approved')}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-semibold text-white hover:bg-slate-dark disabled:opacity-50"
                    >
                      <Check className="h-5 w-5" aria-hidden="true" />
                      {t('timeOff.admin.approveButton')}
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === req.id}
                      onClick={() => void handleReview(req.id, 'declined')}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded border border-red-300 bg-red-50 px-5 py-2.5 font-body text-base font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                      {t('timeOff.admin.declineButton')}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : tab === 'history' ? (
        historyRequests.length === 0 ? (
          <div className="rounded border border-sand bg-white p-10 text-center shadow-soft">
            <p className="font-body text-base text-text-muted">{t('timeOff.admin.emptyHistory')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {historyRequests.map((req) => (
              <article key={req.id} className="rounded border border-sand bg-white p-4 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-body text-base font-semibold text-charcoal">
                      {req.staffName} · {t(`timeOff.leaveTypes.${req.leaveType}`)}
                    </p>
                    <p className="font-body text-sm text-text-muted">
                      {req.startDateYmd === req.endDateYmd
                        ? req.startDateYmd
                        : `${req.startDateYmd} → ${req.endDateYmd}`}
                      {req.reviewedAtMs ? ` · ${formatDate(req.reviewedAtMs)}` : ''}
                    </p>
                  </div>
                  <span
                    className={`rounded px-2.5 py-1 font-body text-sm font-semibold ${
                      req.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-900'
                        : req.status === 'declined'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-cream text-text-muted'
                    }`}
                  >
                    {t(`timeOff.status.${req.status}`)}
                  </span>
                </div>
                {req.officeNote && (
                  <p className="mt-2 font-body text-sm text-text-muted">{req.officeNote}</p>
                )}
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <p className="flex items-center gap-2 font-body text-base text-text-muted">
            <Users className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            {t('timeOff.admin.availabilityPrivacyNote')}
          </p>

          <div className="overflow-x-auto rounded border border-sand bg-white shadow-soft">
            <table className="w-full text-left font-body text-base">
              <thead className="border-b border-sand bg-cream">
                <tr>
                  <th className="px-4 py-3 font-semibold text-charcoal">{t('timeOff.admin.colStaff')}</th>
                  {DAY_ORDER.map((dow) => (
                    <th key={dow} className="px-3 py-3 text-center font-semibold text-charcoal">
                      {t(`timeOff.daysShort.${dow}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand">
                {crew.map((member) => {
                  const map = new Map(
                    (member.availability.length > 0 ? member.availability : defaultWeeklyAvailability()).map(
                      (d) => [d.dayOfWeek, d.state],
                    ),
                  )
                  return (
                    <tr key={member.uid}>
                      <td className="px-4 py-3 font-medium text-charcoal">{member.name}</td>
                      {DAY_ORDER.map((dow) => {
                        const st = map.get(dow) ?? 'available'
                        return (
                          <td key={dow} className="px-3 py-3 text-center">
                            <span
                              className={`inline-block rounded px-2 py-1 text-xs font-semibold ${
                                st === 'preferred'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : st === 'available'
                                    ? 'bg-slate-pale text-slate-dark'
                                    : 'bg-cream text-text-muted'
                              }`}
                            >
                              {t(`timeOff.availabilityShort.${st}`)}
                            </span>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
