import { collection, getDocs, orderBy, query } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import type {
  AllowedDatabaseId,
  AnnouncementAudience,
  AnnouncementPriority,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions } from './firebase'

export interface AnnouncementItem {
  id: string
  titleEn: string
  bodyEn: string
  titleFr: string | null
  bodyFr: string | null
  priority: AnnouncementPriority
  audience: AnnouncementAudience
  expiresAt: string | null
  archivedAtMs: number | null
  archivedBy: string | null
  createdAtMs: number
  createdBy: string
  updatedAtMs: number
}

export interface AnnouncementAckItem {
  uid: string
  staffName: string
  acknowledgedAtMs: number
}

export interface AudienceStaffMember {
  uid: string
  name: string
  role: string
}

export interface AnnouncementInput {
  titleEn: string
  bodyEn: string
  titleFr?: string | null
  bodyFr?: string | null
  priority: AnnouncementPriority
  audience: AnnouncementAudience
  expiresAt?: string | null
}

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) return parsed
  }
  return 0
}

export function todayTorontoYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export async function fetchAnnouncements(): Promise<AnnouncementItem[]> {
  const q = query(collection(getOpsDb(), 'announcements'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>
    const archivedAtMs = data.archivedAt != null ? toMs(data.archivedAt) : null
    return {
      id: d.id,
      titleEn: typeof data.titleEn === 'string' ? data.titleEn : '',
      bodyEn: typeof data.bodyEn === 'string' ? data.bodyEn : '',
      titleFr: typeof data.titleFr === 'string' && data.titleFr.trim() ? data.titleFr : null,
      bodyFr: typeof data.bodyFr === 'string' && data.bodyFr.trim() ? data.bodyFr : null,
      priority: data.priority === 'important' ? 'important' : 'normal',
      audience:
        data.audience === 'cleaners' || data.audience === 'contractors' ? data.audience : 'all',
      expiresAt: typeof data.expiresAt === 'string' && data.expiresAt.trim() ? data.expiresAt : null,
      archivedAtMs,
      archivedBy: typeof data.archivedBy === 'string' ? data.archivedBy : null,
      createdAtMs: toMs(data.createdAt),
      createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
      updatedAtMs: toMs(data.updatedAt),
    }
  })
}

export async function fetchAnnouncementAcks(announcementId: string): Promise<AnnouncementAckItem[]> {
  const snap = await getDocs(collection(getOpsDb(), 'announcements', announcementId, 'acks'))
  return snap.docs
    .map((d) => {
      const data = d.data() as Record<string, unknown>
      return {
        uid: typeof data.uid === 'string' ? data.uid : d.id,
        staffName: typeof data.staffName === 'string' && data.staffName.trim() ? data.staffName : d.id,
        acknowledgedAtMs: toMs(data.acknowledgedAt),
      }
    })
    .sort((a, b) => b.acknowledgedAtMs - a.acknowledgedAtMs)
}

export async function fetchActiveStaffForAnnouncements(): Promise<AudienceStaffMember[]> {
  const snap = await getDocs(collection(getOpsDb(), 'staff'))
  const out: AudienceStaffMember[] = []
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>
    if (data.isActive === false) continue
    const first = typeof data.firstName === 'string' ? data.firstName.trim() : ''
    const last = typeof data.lastName === 'string' ? data.lastName.trim() : ''
    const full = `${first} ${last}`.trim()
    const displayName =
      full ||
      (typeof data.displayName === 'string' && data.displayName.trim()) ||
      (typeof data.email === 'string' && data.email.trim()) ||
      d.id
    out.push({
      uid: d.id,
      name: displayName,
      role: typeof data.role === 'string' ? data.role : 'cleaner',
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export async function createAnnouncement(payload: AnnouncementInput): Promise<{ id: string }> {
  const fn = httpsCallable<AnnouncementInput & { databaseId: AllowedDatabaseId }, { id: string }>(
    getOpsFunctions(),
    'createAnnouncement',
  )
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function updateAnnouncement(
  id: string,
  payload: AnnouncementInput,
): Promise<{ id: string; updated: true }> {
  const fn = httpsCallable<
    AnnouncementInput & { id: string; databaseId: AllowedDatabaseId },
    { id: string; updated: true }
  >(getOpsFunctions(), 'updateAnnouncement')
  const result = await fn({ id, ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function archiveAnnouncement(id: string): Promise<{ id: string; archived: true }> {
  const fn = httpsCallable<
    { id: string; databaseId: AllowedDatabaseId },
    { id: string; archived: true }
  >(getOpsFunctions(), 'archiveAnnouncement')
  const result = await fn({ id, databaseId: getOpsDatabaseId() })
  return result.data
}
