import {
  addCalendarDays,
  weekBoundsMondayToSunday,
  type CleanerShiftCard,
  type CleanerWeekResponse,
  type TimeEventRecord,
} from '@freshnest/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { isFirebaseConfigured } from '../lib/firebase'
import { fetchMyCleanerWeek, flushCleanerOfflineQueue } from './cleanerApi'
import {
  getPendingSyncCounts,
  listPendingTimeEvents,
  listPendingVisitPhotos,
  loadCachedWeek,
  requestPersistentStorage,
  saveCachedWeek,
  type QueuedTimeEvent,
  type QueuedVisitPhoto,
} from './offlineQueue'
import { useStaffProfile } from './StaffProfileContext'

function todayTorontoYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function useCleanerWeek() {
  const { staffProfile, isDevMock } = useStaffProfile()
  const staffUid = staffProfile?.id ?? null

  const [anchorYmd, setAnchorYmd] = useState<string>(() => todayTorontoYmd())
  const [weekData, setWeekData] = useState<CleanerWeekResponse | null>(null)
  const [pendingEvents, setPendingEvents] = useState<QueuedTimeEvent[]>([])
  const [pendingPhotos, setPendingPhotos] = useState<QueuedVisitPhoto[]>([])
  const [pendingSyncCount, setPendingSyncCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [fromCache, setFromCache] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshQueueState = useCallback(async () => {
    if (!staffUid) return
    const [events, photos, counts] = await Promise.all([
      listPendingTimeEvents(staffUid),
      listPendingVisitPhotos(staffUid),
      getPendingSyncCounts(staffUid),
    ])
    setPendingEvents(events)
    setPendingPhotos(photos)
    setPendingSyncCount(counts.total)
  }, [staffUid])

  const loadWeek = useCallback(
    async (targetAnchor: string) => {
      if (!staffUid) return
      const bounds = weekBoundsMondayToSunday(targetAnchor)
      const todayYmd = todayTorontoYmd()

      if (isDevMock || !isFirebaseConfigured) {
        setWeekData({
          weekStartYmd: bounds.weekStartYmd,
          weekEndYmd: bounds.weekEndYmd,
          todayYmd,
          tomorrowYmd: addCalendarDays(todayYmd, 1),
          linkedToCamelo: false,
          cameloError: null,
          shifts: [],
        })
        setFromCache(false)
        setLoading(false)
        return
      }

      setLoading(true)
      setError(null)
      try {
        const res = await fetchMyCleanerWeek(targetAnchor)
        setWeekData(res)
        setFromCache(false)
        await saveCachedWeek(staffUid, res)
      } catch (err) {
        const cached = await loadCachedWeek(staffUid, bounds.weekStartYmd)
        if (cached) {
          setWeekData(cached.data)
          setFromCache(true)
        } else {
          setError(err instanceof Error ? err.message : 'Could not load your schedule.')
        }
      } finally {
        setLoading(false)
        await refreshQueueState()
      }
    },
    [staffUid, isDevMock, refreshQueueState],
  )

  const syncNow = useCallback(async () => {
    if (!staffUid || isDevMock || !isFirebaseConfigured || syncing) return
    setSyncing(true)
    try {
      const res = await flushCleanerOfflineQueue(staffUid)
      await refreshQueueState()
      if (res.syncedEvents > 0 || res.syncedPhotos > 0) {
        await loadWeek(anchorYmd)
      }
    } finally {
      setSyncing(false)
    }
  }, [staffUid, isDevMock, syncing, refreshQueueState, loadWeek, anchorYmd])

  useEffect(() => {
    void requestPersistentStorage()
  }, [])

  useEffect(() => {
    void loadWeek(anchorYmd)
  }, [anchorYmd, loadWeek])

  // Auto-flush offline queue on reconnect
  useEffect(() => {
    if (!staffUid || isDevMock || !isFirebaseConfigured) return
    void syncNow()
    const onOnline = () => {
      void syncNow()
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [staffUid, isDevMock, syncNow])

  // Merge locally queued offline timeEvents & photos into shift cards for instant UI feedback
  const shifts: CleanerShiftCard[] = useMemo(() => {
    if (!weekData) return []
    return weekData.shifts.map((shift) => {
      const existingIds = new Set(shift.events.map((e) => e.clientEventId))
      const extraEvents: TimeEventRecord[] = pendingEvents
        .filter((pe) => pe.visitKey === shift.visitKey && !existingIds.has(pe.clientEventId))
        .map((pe) => ({
          id: `${pe.uid}_${pe.clientEventId}`,
          uid: pe.uid,
          visitKey: pe.visitKey,
          source: pe.source,
          eventType: pe.eventType,
          clientEventId: pe.clientEventId,
          deviceAtMs: pe.deviceAtMs,
          serverAtMs: pe.deviceAtMs,
          lat: pe.lat,
          lng: pe.lng,
          accuracyM: pe.accuracyM,
          geofenceDistanceM: null,
          geofenceFlagged: Boolean(pe.geofenceReason),
          geofenceReason: pe.geofenceReason,
          siteId: pe.siteId,
        }))

      const queuedPhotoCount = pendingPhotos.filter((p) => p.visitKey === shift.visitKey).length
      if (extraEvents.length === 0 && queuedPhotoCount === 0) return shift
      return {
        ...shift,
        events: [...shift.events, ...extraEvents].sort((a, b) => a.deviceAtMs - b.deviceAtMs),
        photoCount: shift.photoCount + queuedPhotoCount,
      }
    })
  }, [weekData, pendingEvents, pendingPhotos])

  const goPrevWeek = useCallback(() => setAnchorYmd((d) => addCalendarDays(d, -7)), [])
  const goThisWeek = useCallback(() => setAnchorYmd(todayTorontoYmd()), [])
  const goNextWeek = useCallback(() => setAnchorYmd((d) => addCalendarDays(d, 7)), [])
  const reload = useCallback(() => void loadWeek(anchorYmd), [loadWeek, anchorYmd])

  return {
    anchorYmd,
    weekData,
    shifts,
    pendingPhotos,
    pendingSyncCount,
    loading,
    syncing,
    fromCache,
    error,
    goPrevWeek,
    goThisWeek,
    goNextWeek,
    reload,
    syncNow,
    refreshQueueState,
  }
}
