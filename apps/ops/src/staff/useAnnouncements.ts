import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import {
  isAnnouncementActive,
  matchesAnnouncementAudience,
  type AnnouncementAudience,
  type AnnouncementPriority,
} from '@freshnest/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getOpsDb, isFirebaseConfigured } from '../lib/firebase'
import { useStaffProfile } from './StaffProfileContext'

export interface StaffAnnouncement {
  id: string
  titleEn: string
  bodyEn: string
  titleFr: string | null
  bodyFr: string | null
  priority: AnnouncementPriority
  audience: AnnouncementAudience
  expiresAt: string | null
  createdAtMs: number
}

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  return 0
}

function todayTorontoYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function useStaffAnnouncements() {
  const { staffProfile, isDevMock } = useStaffProfile()
  const [announcements, setAnnouncements] = useState<StaffAnnouncement[]>([])
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(false)
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null)

  const staffUid = staffProfile?.id ?? null
  const staffRole = staffProfile?.role ?? 'cleaner'
  const staffName = staffProfile
    ? `${staffProfile.firstName ?? ''} ${staffProfile.lastName ?? ''}`.trim() ||
      staffProfile.email ||
      staffProfile.id
    : ''

  useEffect(() => {
    if (!staffUid || isDevMock || !isFirebaseConfigured || typeof onSnapshot !== 'function') {
      setAnnouncements([])
      setAcknowledgedIds(new Set())
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    try {
      const db = getOpsDb()
      const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'))
      const unsub = onSnapshot(
        q,
        (snap) => {
          const todayYmd = todayTorontoYmd()
          const active: StaffAnnouncement[] = []
          for (const d of snap.docs) {
            const data = d.data() as Record<string, unknown>
            const audience: AnnouncementAudience =
              data.audience === 'cleaners' || data.audience === 'contractors' ? data.audience : 'all'
            const expiresAt =
              typeof data.expiresAt === 'string' && data.expiresAt.trim() ? data.expiresAt : null
            if (!isAnnouncementActive({ archivedAt: data.archivedAt ?? null, expiresAt }, todayYmd)) {
              continue
            }
            if (!matchesAnnouncementAudience(audience, staffRole)) continue
            active.push({
              id: d.id,
              titleEn: typeof data.titleEn === 'string' ? data.titleEn : '',
              bodyEn: typeof data.bodyEn === 'string' ? data.bodyEn : '',
              titleFr: typeof data.titleFr === 'string' && data.titleFr.trim() ? data.titleFr : null,
              bodyFr: typeof data.bodyFr === 'string' && data.bodyFr.trim() ? data.bodyFr : null,
              priority: data.priority === 'important' ? 'important' : 'normal',
              audience,
              expiresAt,
              createdAtMs: toMs(data.createdAt),
            })
          }
          if (cancelled) return
          setAnnouncements(active)
          setLoading(false)

          // Check which of these active announcements the cleaner has already acknowledged.
          void Promise.all(
            active.map(async (item) => {
              try {
                const ackSnap = await getDoc(doc(db, 'announcements', item.id, 'acks', staffUid))
                return ackSnap.exists() ? item.id : null
              } catch {
                return null
              }
            }),
          ).then((ids) => {
            if (cancelled) return
            const next = new Set<string>()
            for (const id of ids) {
              if (id) next.add(id)
            }
            setAcknowledgedIds(next)
          })
        },
        () => {
          if (!cancelled) setLoading(false)
        },
      )

      return () => {
        cancelled = true
        unsub?.()
      }
    } catch {
      setLoading(false)
      return undefined
    }
  }, [staffUid, staffRole, isDevMock])

  const acknowledge = useCallback(
    async (announcementId: string) => {
      if (!staffUid || acknowledgingId === announcementId) return
      setAcknowledgingId(announcementId)
      try {
        if (!isDevMock && isFirebaseConfigured) {
          await setDoc(doc(getOpsDb(), 'announcements', announcementId, 'acks', staffUid), {
            uid: staffUid,
            staffName,
            acknowledgedAt: serverTimestamp(),
          })
        }
        setAcknowledgedIds((prev) => {
          const next = new Set(prev)
          next.add(announcementId)
          return next
        })
      } finally {
        setAcknowledgingId(null)
      }
    },
    [staffUid, staffName, isDevMock, acknowledgingId],
  )

  const unacknowledgedImportant = useMemo(
    () => announcements.filter((a) => a.priority === 'important' && !acknowledgedIds.has(a.id)),
    [announcements, acknowledgedIds],
  )

  const unreadCount = useMemo(
    () => announcements.filter((a) => !acknowledgedIds.has(a.id)).length,
    [announcements, acknowledgedIds],
  )

  return {
    announcements,
    acknowledgedIds,
    unacknowledgedImportant,
    unreadCount,
    loading,
    acknowledgingId,
    acknowledge,
  }
}
