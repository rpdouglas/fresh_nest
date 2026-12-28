import {
  deriveVisitClockState,
  evaluateGeofence,
  GEOFENCE_RADIUS_METERS,
  type CleanerShiftCard,
  type GeoCoords,
  type TimeEventType,
  type VisitPhotoCategory,
} from '@freshnest/shared'
import {
  ArrowLeft,
  Camera,
  Clock,
  Coffee,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Users,
  WifiOff,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import Spinner from '../components/Spinner'
import { isFirebaseConfigured } from '../lib/firebase'
import {
  fetchVisitPhotosForVisit,
  reportVisitRunningLate,
  requestShiftHandoff,
  submitTimeEvent,
  uploadVisitPhoto,
  type UploadedVisitPhotoView,
} from './cleanerApi'
import {
  enqueueTimeEvent,
  enqueueVisitPhoto,
  type QueuedTimeEvent,
  type QueuedVisitPhoto,
} from './offlineQueue'
import { stripExifAndCompressPhoto } from './photoCapture'
import { useStaffProfile } from './StaffProfileContext'

export interface JobDetailPageProps {
  shifts: CleanerShiftCard[]
  pendingPhotos: QueuedVisitPhoto[]
  onDataChanged: () => Promise<void>
}

interface PendingGeofencePrompt {
  eventType: TimeEventType
  coords: GeoCoords | null
  distanceM: number | null
}

function readDeviceGps(): Promise<GeoCoords | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 30_000 },
    )
  })
}

function makeClientId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}_${rand}`
}

export default function JobDetailPage({
  shifts,
  pendingPhotos,
  onDataChanged,
}: JobDetailPageProps) {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const { staffProfile, isDevMock } = useStaffProfile()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  const visitKey = id ? decodeURIComponent(id) : ''
  const shift = useMemo(() => shifts.find((s) => s.visitKey === visitKey) ?? null, [shifts, visitKey])

  const [accessRevealed, setAccessRevealed] = useState(false)
  const [clockBusy, setClockBusy] = useState(false)
  const [clockFeedback, setClockFeedback] = useState<string | null>(null)
  const [geoPrompt, setGeoPrompt] = useState<PendingGeofencePrompt | null>(null)
  const [selectedReasonKey, setSelectedReasonKey] = useState<'gpsDrift' | 'parkedDownRoad' | 'other'>('gpsDrift')
  const [customReason, setCustomReason] = useState('')

  // Photos state
  const [photoCategory, setPhotoCategory] = useState<VisitPhotoCategory>('before')
  const [photoCaption, setPhotoCaption] = useState('')
  const [uploadedPhotos, setUploadedPhotos] = useState<UploadedVisitPhotoView[]>([])
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [photoFeedback, setPhotoFeedback] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // P3-E61 (W2-8): Shift hand-off state (native visits only)
  const [handoffReason, setHandoffReason] = useState('')
  const [handoffBusy, setHandoffBusy] = useState(false)
  const [handoffSent, setHandoffSent] = useState(false)
  const [handoffError, setHandoffError] = useState<string | null>(null)
  const [lateBusy, setLateBusy] = useState(false)
  const [lateFeedback, setLateFeedback] = useState<string | null>(null)

  const queuedForVisit = useMemo(
    () => pendingPhotos.filter((p) => p.visitKey === visitKey),
    [pendingPhotos, visitKey],
  )

  // Local preview URLs for offline queued photo blobs
  const [queuedPreviews, setQueuedPreviews] = useState<Record<string, string>>({})
  useEffect(() => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
    const next: Record<string, string> = {}
    for (const q of queuedForVisit) {
      next[q.photoId] = URL.createObjectURL(q.blob)
    }
    setQueuedPreviews(next)
    return () => {
      for (const url of Object.values(next)) URL.revokeObjectURL(url)
    }
  }, [queuedForVisit])

  const loadUploadedPhotos = useCallback(async () => {
    if (!visitKey || !staffProfile?.id || isDevMock || !isFirebaseConfigured) return
    try {
      const list = await fetchVisitPhotosForVisit(visitKey, staffProfile.id)
      setUploadedPhotos(list)
    } catch {
      // Offline: queued photos still display
    }
  }, [visitKey, staffProfile?.id, isDevMock])

  useEffect(() => {
    void loadUploadedPhotos()
  }, [loadUploadedPhotos])

  if (!shift) {
    return (
      <div className="space-y-4">
        <Link
          to="/me/week"
          className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          {t('cleanerJob.backToWeek')}
        </Link>
        <div className="rounded border border-sand bg-white p-6 font-body text-base text-text-muted">
          {t('cleanerJob.notFound')}
        </div>
      </div>
    )
  }

  const clockState = deriveVisitClockState(shift.events)
  const staffUid = staffProfile?.id ?? 'unknown'
  const staffName = staffProfile
    ? `${staffProfile.firstName ?? ''} ${staffProfile.lastName ?? ''}`.trim() ||
      staffProfile.email ||
      staffProfile.id
    : 'Staff'

  const commitTimeEvent = async (
    eventType: TimeEventType,
    coords: GeoCoords | null,
    geofenceReason: string | null,
  ) => {
    setClockBusy(true)
    setClockFeedback(null)
    const ev: QueuedTimeEvent = {
      clientEventId: makeClientId('ev'),
      uid: staffUid,
      visitKey: shift.visitKey,
      source: shift.source,
      eventType,
      deviceAtMs: Date.now(),
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      accuracyM: coords?.accuracyM ?? null,
      geofenceReason,
      siteId: shift.siteId,
      siteLat: shift.siteLat,
      siteLng: shift.siteLng,
    }

    try {
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false
      if (isOnline && isFirebaseConfigured && !isDevMock) {
        try {
          await submitTimeEvent(ev)
          setClockFeedback(t('cleanerJob.clockSaved'))
        } catch {
          await enqueueTimeEvent(ev)
          setClockFeedback(t('cleanerJob.clockQueuedOffline'))
        }
      } else {
        await enqueueTimeEvent(ev)
        setClockFeedback(t('cleanerJob.clockQueuedOffline'))
      }
      setGeoPrompt(null)
      setCustomReason('')
      await onDataChanged()
    } finally {
      setClockBusy(false)
    }
  }

  const handleClockTap = async (eventType: TimeEventType) => {
    if (clockBusy) return
    setClockBusy(true)
    setClockFeedback(null)
    try {
      const coords =
        eventType === 'arrive' || eventType === 'depart' ? await readDeviceGps() : null
      if (eventType === 'arrive' || eventType === 'depart') {
        const evalGeo = evaluateGeofence(
          coords,
          { lat: shift.siteLat, lng: shift.siteLng },
          GEOFENCE_RADIUS_METERS,
        )
        if (evalGeo.flagged) {
          setGeoPrompt({ eventType, coords, distanceM: evalGeo.distanceM })
          setSelectedReasonKey('gpsDrift')
          setCustomReason('')
          setClockBusy(false)
          return
        }
      }
      await commitTimeEvent(eventType, coords, null)
    } catch {
      setClockBusy(false)
    }
  }

  const handleConfirmGeoPrompt = () => {
    if (!geoPrompt || clockBusy) return
    const reasonText =
      selectedReasonKey === 'other'
        ? customReason.trim() || t('cleanerJob.geoReasonOther')
        : t(`cleanerJob.geoReasons.${selectedReasonKey}`)
    void commitTimeEvent(geoPrompt.eventType, geoPrompt.coords, reasonText)
  }

  const handlePhotoFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : []
    e.target.value = ''
    if (files.length === 0 || uploadingPhotos) return

    setUploadingPhotos(true)
    setPhotoFeedback(null)
    let uploaded = 0
    let queued = 0

    try {
      for (const file of files) {
        const compressed = await stripExifAndCompressPhoto(file)
        const item: QueuedVisitPhoto = {
          photoId: makeClientId('photo'),
          visitKey: shift.visitKey,
          uid: staffUid,
          staffName,
          category: photoCategory,
          caption: photoCaption.trim() || null,
          capturedAtMs: Date.now(),
          blob: compressed,
        }
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false
        if (isOnline && isFirebaseConfigured && !isDevMock) {
          try {
            const saved = await uploadVisitPhoto(item)
            setUploadedPhotos((prev) => [...prev, saved])
            uploaded++
          } catch {
            await enqueueVisitPhoto(item)
            queued++
          }
        } else {
          await enqueueVisitPhoto(item)
          queued++
        }
      }
      setPhotoCaption('')
      if (queued > 0 && uploaded > 0) {
        setPhotoFeedback(t('cleanerJob.photosMixed', { uploaded, queued }))
      } else if (queued > 0) {
        setPhotoFeedback(t('cleanerJob.photosQueued', { count: queued }))
      } else {
        setPhotoFeedback(t('cleanerJob.photosUploaded', { count: uploaded }))
      }
      await onDataChanged()
    } finally {
      setUploadingPhotos(false)
    }
  }

  const timeRange = new Intl.DateTimeFormat(activeLang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    hour: 'numeric',
    minute: '2-digit',
  })
  const mapsUrl = shift.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shift.address)}`
    : null

  return (
    <div className="space-y-5">
      <Link
        to="/me/week"
        className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        {t('cleanerJob.backToWeek')}
      </Link>

      {/* Visit Header */}
      <section className="rounded border border-sand bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-charcoal">{shift.siteName}</h2>
            <p className="mt-1 flex items-center gap-1.5 font-body text-base text-slate-dark">
              <Clock className="h-5 w-5 text-slate-brand" aria-hidden="true" />
              <span>
                {timeRange.format(new Date(shift.startAtMs))} – {timeRange.format(new Date(shift.endAtMs))}
              </span>
            </p>
          </div>
          <span className="rounded bg-slate-pale px-3 py-1 font-body text-sm font-semibold text-slate-dark">
            {t(`cleanerWeek.status.${clockState.status}`)}
          </span>
        </div>

        {shift.address && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-sand pt-3">
            <p className="flex items-start gap-2 font-body text-base text-charcoal">
              <MapPin className="mt-1 h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
              <span>{shift.address}</span>
            </p>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <Navigation className="h-5 w-5" aria-hidden="true" />
                {t('cleanerJob.navigate')}
              </a>
            )}
          </div>
        )}

        {shift.teammates.length > 0 && (
          <p className="mt-3 flex items-center gap-2 font-body text-base text-text-muted">
            <Users className="h-5 w-5 text-slate-brand" aria-hidden="true" />
            <span>{t('cleanerJob.teammates', { names: shift.teammates.join(', ') })}</span>
          </p>
        )}

        {shift.generalNotes && (
          <div className="mt-3 rounded border border-sand bg-cream/60 p-3 font-body text-base text-charcoal">
            <p className="font-semibold">{t('cleanerJob.siteNotes')}</p>
            <p className="mt-1 whitespace-pre-line">{shift.generalNotes}</p>
          </div>
        )}
      </section>

      {/* Restricted Access Notes (Today / Tomorrow only, masked behind 48px toggle) */}
      {shift.accessWindowOpen && shift.accessNotes && (
        <section className="rounded border border-sand bg-white p-5 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-display text-xl font-bold text-charcoal">
              <KeyRound className="h-5 w-5 text-slate-brand" aria-hidden="true" />
              {t('cleanerJob.accessTitle')}
            </h3>
            <button
              type="button"
              onClick={() => setAccessRevealed((prev) => !prev)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              {accessRevealed ? (
                <>
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                  {t('cleanerJob.hideAccess')}
                </>
              ) : (
                <>
                  <Eye className="h-5 w-5" aria-hidden="true" />
                  {t('cleanerJob.revealAccess')}
                </>
              )}
            </button>
          </div>

          {accessRevealed ? (
            <dl className="mt-4 space-y-2 rounded border border-sand bg-cream/60 p-4 font-body text-base text-charcoal">
              {shift.accessNotes.doorCode && (
                <div>
                  <dt className="text-sm font-semibold text-text-muted">{t('cleanerJob.doorCode')}</dt>
                  <dd className="font-semibold">{shift.accessNotes.doorCode}</dd>
                </div>
              )}
              {shift.accessNotes.alarmCode && (
                <div>
                  <dt className="text-sm font-semibold text-text-muted">{t('cleanerJob.alarmCode')}</dt>
                  <dd className="font-semibold">{shift.accessNotes.alarmCode}</dd>
                </div>
              )}
              {shift.accessNotes.lockboxNote && (
                <div>
                  <dt className="text-sm font-semibold text-text-muted">{t('cleanerJob.lockboxNote')}</dt>
                  <dd>{shift.accessNotes.lockboxNote}</dd>
                </div>
              )}
              {shift.accessNotes.keyLocation && (
                <div>
                  <dt className="text-sm font-semibold text-text-muted">{t('cleanerJob.keyLocation')}</dt>
                  <dd>{shift.accessNotes.keyLocation}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="mt-2 font-body text-base text-text-muted">{t('cleanerJob.accessMaskedHint')}</p>
          )}
        </section>
      )}

      {/* Time Clock Card */}
      <section className="rounded border border-sand bg-white p-5 shadow-soft">
        <h3 className="flex items-center gap-2 font-display text-xl font-bold text-charcoal">
          <Clock className="h-5 w-5 text-slate-brand" aria-hidden="true" />
          {t('cleanerJob.timeClockTitle')}
        </h3>

        {clockFeedback && (
          <div role="status" className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 font-body text-base text-emerald-900">
            {clockFeedback}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          {clockState.canClockIn && (
            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleClockTap('arrive')}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded bg-slate-brand px-5 py-3 font-body text-base font-semibold text-white shadow-soft hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
            >
              <LogIn className="h-5 w-5" aria-hidden="true" />
              {t('cleanerJob.clockIn')}
            </button>
          )}

          {clockState.canClockOut && (
            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleClockTap('depart')}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded bg-slate-brand px-5 py-3 font-body text-base font-semibold text-white shadow-soft hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              {t('cleanerJob.clockOut')}
            </button>
          )}

          {clockState.canMarkOnTheWay && (
            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleClockTap('on_the_way')}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded border border-sand bg-warm-white px-4 py-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
            >
              <Navigation className="h-5 w-5" aria-hidden="true" />
              {t('cleanerJob.onTheWay')}
            </button>
          )}

          {clockState.canStartBreak && (
            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleClockTap('break_start')}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded border border-sand bg-warm-white px-4 py-3 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
            >
              <Coffee className="h-5 w-5" aria-hidden="true" />
              {t('cleanerJob.startBreak')}
            </button>
          )}

          {clockState.canEndBreak && (
            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleClockTap('break_end')}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded border border-amber-400 bg-amber-50 px-4 py-3 font-body text-base font-semibold text-amber-950 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
            >
              <Coffee className="h-5 w-5" aria-hidden="true" />
              {t('cleanerJob.endBreak')}
            </button>
          )}
        </div>

        {/* P3-E62: Proactive 48px icon-first Running Late ETA prompt for native visits */}
        {shift.source === 'native' && clockState.canClockOut && (
          <div className="mt-4 rounded border border-sand bg-warm-white p-4">
            <div className="flex items-center gap-2 font-body text-base font-semibold text-charcoal">
              <Clock className="h-5 w-5 text-slate-brand" aria-hidden="true" />
              {t('cleanerJob.runningLate.title')}
            </div>
            <p className="mt-1 font-body text-base text-text-muted">
              {t('cleanerJob.runningLate.hint')}
            </p>
            {lateFeedback && (
              <p role="status" className="mt-2 font-body text-base font-medium text-emerald-900">
                {lateFeedback}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {([15, 30, 45] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  disabled={lateBusy}
                  onClick={async () => {
                    const nativeId = shift.visitKey.startsWith('native:')
                      ? shift.visitKey.slice('native:'.length)
                      : shift.visitKey
                    setLateBusy(true)
                    setLateFeedback(null)
                    try {
                      const res = await reportVisitRunningLate(nativeId, mins)
                      if (res.outcome === 'auto_apply') {
                        setLateFeedback(
                          t('cleanerJob.runningLate.shiftedFeedback', {
                            count: res.affectedVisits.length,
                          }),
                        )
                      } else if (res.outcome === 'proposed' || res.outcome === 'escalated') {
                        setLateFeedback(t('cleanerJob.runningLate.officeNotified'))
                      } else {
                        setLateFeedback(t('cleanerJob.runningLate.noImpact'))
                      }
                      await onDataChanged()
                    } catch {
                      setLateFeedback(t('cleanerJob.runningLate.error'))
                    } finally {
                      setLateBusy(false)
                    }
                  }}
                  className="inline-flex min-h-[48px] items-center justify-center rounded border border-sand bg-white px-4 py-2 font-body text-base font-semibold text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
                >
                  +{mins}m
                </button>
              ))}
              <button
                type="button"
                disabled={clockBusy}
                onClick={() => void handleClockTap('depart')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-semibold text-white hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                {t('cleanerJob.runningLate.doneButton')}
              </button>
            </div>
          </div>
        )}

        {/* Inline non-blocking flag-only geofence reason prompt */}
        {geoPrompt && (
          <div className="mt-4 space-y-3 rounded border-2 border-amber-400 bg-amber-50 p-4">
            <p className="font-body text-base font-semibold text-amber-950">
              {geoPrompt.distanceM != null
                ? t('cleanerJob.geoFarTitle', { meters: geoPrompt.distanceM })
                : t('cleanerJob.geoUnavailableTitle')}
            </p>
            <p className="font-body text-base text-charcoal">{t('cleanerJob.geoSubtitle')}</p>

            <div className="flex flex-wrap gap-2">
              {(['gpsDrift', 'parkedDownRoad', 'other'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedReasonKey(key)}
                  className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors ${
                    selectedReasonKey === key
                      ? 'bg-slate-brand text-white'
                      : 'border border-sand bg-white text-charcoal hover:bg-cream'
                  }`}
                >
                  {t(`cleanerJob.geoReasons.${key}`)}
                </button>
              ))}
            </div>

            {selectedReasonKey === 'other' && (
              <input
                type="text"
                maxLength={200}
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder={t('cleanerJob.geoOtherPlaceholder')}
                className="min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={clockBusy}
                onClick={handleConfirmGeoPrompt}
                className="min-h-[48px] rounded bg-slate-brand px-5 py-2.5 font-body text-base font-semibold text-white hover:bg-slate-dark disabled:opacity-50"
              >
                {geoPrompt.eventType === 'arrive'
                  ? t('cleanerJob.confirmClockIn')
                  : t('cleanerJob.confirmClockOut')}
              </button>
              <button
                type="button"
                onClick={() => setGeoPrompt(null)}
                className="min-h-[48px] rounded border border-sand bg-white px-4 py-2.5 font-body text-base text-charcoal hover:bg-cream"
              >
                {t('cleanerJob.cancel')}
              </button>
            </div>
          </div>
        )}

        {clockState.status === 'clocked_out' && (
          <p className="mt-3 font-body text-base text-text-muted">
            {t('cleanerJob.workedSummary', {
              worked: clockState.workedMinutes,
              breaks: clockState.breakMinutes,
            })}
          </p>
        )}
      </section>

      {/* Visit Photos Card (EXIF-stripped, no photo GPS) */}
      <section className="rounded border border-sand bg-white p-5 shadow-soft">
        <h3 className="flex items-center gap-2 font-display text-xl font-bold text-charcoal">
          <Camera className="h-5 w-5 text-slate-brand" aria-hidden="true" />
          {t('cleanerJob.photosTitle')}
        </h3>
        <p className="mt-1 font-body text-base text-text-muted">{t('cleanerJob.photosHint')}</p>

        <div className="mt-4 flex flex-wrap gap-2">
          {(['before', 'after', 'issue'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setPhotoCategory(cat)}
              className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors ${
                photoCategory === cat
                  ? 'bg-slate-pale font-semibold text-slate-dark'
                  : 'border border-sand bg-white text-charcoal hover:bg-cream'
              }`}
            >
              {t(`cleanerJob.photoCategories.${cat}`)}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-3">
          <input
            type="text"
            maxLength={160}
            value={photoCaption}
            onChange={(e) => setPhotoCaption(e.target.value)}
            placeholder={t('cleanerJob.photoCaptionPlaceholder')}
            className="min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handlePhotoFiles(e)}
            className="sr-only"
            aria-label={t('cleanerJob.addPhotoButton')}
          />

          <button
            type="button"
            disabled={uploadingPhotos}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-slate-brand px-5 py-3 font-body text-base font-medium text-white shadow-soft hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
          >
            {uploadingPhotos ? (
              <Spinner className="size-5 text-white" />
            ) : (
              <Camera className="h-5 w-5" aria-hidden="true" />
            )}
            <span>
              {uploadingPhotos ? t('cleanerJob.uploadingPhotos') : t('cleanerJob.addPhotoButton')}
            </span>
          </button>
        </div>

        {photoFeedback && (
          <div role="status" className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 font-body text-base text-emerald-900">
            {photoFeedback}
          </div>
        )}

        {(uploadedPhotos.length > 0 || queuedForVisit.length > 0) && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {queuedForVisit.map((q) => (
              <div key={q.photoId} className="overflow-hidden rounded border border-amber-300 bg-amber-50/40">
                {queuedPreviews[q.photoId] && (
                  <img
                    src={queuedPreviews[q.photoId]}
                    alt={q.caption || t(`cleanerJob.photoCategories.${q.category}`)}
                    className="h-32 w-full object-cover"
                  />
                )}
                <div className="p-2">
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-body text-xs font-semibold text-amber-900">
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('cleanerJob.photoQueuedBadge')}
                  </span>
                  <p className="mt-1 font-body text-sm font-medium text-charcoal">
                    {t(`cleanerJob.photoCategories.${q.category}`)}
                  </p>
                </div>
              </div>
            ))}

            {uploadedPhotos.map((p) => (
              <div key={p.photoId} className="overflow-hidden rounded border border-sand bg-warm-white">
                {p.downloadUrl && (
                  <img
                    src={p.downloadUrl}
                    alt={p.caption || t(`cleanerJob.photoCategories.${p.category}`)}
                    className="h-32 w-full object-cover"
                  />
                )}
                <div className="p-2">
                  <p className="font-body text-sm font-semibold text-charcoal">
                    {t(`cleanerJob.photoCategories.${p.category}`)}
                  </p>
                  {p.caption && <p className="truncate font-body text-xs text-text-muted">{p.caption}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shift Hand-Off Request (P3-E61 W2-8, native published visits) */}
      {shift.source === 'native' && shift.visitKey.startsWith('native:') && (
        <section className="rounded border border-sand bg-white p-5 shadow-soft">
          <h3 className="font-display text-xl font-bold text-charcoal">
            {t('cleanerJob.handoff.title')}
          </h3>
          <p className="mt-1 font-body text-base text-text-muted">
            {t('cleanerJob.handoff.hint')}
          </p>

          {handoffSent ? (
            <div role="status" className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 font-body text-base text-emerald-900">
              {t('cleanerJob.handoff.sentSuccess')}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <input
                type="text"
                maxLength={240}
                value={handoffReason}
                onChange={(e) => setHandoffReason(e.target.value)}
                placeholder={t('cleanerJob.handoff.reasonPlaceholder')}
                aria-label={t('cleanerJob.handoff.reasonPlaceholder')}
                className="min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
              {handoffError && (
                <p role="alert" className="font-body text-base text-red-700">
                  {handoffError}
                </p>
              )}
              <button
                type="button"
                disabled={handoffBusy}
                onClick={async () => {
                  const nativeId = shift.visitKey.slice('native:'.length)
                  if (!nativeId || handoffBusy) return
                  setHandoffBusy(true)
                  setHandoffError(null)
                  try {
                    await requestShiftHandoff(nativeId, handoffReason.trim() || null)
                    setHandoffSent(true)
                  } catch (err) {
                    setHandoffError(
                      err instanceof Error ? err.message : t('cleanerJob.handoff.error'),
                    )
                  } finally {
                    setHandoffBusy(false)
                  }
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded border border-slate-brand bg-white px-5 py-2.5 font-body text-base font-semibold text-slate-brand hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
              >
                {handoffBusy
                  ? t('cleanerJob.handoff.sendingButton')
                  : t('cleanerJob.handoff.requestButton')}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
