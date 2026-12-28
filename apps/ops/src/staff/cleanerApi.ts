import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import type {
  AllowedDatabaseId,
  CleanerWeekResponse,
  NativeOpenShiftCard,
  TimeEventType,
  VisitPhotoCategory,
  VisitPhotoRecord,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions, getOpsStorage, isFirebaseConfigured } from '../lib/firebase'
import {
  listPendingTimeEvents,
  listPendingVisitPhotos,
  removePendingTimeEvent,
  removePendingVisitPhoto,
  type QueuedTimeEvent,
  type QueuedVisitPhoto,
} from './offlineQueue'

export interface UploadedVisitPhotoView extends VisitPhotoRecord {
  downloadUrl: string | null
}

export interface RecordTimeEventResponse {
  id: string
  visitKey: string
  eventType: TimeEventType
  clientEventId: string
  idempotent: boolean
  geofenceDistanceM: number | null
  geofenceFlagged: boolean
}

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  return 0
}

export async function fetchMyCleanerWeek(anchorYmd?: string): Promise<CleanerWeekResponse> {
  const fn = httpsCallable<
    { anchorYmd?: string; databaseId: AllowedDatabaseId },
    CleanerWeekResponse
  >(getOpsFunctions(), 'getMyCleanerWeek')
  const res = await fn({
    ...(anchorYmd ? { anchorYmd } : {}),
    databaseId: getOpsDatabaseId(),
  })
  return res.data
}

export async function submitTimeEvent(ev: QueuedTimeEvent): Promise<RecordTimeEventResponse> {
  const fn = httpsCallable<
    Omit<QueuedTimeEvent, 'uid'> & { databaseId: AllowedDatabaseId },
    RecordTimeEventResponse
  >(getOpsFunctions(), 'recordTimeEvent')
  const { uid: _uid, ...rest } = ev
  const res = await fn({ ...rest, databaseId: getOpsDatabaseId() })
  return res.data
}

export function sanitizeVisitKeyForPath(visitKey: string): string {
  return visitKey.replace(/[^A-Za-z0-9_-]/g, '_')
}

export async function uploadVisitPhoto(photo: QueuedVisitPhoto): Promise<UploadedVisitPhotoView> {
  const safeKey = sanitizeVisitKeyForPath(photo.visitKey)
  const storagePath = `visitPhotos/${safeKey}/${photo.uid}/${photo.photoId}.jpg`
  const storageRef = ref(getOpsStorage(), storagePath)
  await uploadBytes(storageRef, photo.blob, { contentType: 'image/jpeg' })

  await setDoc(doc(getOpsDb(), 'visitPhotos', photo.photoId), {
    photoId: photo.photoId,
    visitKey: photo.visitKey,
    uid: photo.uid,
    staffName: photo.staffName,
    category: photo.category,
    ...(photo.caption ? { caption: photo.caption } : {}),
    storagePath,
    capturedAtMs: photo.capturedAtMs,
    uploadedAt: serverTimestamp(),
  })

  let downloadUrl: string | null = null
  try {
    downloadUrl = await getDownloadURL(storageRef)
  } catch {
    // Non-fatal: metadata is already persisted
  }

  return {
    photoId: photo.photoId,
    visitKey: photo.visitKey,
    uid: photo.uid,
    staffName: photo.staffName,
    category: photo.category,
    caption: photo.caption,
    storagePath,
    capturedAtMs: photo.capturedAtMs,
    uploadedAtMs: Date.now(),
    downloadUrl,
  }
}

export async function fetchVisitPhotosForVisit(
  visitKey: string,
  uid: string,
): Promise<UploadedVisitPhotoView[]> {
  if (!isFirebaseConfigured) return []
  const q = query(
    collection(getOpsDb(), 'visitPhotos'),
    where('uid', '==', uid),
    where('visitKey', '==', visitKey),
  )
  const snap = await getDocs(q)
  const items = await Promise.all(
    snap.docs.map(async (d) => {
      const data = d.data() as Record<string, unknown>
      const storagePath = typeof data.storagePath === 'string' ? data.storagePath : ''
      let downloadUrl: string | null = null
      if (storagePath) {
        try {
          downloadUrl = await getDownloadURL(ref(getOpsStorage(), storagePath))
        } catch {
          downloadUrl = null
        }
      }
      const cat: VisitPhotoCategory =
        data.category === 'after' || data.category === 'issue' ? data.category : 'before'
      return {
        photoId: typeof data.photoId === 'string' ? data.photoId : d.id,
        visitKey,
        uid,
        staffName: typeof data.staffName === 'string' ? data.staffName : '',
        category: cat,
        caption: typeof data.caption === 'string' ? data.caption : null,
        storagePath,
        capturedAtMs: toMs(data.capturedAtMs),
        uploadedAtMs: toMs(data.uploadedAt),
        downloadUrl,
      }
    }),
  )
  return items.sort((a, b) => a.capturedAtMs - b.capturedAtMs)
}

/**
 * Drains queued offline timeEvents and visitPhotos for `uid`.
 * Items stay queued if the network is still down and are removed only after server confirmation.
 */
export async function flushCleanerOfflineQueue(
  uid: string,
): Promise<{ syncedEvents: number; syncedPhotos: number; remaining: number }> {
  if (!isFirebaseConfigured || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const [ev, ph] = await Promise.all([listPendingTimeEvents(uid), listPendingVisitPhotos(uid)])
    return { syncedEvents: 0, syncedPhotos: 0, remaining: ev.length + ph.length }
  }

  let syncedEvents = 0
  let syncedPhotos = 0

  const pendingEvents = await listPendingTimeEvents(uid)
  for (const ev of pendingEvents) {
    try {
      await submitTimeEvent(ev)
      await removePendingTimeEvent(ev.clientEventId)
      syncedEvents++
    } catch {
      // Leave in queue for next online retry
    }
  }

  const pendingPhotos = await listPendingVisitPhotos(uid)
  for (const ph of pendingPhotos) {
    try {
      await uploadVisitPhoto(ph)
      await removePendingVisitPhoto(ph.photoId)
      syncedPhotos++
    } catch {
      // Leave in queue for next online retry
    }
  }

  const [remEv, remPh] = await Promise.all([listPendingTimeEvents(uid), listPendingVisitPhotos(uid)])
  return { syncedEvents, syncedPhotos, remaining: remEv.length + remPh.length }
}

export async function fetchNativeOpenShifts(): Promise<NativeOpenShiftCard[]> {
  if (!isFirebaseConfigured) return []
  const fn = httpsCallable<
    { databaseId: AllowedDatabaseId },
    { shifts: NativeOpenShiftCard[] }
  >(getOpsFunctions(), 'listNativeOpenShifts')
  const res = await fn({ databaseId: getOpsDatabaseId() })
  return res.data.shifts ?? []
}

export async function claimNativeOpenShift(
  visitId: string,
): Promise<{ visitId: string; claimedBy: string }> {
  const fn = httpsCallable<
    { visitId: string; databaseId: AllowedDatabaseId },
    { visitId: string; claimedBy: string }
  >(getOpsFunctions(), 'claimNativeOpenShift')
  const res = await fn({ visitId, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function requestShiftHandoff(
  visitId: string,
  reason?: string | null,
): Promise<{ visitId: string; handoffRequestedBy: string }> {
  const fn = httpsCallable<
    { visitId: string; reason?: string | null; databaseId: AllowedDatabaseId },
    { visitId: string; handoffRequestedBy: string }
  >(getOpsFunctions(), 'requestShiftHandoff')
  const res = await fn({ visitId, reason: reason ?? null, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function reportVisitRunningLate(
  visitId: string,
  extraMinutes: 15 | 30 | 45,
): Promise<{
  cascadeId: string | null
  outcome: 'no_change' | 'auto_apply' | 'proposed' | 'escalated'
  status: string | null
  affectedVisits: Array<{ visitId: string; siteName: string; newStartTime: string }>
}> {
  const fn = httpsCallable<
    { visitId: string; extraMinutes: 15 | 30 | 45; databaseId: AllowedDatabaseId },
    {
      cascadeId: string | null
      outcome: 'no_change' | 'auto_apply' | 'proposed' | 'escalated'
      status: string | null
      affectedVisits: Array<{ visitId: string; siteName: string; newStartTime: string }>
    }
  >(getOpsFunctions(), 'reportVisitRunningLate')
  const res = await fn({ visitId, extraMinutes, databaseId: getOpsDatabaseId() })
  return res.data
}
