// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  enqueueTimeEvent,
  enqueueVisitPhoto,
  getPendingSyncCounts,
  listPendingTimeEvents,
  listPendingVisitPhotos,
  loadCachedWeek,
  removePendingTimeEvent,
  removePendingVisitPhoto,
  resetMemoryOfflineQueueForTests,
  saveCachedWeek,
} from './offlineQueue'

describe('offlineQueue (P3-E58)', () => {
  beforeEach(() => {
    resetMemoryOfflineQueueForTests()
  })

  it('caches and restores a cleaner week snapshot without touching localStorage', async () => {
    await saveCachedWeek('u-brenda', {
      weekStartYmd: '2026-12-21',
      weekEndYmd: '2026-12-27',
      todayYmd: '2026-12-21',
      tomorrowYmd: '2026-12-22',
      linkedToCamelo: true,
      cameloError: null,
      shifts: [],
    })

    const cached = await loadCachedWeek('u-brenda', '2026-12-21')
    expect(cached?.data.weekStartYmd).toBe('2026-12-21')
    expect(localStorage.length).toBe(0)
  })

  it('queues time events and 35+ visit photos cleanly and removes them once synced', async () => {
    await enqueueTimeEvent({
      clientEventId: 'ev-1',
      uid: 'u-brenda',
      visitKey: 'camelo:s1',
      source: 'camelo',
      eventType: 'arrive',
      deviceAtMs: 1_700_000_000_000,
      lat: 45.02,
      lng: -74.73,
      accuracyM: 12,
      geofenceReason: null,
      siteId: 'site-1',
      siteLat: 45.02,
      siteLng: -74.73,
    })

    for (let i = 0; i < 35; i++) {
      await enqueueVisitPhoto({
        photoId: `photo-${i}`,
        visitKey: 'camelo:s1',
        uid: 'u-brenda',
        staffName: 'Brenda Côté',
        category: i % 2 === 0 ? 'before' : 'after',
        caption: null,
        capturedAtMs: 1_700_000_000_000 + i * 1000,
        blob: new Blob([`img-${i}`], { type: 'image/jpeg' }),
      })
    }

    const counts = await getPendingSyncCounts('u-brenda')
    expect(counts).toEqual({ events: 1, photos: 35, total: 36 })
    expect(await listPendingTimeEvents('u-brenda')).toHaveLength(1)
    expect(await listPendingVisitPhotos('u-brenda', 'camelo:s1')).toHaveLength(35)

    await removePendingTimeEvent('ev-1')
    await removePendingVisitPhoto('photo-0')
    expect(await getPendingSyncCounts('u-brenda')).toEqual({ events: 0, photos: 34, total: 34 })
  })
})
