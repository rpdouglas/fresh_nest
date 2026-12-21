/**
 * P3-E58 (Wave B1b-1): IndexedDB offline queue & week cache for the Cleaner PWA.
 *
 * - Zero PII in `localStorage` (COMPLIANCE.md): everything lives in IndexedDB (`freshnest-cleaner-offline-v1`).
 * - Stores:
 *   - `weekCache`: last fetched `CleanerWeekResponse` per `${uid}:${weekStartYmd}` for cold offline launches.
 *   - `pendingEvents`: queued `recordTimeEvent` payloads keyed by `clientEventId` (idempotent retries).
 *   - `pendingPhotos`: queued EXIF-stripped JPEG blobs keyed by `photoId` (resilient to 30+ offline photos).
 * - Falls back gracefully to an in-memory map if `indexedDB` is unavailable (e.g., jsdom tests).
 */
import type { CleanerWeekResponse, TimeEventType, VisitPhotoCategory } from '@freshnest/shared'

const DB_NAME = 'freshnest-cleaner-offline-v1'
const DB_VERSION = 1

export interface CachedWeekEntry {
  cacheKey: string
  uid: string
  weekStartYmd: string
  savedAtMs: number
  data: CleanerWeekResponse
}

export interface QueuedTimeEvent {
  clientEventId: string
  uid: string
  visitKey: string
  source: 'camelo' | 'native'
  eventType: TimeEventType
  deviceAtMs: number
  lat: number | null
  lng: number | null
  accuracyM: number | null
  geofenceReason: string | null
  siteId: string | null
  siteLat: number | null
  siteLng: number | null
}

export interface QueuedVisitPhoto {
  photoId: string
  visitKey: string
  uid: string
  staffName: string
  category: VisitPhotoCategory
  caption: string | null
  capturedAtMs: number
  blob: Blob
}

// In-memory fallback for environments without IndexedDB (jsdom / restricted private windows)
const memWeeks = new Map<string, CachedWeekEntry>()
const memEvents = new Map<string, QueuedTimeEvent>()
const memPhotos = new Map<string, QueuedVisitPhoto>()

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('weekCache')) {
        db.createObjectStore('weekCache', { keyPath: 'cacheKey' })
      }
      if (!db.objectStoreNames.contains('pendingEvents')) {
        db.createObjectStore('pendingEvents', { keyPath: 'clientEventId' })
      }
      if (!db.objectStoreNames.contains('pendingPhotos')) {
        db.createObjectStore('pendingPhotos', { keyPath: 'photoId' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB'))
  })
}

async function withStore<T>(
  storeName: 'weekCache' | 'pendingEvents' | 'pendingPhotos',
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const store = tx.objectStore(storeName)
    const req = fn(store)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error(`IndexedDB ${storeName} request failed`))
    tx.oncomplete = () => db.close()
    tx.onabort = () => db.close()
  })
}

/** Requests persistent browser storage best-effort so mobile Safari/Chrome won't evict offline queues. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist()
    }
  } catch {
    // ignore unsupported or denied persistence
  }
  return false
}

export async function saveCachedWeek(uid: string, data: CleanerWeekResponse): Promise<void> {
  const entry: CachedWeekEntry = {
    cacheKey: `${uid}:${data.weekStartYmd}`,
    uid,
    weekStartYmd: data.weekStartYmd,
    savedAtMs: Date.now(),
    data,
  }
  if (!hasIndexedDb()) {
    memWeeks.set(entry.cacheKey, entry)
    return
  }
  try {
    await withStore('weekCache', 'readwrite', (s) => s.put(entry))
  } catch {
    memWeeks.set(entry.cacheKey, entry)
  }
}

export async function loadCachedWeek(
  uid: string,
  weekStartYmd: string,
): Promise<CachedWeekEntry | null> {
  const key = `${uid}:${weekStartYmd}`
  if (!hasIndexedDb()) {
    return memWeeks.get(key) ?? null
  }
  try {
    const res = await withStore<CachedWeekEntry | undefined>('weekCache', 'readonly', (s) => s.get(key))
    return res ?? memWeeks.get(key) ?? null
  } catch {
    return memWeeks.get(key) ?? null
  }
}

export async function enqueueTimeEvent(ev: QueuedTimeEvent): Promise<void> {
  if (!hasIndexedDb()) {
    memEvents.set(ev.clientEventId, ev)
    return
  }
  try {
    await withStore('pendingEvents', 'readwrite', (s) => s.put(ev))
  } catch {
    memEvents.set(ev.clientEventId, ev)
  }
}

export async function listPendingTimeEvents(uid?: string): Promise<QueuedTimeEvent[]> {
  let all: QueuedTimeEvent[]
  if (!hasIndexedDb()) {
    all = [...memEvents.values()]
  } else {
    try {
      all = (await withStore<QueuedTimeEvent[]>('pendingEvents', 'readonly', (s) => s.getAll())) ?? []
    } catch {
      all = [...memEvents.values()]
    }
  }
  const filtered = uid ? all.filter((e) => e.uid === uid) : all
  return filtered.sort((a, b) => a.deviceAtMs - b.deviceAtMs)
}

export async function removePendingTimeEvent(clientEventId: string): Promise<void> {
  memEvents.delete(clientEventId)
  if (!hasIndexedDb()) return
  try {
    await withStore('pendingEvents', 'readwrite', (s) => s.delete(clientEventId))
  } catch {
    // ignore
  }
}

export async function enqueueVisitPhoto(photo: QueuedVisitPhoto): Promise<void> {
  if (!hasIndexedDb()) {
    memPhotos.set(photo.photoId, photo)
    return
  }
  try {
    await withStore('pendingPhotos', 'readwrite', (s) => s.put(photo))
  } catch {
    memPhotos.set(photo.photoId, photo)
  }
}

export async function listPendingVisitPhotos(
  uid?: string,
  visitKey?: string,
): Promise<QueuedVisitPhoto[]> {
  let all: QueuedVisitPhoto[]
  if (!hasIndexedDb()) {
    all = [...memPhotos.values()]
  } else {
    try {
      all = (await withStore<QueuedVisitPhoto[]>('pendingPhotos', 'readonly', (s) => s.getAll())) ?? []
    } catch {
      all = [...memPhotos.values()]
    }
  }
  return all
    .filter((p) => (!uid || p.uid === uid) && (!visitKey || p.visitKey === visitKey))
    .sort((a, b) => a.capturedAtMs - b.capturedAtMs)
}

export async function removePendingVisitPhoto(photoId: string): Promise<void> {
  memPhotos.delete(photoId)
  if (!hasIndexedDb()) return
  try {
    await withStore('pendingPhotos', 'readwrite', (s) => s.delete(photoId))
  } catch {
    // ignore
  }
}

export async function getPendingSyncCounts(
  uid: string,
): Promise<{ events: number; photos: number; total: number }> {
  const [events, photos] = await Promise.all([
    listPendingTimeEvents(uid),
    listPendingVisitPhotos(uid),
  ])
  return { events: events.length, photos: photos.length, total: events.length + photos.length }
}

/** Test helper to reset in-memory fallback stores between unit tests. */
export function resetMemoryOfflineQueueForTests(): void {
  memWeeks.clear()
  memEvents.clear()
  memPhotos.clear()
}
