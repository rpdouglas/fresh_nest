import {
  addCalendarDays,
  findSpotfinderSlots,
  validateAssignment,
  weekBoundsMondayToSunday,
  WRITE_THROUGH_MODES,
  type AssignmentIssue,
  type SeriesCadence,
  type SeriesEditScope,
  type SpotfinderSlot,
  type WriteThroughMode,
} from '@freshnest/shared'
import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Plus,
  Repeat,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserMinus,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import Spinner from '../../components/Spinner'
import { useAdminAuthContext } from '../context/AdminAuthContext'
import { AdminDialog } from '../components/ui/AdminDialog'
import {
  approveShiftCascade,
  cancelNativeVisit,
  createRecurringSeries,
  dismissShiftCascade,
  fetchAgreementForPlanner,
  fetchPlannerDataset,
  pushVisitToCamelo,
  releaseVisitToOpenShifts,
  saveNativeVisit,
  setWriteThroughMode,
  undoShiftCascade,
  updateRecurringSeries,
  type PlannerDataset,
  type PlannerVisitView,
} from '../lib/planner'

const SPOTFINDER_DURATIONS = [60, 90, 120, 180, 240] as const

function todayTorontoYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function formatDayShort(ymd: string, lang: 'en' | 'fr'): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)))
}

export default function AdminPlannerPage() {
  const { t, i18n } = useTranslation()
  const { isAuthorized, isOwner } = useAdminAuthContext()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const todayYmd = useMemo(() => todayTorontoYmd(), [])

  const [anchorYmd, setAnchorYmd] = useState<string>(() => todayTorontoYmd())
  const { weekStartYmd, weekEndYmd } = useMemo(() => weekBoundsMondayToSunday(anchorYmd), [anchorYmd])

  const [dataset, setDataset] = useState<PlannerDataset | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all')
  const [toast, setToast] = useState<string | null>(null)
  const [wtBusy, setWtBusy] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [agreementBanner, setAgreementBanner] = useState<string | null>(null)
  const handledAgreementRef = useRef<string | null>(null)

  // Composer modal state
  const [composerOpen, setComposerOpen] = useState(false)
  const [editingVisit, setEditingVisit] = useState<PlannerVisitView | null>(null)
  const [siteId, setSiteId] = useState('')
  const [dateYmd, setDateYmd] = useState(todayYmd)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('11:00')
  const [visitStatus, setVisitStatus] = useState<'draft' | 'published'>('draft')
  const [assignedUids, setAssignedUids] = useState<string[]>([])
  const [cadence, setCadence] = useState<'none' | SeriesCadence>('none')
  const [editScope, setEditScope] = useState<SeriesEditScope>('this_visit')
  const [notes, setNotes] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [noAutoShift, setNoAutoShift] = useState(false)
  const [latestEndTime, setLatestEndTime] = useState('')
  const [notifyCleaners, setNotifyCleaners] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Spotfinder modal state
  const [spotOpen, setSpotOpen] = useState(false)
  const [spotDuration, setSpotDuration] = useState<number>(120)
  const [spotCrewSize, setSpotCrewSize] = useState<1 | 2>(2)
  const [spotSiteId, setSpotSiteId] = useState('')

  const reload = useCallback(async () => {
    if (!isAuthorized) return
    setLoading(true)
    setError(null)
    try {
      const data = await fetchPlannerDataset()
      setDataset(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('planner.loadError'))
    } finally {
      setLoading(false)
    }
  }, [isAuthorized, t])

  useEffect(() => {
    void reload()
  }, [reload])

  // P3-E61 (W3-10): Auto-prefill Series Composer when arriving from signed E-Agreement
  const fromAgreementId = searchParams.get('fromAgreement')
  useEffect(() => {
    if (!fromAgreementId || !dataset || handledAgreementRef.current === fromAgreementId) return
    handledAgreementRef.current = fromAgreementId
    let active = true
    void fetchAgreementForPlanner(fromAgreementId)
      .then((ag) => {
        if (!active || !ag) return
        const normName = ag.clientName.toLowerCase()
        const matchedSite =
          dataset.sites.find(
            (s) =>
              s.clientName.toLowerCase() === normName ||
              s.siteName.toLowerCase().includes(normName) ||
              (ag.address && s.address && s.address.toLowerCase().includes(ag.address.toLowerCase().slice(0, 12))),
          ) ?? dataset.sites[0]
        setEditingVisit(null)
        setSiteId(matchedSite?.siteId ?? '')
        setDateYmd(todayYmd)
        setStartTime('09:00')
        setEndTime('11:00')
        setVisitStatus('draft')
        setAssignedUids([])
        setCadence(ag.cadence)
        setEditScope('this_visit')
        setNotes(ag.notes)
        setOverrideReason('')
        setNotifyCleaners(false)
        setFormError(null)
        setAgreementBanner(t('planner.agreementPrefillBanner', { client: ag.clientName }))
        setComposerOpen(true)
        const nextParams = new URLSearchParams(searchParams)
        nextParams.delete('fromAgreement')
        setSearchParams(nextParams, { replace: true })
      })
      .catch(() => {
        // Non-fatal: user can still open composer manually
      })
    return () => {
      active = false
    }
  }, [fromAgreementId, dataset, todayYmd, t, searchParams, setSearchParams])

  const weekVisits = useMemo(() => {
    if (!dataset) return []
    return dataset.visits.filter((v) => {
      if (v.dateYmd < weekStartYmd || v.dateYmd > weekEndYmd) return false
      if (statusFilter !== 'all' && v.status !== statusFilter) return false
      return true
    })
  }, [dataset, weekStartYmd, weekEndYmd, statusFilter])

  // Show Mon–Sat; include Sun only if any visit falls on Sunday
  const visibleDays = useMemo(() => {
    const days = [0, 1, 2, 3, 4, 5].map((i) => addCalendarDays(weekStartYmd, i))
    const sunday = addCalendarDays(weekStartYmd, 6)
    if (weekVisits.some((v) => v.dateYmd === sunday)) days.push(sunday)
    return days
  }, [weekStartYmd, weekVisits])

  const selectedSite = useMemo(
    () => dataset?.sites.find((s) => s.siteId === siteId) ?? null,
    [dataset, siteId],
  )

  // Live validateAssignment() across every selected cleaner
  const validation = useMemo(() => {
    if (!dataset || !composerOpen) return { hardBlocks: [] as AssignmentIssue[], warnings: [] as AssignmentIssue[] }
    const hardBlocks: AssignmentIssue[] = []
    const warnings: AssignmentIssue[] = []
    for (const uid of assignedUids) {
      const staff = dataset.staff.find((s) => s.uid === uid)
      if (!staff) continue
      const res = validateAssignment({
        candidate: {
          visitId: editingVisit?.id ?? null,
          dateYmd,
          startTime,
          endTime,
          address: selectedSite?.address ?? editingVisit?.address ?? null,
        },
        staff,
        existingVisits: dataset.visits,
        approvedTimeOff: dataset.approvedTimeOffByUid[uid] ?? [],
      })
      hardBlocks.push(...res.hardBlocks)
      warnings.push(...res.warnings)
    }
    return { hardBlocks, warnings }
  }, [dataset, composerOpen, assignedUids, editingVisit, dateYmd, startTime, endTime, selectedSite])

  const spotfinderSlots: SpotfinderSlot[] = useMemo(() => {
    if (!dataset || !spotOpen) return []
    const site = dataset.sites.find((s) => s.siteId === spotSiteId) ?? null
    return findSpotfinderSlots({
      weekStartYmd,
      durationMinutes: spotDuration,
      crewSize: spotCrewSize,
      address: site?.address ?? null,
      staffList: dataset.staff,
      existingVisits: dataset.visits,
      approvedTimeOffByUid: dataset.approvedTimeOffByUid,
      maxResults: 10,
    })
  }, [dataset, spotOpen, weekStartYmd, spotDuration, spotCrewSize, spotSiteId])

  const defaultNotifyFor = (status: 'draft' | 'published', targetYmd: string) => {
    if (status !== 'published') return false
    const in14Days = addCalendarDays(todayYmd, 14)
    return targetYmd >= todayYmd && targetYmd <= in14Days
  }

  const openNewVisit = (prefill?: { dateYmd?: string; uid?: string; startTime?: string; endTime?: string; staffUids?: string[]; siteId?: string }) => {
    const nextDate = prefill?.dateYmd ?? weekStartYmd
    const nextSite = prefill?.siteId ?? dataset?.sites[0]?.siteId ?? ''
    setEditingVisit(null)
    setSiteId(nextSite)
    setDateYmd(nextDate)
    setStartTime(prefill?.startTime ?? '09:00')
    setEndTime(prefill?.endTime ?? '11:00')
    setVisitStatus('draft')
    setAssignedUids(prefill?.staffUids ?? (prefill?.uid ? [prefill.uid] : []))
    setCadence('none')
    setEditScope('this_visit')
    setNotes('')
    setOverrideReason('')
    setNoAutoShift(false)
    setLatestEndTime('')
    setNotifyCleaners(false)
    setFormError(null)
    setComposerOpen(true)
  }

  const openEditVisit = (v: PlannerVisitView) => {
    const st: 'draft' | 'published' = v.status === 'published' ? 'published' : 'draft'
    setEditingVisit(v)
    setSiteId(v.siteId)
    setDateYmd(v.dateYmd)
    setStartTime(v.startTime)
    setEndTime(v.endTime)
    setVisitStatus(st)
    setAssignedUids(v.assignedUids)
    setCadence('none')
    setEditScope('this_visit')
    setNotes(v.notes ?? '')
    setOverrideReason(v.overrideReason ?? '')
    setNoAutoShift(v.noAutoShift === true)
    setLatestEndTime(v.latestEndTime ?? '')
    setNotifyCleaners(defaultNotifyFor(st, v.dateYmd))
    setFormError(null)
    setComposerOpen(true)
  }

  const toggleStaff = (uid: string) => {
    setAssignedUids((prev) => (prev.includes(uid) ? prev.filter((u) => u !== uid) : [...prev, uid]))
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || validation.hardBlocks.length > 0) return
    if (validation.warnings.length > 0 && !overrideReason.trim()) {
      setFormError(t('planner.overrideRequired'))
      return
    }
    const site = selectedSite
    const resolvedSiteId = site?.siteId ?? editingVisit?.siteId ?? ''
    const resolvedClientId = site?.clientId ?? editingVisit?.clientId ?? ''
    const resolvedClientName = site?.clientName ?? editingVisit?.clientName ?? ''
    const resolvedSiteName = site?.siteName ?? editingVisit?.siteName ?? ''
    if (!resolvedSiteId) {
      setFormError(t('planner.siteRequired'))
      return
    }

    setSaving(true)
    setFormError(null)
    setToast(null)
    try {
      if (!editingVisit && cadence !== 'none') {
        const res = await createRecurringSeries({
          clientId: resolvedClientId,
          siteId: resolvedSiteId,
          clientName: resolvedClientName,
          siteName: resolvedSiteName,
          address: site?.address ?? null,
          cadence,
          startDateYmd: dateYmd,
          startTime,
          endTime,
          status: visitStatus,
          assignedUids,
          notes: notes.trim() || null,
          overrideReason: overrideReason.trim() || null,
          noAutoShift,
          latestEndTime: latestEndTime.trim() || null,
        })
        setToast(
          t('planner.seriesCreated', {
            created: res.createdVisitIds.length,
            skipped: res.skippedDates.length,
          }),
        )
      } else if (editingVisit?.seriesId && editScope !== 'this_visit') {
        const res = await updateRecurringSeries({
          seriesId: editingVisit.seriesId,
          visitId: editingVisit.id,
          fromDateYmd: editingVisit.dateYmd,
          scope: editScope,
          startTime,
          endTime,
          assignedUids,
          status: visitStatus,
          notes: notes.trim() || null,
          notifyCleaners,
        })
        setToast(t('planner.seriesUpdated', { count: res.updatedCount }))
      } else {
        await saveNativeVisit({
          ...(editingVisit ? { visitId: editingVisit.id } : {}),
          clientId: resolvedClientId,
          siteId: resolvedSiteId,
          clientName: resolvedClientName,
          siteName: resolvedSiteName,
          address: site?.address ?? editingVisit?.address ?? null,
          dateYmd,
          startTime,
          endTime,
          status: visitStatus,
          assignedUids,
          seriesId: editingVisit?.seriesId ?? null,
          notes: notes.trim() || null,
          overrideReason: overrideReason.trim() || null,
          noAutoShift,
          latestEndTime: latestEndTime.trim() || null,
          notifyCleaners,
        })
        setToast(t('planner.visitSaved'))
      }
      setComposerOpen(false)
      await reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('planner.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleCancelVisit = async () => {
    if (!editingVisit || saving) return
    setSaving(true)
    setFormError(null)
    try {
      await cancelNativeVisit({
        visitId: editingVisit.id,
        reason: overrideReason.trim() || null,
        notifyCleaners,
      })
      setComposerOpen(false)
      setToast(t('planner.visitCancelled'))
      await reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('planner.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleWriteThroughModeChange = async (mode: WriteThroughMode) => {
    if (!isOwner || wtBusy) return
    setWtBusy(true)
    setError(null)
    setToast(null)
    try {
      const res = await setWriteThroughMode(mode)
      setToast(
        res.forcedDryRun
          ? t('planner.writeThrough.forcedDryRunToast')
          : t('planner.writeThrough.modeUpdated', {
              mode: t(`planner.writeThrough.modes.${res.effectiveMode}`),
            }),
      )
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('planner.saveError'))
    } finally {
      setWtBusy(false)
    }
  }

  const handlePushToCamelo = async () => {
    if (!editingVisit || actionBusy) return
    setActionBusy(true)
    setFormError(null)
    setToast(null)
    try {
      const res = await pushVisitToCamelo(editingVisit.id)
      if (res.status === 'failed') {
        setFormError(res.lastError ?? t('planner.writeThrough.pushFailed'))
      } else if (res.status === 'dry_run') {
        setToast(t('planner.writeThrough.dryRunSuccess'))
        setComposerOpen(false)
      } else {
        setToast(t('planner.writeThrough.syncedSuccess'))
        setComposerOpen(false)
      }
      await reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('planner.writeThrough.pushFailed'))
    } finally {
      setActionBusy(false)
    }
  }

  const handleReleaseToOpenShifts = async () => {
    if (!editingVisit || actionBusy) return
    setActionBusy(true)
    setFormError(null)
    setToast(null)
    try {
      await releaseVisitToOpenShifts(editingVisit.id)
      setComposerOpen(false)
      setToast(t('planner.handoff.releasedToast'))
      await reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('planner.saveError'))
    } finally {
      setActionBusy(false)
    }
  }

  const unassignedVisits = useMemo(
    () => weekVisits.filter((v) => v.assignedUids.length === 0),
    [weekVisits],
  )

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
            <CalendarPlus className="h-6 w-6 text-slate-brand" aria-hidden="true" />
            {t('planner.title')}
          </h1>
          <p className="mt-1 font-body text-base text-text-muted">{t('planner.subtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSpotSiteId(dataset?.sites[0]?.siteId ?? '')
              setSpotOpen(true)
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Sparkles className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            {t('planner.spotfinderButton')}
          </button>
          <button
            type="button"
            onClick={() => openNewVisit()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t('planner.newVisitButton')}
          </button>
        </div>
      </div>

      {/* Week navigation + Status filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-sand bg-white p-3 shadow-soft">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAnchorYmd((d) => addCalendarDays(d, -7))}
            aria-label={t('planner.prevWeek')}
            className="inline-flex min-h-[48px] items-center gap-1 rounded border border-sand bg-warm-white px-3 py-2 font-body text-base text-charcoal hover:bg-cream"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            {t('planner.prevWeek')}
          </button>
          <button
            type="button"
            onClick={() => setAnchorYmd(todayTorontoYmd())}
            className="min-h-[48px] rounded bg-slate-pale px-4 py-2 font-body text-base font-semibold text-slate-dark hover:bg-cream"
          >
            {t('planner.thisWeek')}
          </button>
          <button
            type="button"
            onClick={() => setAnchorYmd((d) => addCalendarDays(d, 7))}
            aria-label={t('planner.nextWeek')}
            className="inline-flex min-h-[48px] items-center gap-1 rounded border border-sand bg-warm-white px-3 py-2 font-body text-base text-charcoal hover:bg-cream"
          >
            {t('planner.nextWeek')}
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="ml-2 font-body text-base font-semibold text-charcoal">
            {weekStartYmd} – {weekEndYmd}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'published', 'draft'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`min-h-[48px] rounded px-3.5 py-2 font-body text-base font-medium ${
                statusFilter === f
                  ? 'bg-slate-pale text-slate-dark'
                  : 'border border-sand bg-white text-text-muted hover:text-charcoal'
              }`}
            >
              {t(`planner.filter.${f}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Active Late-Clean Shift Cascades (P3-E62: Undo timers, Proposed previews & Escalations) */}
      {dataset && (dataset.cascades?.length ?? 0) > 0 && (
        <section
          aria-label={t('planner.cascade.sectionTitle')}
          className="space-y-3 rounded border-2 border-amber-400 bg-amber-50/70 p-4"
        >
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-charcoal">
            <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
            {t('planner.cascade.sectionTitle')} ({dataset.cascades.length})
          </h2>
          <div className="space-y-2.5">
            {dataset.cascades.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-2 rounded border border-sand bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-body text-xs font-bold text-amber-950 uppercase">
                      {t(`planner.cascade.statuses.${c.status}`)}
                    </span>
                    <span className="font-body text-base font-semibold text-charcoal">
                      {c.sourceSiteName} ({c.dateYmd})
                    </span>
                  </div>
                  {c.affectedVisits.length > 0 && (
                    <ul className="space-y-0.5 font-body text-base text-text-muted">
                      {c.affectedVisits.map((av) => (
                        <li key={av.visitId}>
                          {av.siteName}: {av.previousStartTime}–{av.previousEndTime} →{' '}
                          <strong className="text-charcoal">
                            {av.newStartTime}–{av.newEndTime}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.blockedVisits.length > 0 && (
                    <ul className="space-y-0.5 font-body text-base text-red-800">
                      {c.blockedVisits.map((bv) => (
                        <li key={bv.visitId}>
                          {bv.siteName}: {bv.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {c.status === 'pending_undo' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true)
                        try {
                          await undoShiftCascade(c.id)
                          setToast(t('planner.cascade.undoneToast'))
                          await reload()
                        } catch (err) {
                          setError(err instanceof Error ? err.message : t('planner.saveError'))
                        } finally {
                          setActionBusy(false)
                        }
                      }}
                      className="min-h-[48px] rounded border border-red-300 bg-red-50 px-4 py-2 font-body text-base font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                    >
                      {t('planner.cascade.undoButton')}
                    </button>
                  )}
                  {(c.status === 'proposed' || (c.status === 'escalated' && c.affectedVisits.length > 0)) && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true)
                        try {
                          await approveShiftCascade(c.id)
                          setToast(t('planner.cascade.approvedToast'))
                          await reload()
                        } catch (err) {
                          setError(err instanceof Error ? err.message : t('planner.saveError'))
                        } finally {
                          setActionBusy(false)
                        }
                      }}
                      className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-semibold text-white hover:bg-slate-dark disabled:opacity-50"
                    >
                      {t('planner.cascade.approveButton')}
                    </button>
                  )}
                  {c.status !== 'pending_undo' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true)
                        try {
                          await dismissShiftCascade(c.id)
                          setToast(t('planner.cascade.dismissedToast'))
                          await reload()
                        } catch (err) {
                          setError(err instanceof Error ? err.message : t('planner.saveError'))
                        } finally {
                          setActionBusy(false)
                        }
                      }}
                      className="min-h-[48px] rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream disabled:opacity-50"
                    >
                      {t('planner.cascade.dismissButton')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Camelo Write-Through Mode Control (P3-E61: Owner-only toggle, forced dry_run on dev) */}
      {dataset && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-sand bg-warm-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <CloudUpload className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            <span className="font-body text-base font-semibold text-charcoal">
              {t('planner.writeThrough.label')}
            </span>
            <span
              className={`rounded px-2.5 py-0.5 font-body text-sm font-semibold ${
                dataset.effectiveWriteThroughMode === 'live'
                  ? 'bg-emerald-100 text-emerald-900'
                  : dataset.effectiveWriteThroughMode === 'dry_run'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-cream text-text-muted'
              }`}
            >
              {t(`planner.writeThrough.modes.${dataset.effectiveWriteThroughMode}`)}
            </span>
            {dataset.forcedDryRun && (
              <span className="font-body text-sm font-medium text-amber-900">
                {t('planner.writeThrough.devGuardNotice')}
              </span>
            )}
          </div>

          {isOwner ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('planner.writeThrough.label')}>
              {WRITE_THROUGH_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={wtBusy}
                  onClick={() => void handleWriteThroughModeChange(m)}
                  className={`min-h-[48px] rounded px-3.5 py-2 font-body text-sm font-semibold transition-colors disabled:opacity-50 ${
                    dataset.writeThroughMode === m
                      ? 'bg-slate-brand text-white'
                      : 'border border-sand bg-white text-charcoal hover:bg-cream'
                  }`}
                >
                  {t(`planner.writeThrough.modes.${m}`)}
                </button>
              ))}
            </div>
          ) : (
            <span className="font-body text-sm text-text-muted">
              {t('planner.writeThrough.ownerOnlyHint')}
            </span>
          )}
        </div>
      )}

      {agreementBanner && (
        <div role="status" className="rounded border border-slate-brand/40 bg-slate-pale/60 p-4 font-body text-base text-slate-dark">
          {agreementBanner}
        </div>
      )}

      {toast && (
        <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-4 font-body text-base text-emerald-900">
          {toast}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {loading || !dataset ? (
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-text-muted">
          <Spinner className="size-8 text-slate-brand" />
          <p className="font-body text-base">{t('ops.common.loading')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-sand bg-white shadow-soft">
          <table className="w-full min-w-[820px] border-collapse text-left font-body text-base">
            <thead className="border-b border-sand bg-cream">
              <tr>
                <th className="w-44 border-r border-sand px-4 py-3 font-semibold text-charcoal">
                  {t('planner.colStaff')}
                </th>
                {visibleDays.map((ymd) => (
                  <th
                    key={ymd}
                    className={`border-r border-sand px-3 py-3 font-semibold last:border-r-0 ${
                      ymd === todayYmd ? 'bg-slate-pale/60 text-slate-dark' : 'text-charcoal'
                    }`}
                  >
                    {formatDayShort(ymd, activeLang)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sand">
              {/* Unassigned row */}
              {unassignedVisits.length > 0 && (
                <tr className="bg-amber-50/30">
                  <td className="border-r border-sand px-4 py-3 font-semibold text-amber-900">
                    {t('planner.unassignedRow')}
                  </td>
                  {visibleDays.map((ymd) => {
                    const cellVisits = unassignedVisits.filter((v) => v.dateYmd === ymd)
                    return (
                      <td key={ymd} className="border-r border-sand p-2 align-top last:border-r-0">
                        <div className="space-y-1.5">
                          {cellVisits.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => openEditVisit(v)}
                              className="w-full rounded border border-amber-300 bg-amber-50 p-2 text-left text-sm hover:bg-amber-100"
                            >
                              <div className="font-semibold text-charcoal">
                                {v.startTime}–{v.endTime}
                              </div>
                              <div className="truncate text-charcoal">{v.siteName}</div>
                            </button>
                          ))}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              )}

              {/* Cleaner rows */}
              {dataset.staff.map((member) => (
                <tr key={member.uid}>
                  <td className="border-r border-sand px-4 py-3 align-top font-semibold text-charcoal">
                    {member.name}
                  </td>
                  {visibleDays.map((ymd) => {
                    const cellVisits = weekVisits.filter(
                      (v) => v.dateYmd === ymd && v.assignedUids.includes(member.uid),
                    )
                    return (
                      <td key={ymd} className="border-r border-sand p-2 align-top last:border-r-0">
                        <div className="space-y-1.5">
                          {cellVisits.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => openEditVisit(v)}
                              className={`w-full rounded border p-2 text-left text-sm transition-colors ${
                                v.status === 'published'
                                  ? 'border-slate-brand/40 bg-slate-pale/60 hover:bg-slate-pale'
                                  : 'border-dashed border-sand bg-cream/70 hover:bg-cream'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-semibold text-charcoal">
                                <span>
                                  {v.startTime}–{v.endTime}
                                </span>
                                {v.seriesId && (
                                  <Repeat className="h-3.5 w-3.5 shrink-0 text-slate-brand" aria-hidden="true" />
                                )}
                              </div>
                              <div className="truncate font-medium text-charcoal">{v.siteName}</div>
                              {(v.handoffRequestedBy || v.cameloSync) && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {v.handoffRequestedBy && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-950">
                                      {t('planner.handoff.badge')}
                                    </span>
                                  )}
                                  {v.cameloSync && v.cameloSync.status !== 'not_synced' && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                                        v.cameloSync.status === 'synced'
                                          ? 'bg-emerald-100 text-emerald-900'
                                          : v.cameloSync.status === 'failed'
                                            ? 'bg-red-100 text-red-900'
                                            : 'bg-amber-100 text-amber-900'
                                      }`}
                                    >
                                      {t(`planner.writeThrough.syncStatus.${v.cameloSync.status}`)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => openNewVisit({ dateYmd: ymd, uid: member.uid })}
                            aria-label={t('planner.addVisitCellAria', { name: member.name, date: ymd })}
                            className="flex min-h-[36px] w-full items-center justify-center rounded border border-transparent text-xs text-text-muted hover:border-sand hover:bg-warm-white hover:text-charcoal"
                          >
                            +
                          </button>
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Visit / Series Composer Dialog */}
      <AdminDialog
        open={composerOpen}
        onClose={() => !saving && setComposerOpen(false)}
        labelledBy="planner-composer-title"
        overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4"
        panelClassName="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-sand bg-white p-6 shadow-xl"
      >
        <h2 id="planner-composer-title" className="font-display text-2xl font-bold text-charcoal">
          {editingVisit ? t('planner.editVisitTitle') : t('planner.newVisitTitle')}
        </h2>

        <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          {formError && (
            <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-800">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="pl-site" className="block font-body text-base font-medium text-charcoal">
              {t('planner.siteLabel')}
            </label>
            <select
              id="pl-site"
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
            >
              <option value="">{t('planner.selectSitePlaceholder')}</option>
              {(dataset?.sites ?? []).map((s) => (
                <option key={s.siteId} value={s.siteId}>
                  {s.siteName} — {s.clientName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pl-date" className="block font-body text-base font-medium text-charcoal">
                {t('planner.dateLabel')}
              </label>
              <input
                id="pl-date"
                type="date"
                required
                value={dateYmd}
                onChange={(e) => {
                  setDateYmd(e.target.value)
                  setNotifyCleaners(defaultNotifyFor(visitStatus, e.target.value))
                }}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
              />
            </div>
            <div>
              <label htmlFor="pl-start" className="block font-body text-base font-medium text-charcoal">
                {t('planner.startLabel')}
              </label>
              <input
                id="pl-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
              />
            </div>
            <div>
              <label htmlFor="pl-end" className="block font-body text-base font-medium text-charcoal">
                {t('planner.endLabel')}
              </label>
              <input
                id="pl-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
              />
            </div>
          </div>

          {/* P3-E62: Client hard deadline & auto-shift lock */}
          <div className="grid gap-3 rounded border border-sand bg-warm-white p-3 sm:grid-cols-2">
            <label className="flex min-h-[48px] items-center gap-3 font-body text-base font-medium text-charcoal">
              <input
                type="checkbox"
                checked={noAutoShift}
                onChange={(e) => setNoAutoShift(e.target.checked)}
                className="h-5 w-5 rounded border-sand text-slate-brand focus:ring-slate-brand"
              />
              {t('planner.cascade.noAutoShiftLabel')}
            </label>
            <div>
              <label htmlFor="pl-latest-end" className="block font-body text-base font-medium text-charcoal">
                {t('planner.cascade.latestEndLabel')}
              </label>
              <input
                id="pl-latest-end"
                type="time"
                value={latestEndTime}
                onChange={(e) => setLatestEndTime(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pl-status" className="block font-body text-base font-medium text-charcoal">
                {t('planner.statusLabel')}
              </label>
              <select
                id="pl-status"
                value={visitStatus}
                onChange={(e) => {
                  const next = e.target.value === 'published' ? 'published' : 'draft'
                  setVisitStatus(next)
                  setNotifyCleaners(defaultNotifyFor(next, dateYmd))
                }}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
              >
                <option value="draft">{t('planner.filter.draft')}</option>
                <option value="published">{t('planner.filter.published')}</option>
              </select>
            </div>

            {!editingVisit ? (
              <div>
                <label htmlFor="pl-cadence" className="block font-body text-base font-medium text-charcoal">
                  {t('planner.recurrenceLabel')}
                </label>
                <select
                  id="pl-cadence"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as 'none' | SeriesCadence)}
                  className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
                >
                  <option value="none">{t('planner.cadence.none')}</option>
                  <option value="weekly">{t('planner.cadence.weekly')}</option>
                  <option value="biweekly">{t('planner.cadence.biweekly')}</option>
                  <option value="every_4_weeks">{t('planner.cadence.every_4_weeks')}</option>
                </select>
              </div>
            ) : editingVisit.seriesId ? (
              <div>
                <label htmlFor="pl-scope" className="block font-body text-base font-medium text-charcoal">
                  {t('planner.editScopeLabel')}
                </label>
                <select
                  id="pl-scope"
                  value={editScope}
                  onChange={(e) => setEditScope(e.target.value as SeriesEditScope)}
                  className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal"
                >
                  <option value="this_visit">{t('planner.scope.this_visit')}</option>
                  <option value="this_and_following">{t('planner.scope.this_and_following')}</option>
                  <option value="whole_series">{t('planner.scope.whole_series')}</option>
                </select>
              </div>
            ) : null}
          </div>

          {/* Multi-cleaner selector */}
          <fieldset className="rounded border border-sand bg-warm-white p-3">
            <legend className="px-1 font-body text-base font-semibold text-charcoal">
              {t('planner.assignCleanersLabel')}
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(dataset?.staff ?? []).map((member) => (
                <label
                  key={member.uid}
                  className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
                >
                  <input
                    type="checkbox"
                    checked={assignedUids.includes(member.uid)}
                    onChange={() => toggleStaff(member.uid)}
                    className="h-5 w-5 accent-slate-brand"
                  />
                  <span>{member.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Live validateAssignment() feedback */}
          {validation.hardBlocks.length > 0 && (
            <div role="alert" className="space-y-1.5 rounded border-2 border-red-400 bg-red-50 p-3 font-body text-base text-red-900">
              <p className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t('planner.hardBlocksHeading')}
              </p>
              <ul className="list-disc pl-6 text-sm">
                {validation.hardBlocks.map((b, i) => (
                  <li key={`${b.staffUid}-${b.code}-${i}`}>{b.message}</li>
                ))}
              </ul>
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div className="space-y-2 rounded border-2 border-amber-400 bg-amber-50 p-3 font-body text-base text-amber-950">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t('planner.warningsHeading')}
              </p>
              <ul className="list-disc pl-6 text-sm">
                {validation.warnings.map((w, i) => (
                  <li key={`${w.staffUid}-${w.code}-${i}`}>{w.message}</li>
                ))}
              </ul>
              <input
                type="text"
                maxLength={300}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={t('planner.overridePlaceholder')}
                aria-label={t('planner.overridePlaceholder')}
                className="min-h-[48px] w-full rounded border border-amber-400 bg-white px-3 font-body text-base text-charcoal"
              />
            </div>
          )}

          <div>
            <label htmlFor="pl-notes" className="block font-body text-base font-medium text-charcoal">
              {t('planner.notesLabel')}
            </label>
            <textarea
              id="pl-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
            />
          </div>

          {visitStatus === 'published' && assignedUids.length > 0 && (
            <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded border border-sand bg-cream/60 px-3 py-2 font-body text-base text-charcoal">
              <input
                type="checkbox"
                checked={notifyCleaners}
                onChange={(e) => setNotifyCleaners(e.target.checked)}
                className="h-5 w-5 accent-slate-brand"
              />
              <span>{t('planner.notifyCleanersLabel')}</span>
            </label>
          )}

          {editingVisit?.handoffRequestedBy && (
            <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3 font-body text-base text-amber-950">
              <p className="font-semibold">{t('planner.handoff.requestedHeading')}</p>
              {editingVisit.handoffReason && (
                <p className="text-sm">{editingVisit.handoffReason}</p>
              )}
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleReleaseToOpenShifts()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
              >
                <UserMinus className="h-4 w-4" aria-hidden="true" />
                {t('planner.handoff.releaseButton')}
              </button>
            </div>
          )}

          {editingVisit && editingVisit.status === 'published' && dataset && dataset.effectiveWriteThroughMode !== 'off' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-sand bg-warm-white p-3 font-body text-base">
              <div className="space-y-0.5">
                <p className="font-semibold text-charcoal">
                  {t('planner.writeThrough.syncPanelTitle')}
                </p>
                <p className="text-sm text-text-muted">
                  {editingVisit.cameloSync
                    ? t(`planner.writeThrough.syncStatus.${editingVisit.cameloSync.status}`)
                    : t('planner.writeThrough.syncStatus.not_synced')}
                  {editingVisit.cameloSync?.lastError ? ` — ${editingVisit.cameloSync.lastError}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handlePushToCamelo()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded border border-slate-brand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand hover:bg-slate-pale disabled:opacity-50"
              >
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                {editingVisit.cameloSync?.status === 'failed'
                  ? t('planner.writeThrough.retryPushButton')
                  : t('planner.writeThrough.pushButton')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div>
              {editingVisit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCancelVisit()}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-red-300 bg-red-50 px-4 py-2 font-body text-base font-medium text-red-800 hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('planner.cancelVisitButton')}
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setComposerOpen(false)}
                className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal hover:bg-cream"
              >
                {t('planner.closeButton')}
              </button>
              <button
                type="submit"
                disabled={saving || validation.hardBlocks.length > 0}
                className="min-h-[48px] rounded bg-slate-brand px-5 py-2 font-body text-base font-semibold text-white hover:bg-slate-dark disabled:opacity-50"
              >
                {saving ? t('planner.savingButton') : t('planner.saveButton')}
              </button>
            </div>
          </div>
        </form>
      </AdminDialog>

      {/* "Fit it for me" Spotfinder Dialog */}
      <AdminDialog
        open={spotOpen}
        onClose={() => setSpotOpen(false)}
        labelledBy="planner-spotfinder-title"
        overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4"
        panelClassName="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-sand bg-white p-6 shadow-xl"
      >
        <h2 id="planner-spotfinder-title" className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
          <Sparkles className="h-6 w-6 text-slate-brand" aria-hidden="true" />
          {t('planner.spotfinderTitle')}
        </h2>
        <p className="mt-1 font-body text-base text-text-muted">{t('planner.spotfinderSubtitle')}</p>

        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="block font-body text-base font-medium text-charcoal">
                {t('planner.spotDurationLabel')}
              </span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {SPOTFINDER_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setSpotDuration(mins)}
                    className={`min-h-[48px] rounded px-3 py-1.5 font-body text-sm font-semibold ${
                      spotDuration === mins
                        ? 'bg-slate-brand text-white'
                        : 'border border-sand bg-white text-charcoal hover:bg-cream'
                    }`}
                  >
                    {mins / 60}h
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block font-body text-base font-medium text-charcoal">
                {t('planner.spotCrewLabel')}
              </span>
              <div className="mt-1 flex gap-2">
                {([1, 2] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSpotCrewSize(n)}
                    className={`min-h-[48px] flex-1 rounded px-3 py-1.5 font-body text-base font-semibold ${
                      spotCrewSize === n
                        ? 'bg-slate-brand text-white'
                        : 'border border-sand bg-white text-charcoal hover:bg-cream'
                    }`}
                  >
                    {t('planner.spotCrewOption', { count: n })}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {spotfinderSlots.length === 0 ? (
            <p className="rounded border border-sand bg-cream/60 p-4 font-body text-base text-text-muted">
              {t('planner.spotEmpty')}
            </p>
          ) : (
            <div className="space-y-2">
              {spotfinderSlots.map((slot, idx) => (
                <div
                  key={`${slot.dateYmd}-${slot.startTime}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-sand bg-warm-white p-3"
                >
                  <div>
                    <p className="font-body text-base font-semibold text-charcoal">
                      {formatDayShort(slot.dateYmd, activeLang)} · {slot.startTime}–{slot.endTime}
                    </p>
                    <p className="font-body text-sm text-text-muted">
                      {slot.staffNames.join(', ')}
                      {slot.warningCount > 0 ? ` · ${t('planner.spotWarnings', { count: slot.warningCount })}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSpotOpen(false)
                      openNewVisit({
                        dateYmd: slot.dateYmd,
                        startTime: slot.startTime,
                        endTime: slot.endTime,
                        staffUids: slot.staffUids,
                        siteId: spotSiteId || dataset?.sites[0]?.siteId,
                      })
                    }}
                    className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark"
                  >
                    {t('planner.useSlotButton')}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSpotOpen(false)}
              className="min-h-[48px] rounded border border-sand bg-white px-5 py-2 font-body text-base text-charcoal hover:bg-cream"
            >
              {t('planner.closeButton')}
            </button>
          </div>
        </div>
      </AdminDialog>
    </div>
  )
}
