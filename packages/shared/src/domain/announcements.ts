/**
 * P3-E57 (Wave B1a): Pure Bilingual Team Announcements & Read-Acknowledgement Domain.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/announcements.ts`
 * by `functions/scripts/sync-shared.cjs`.
 */

export type AnnouncementPriority = 'normal' | 'important'
export type AnnouncementAudience = 'all' | 'cleaners' | 'contractors'

export const ANNOUNCEMENT_PRIORITIES: readonly AnnouncementPriority[] = ['normal', 'important']
export const ANNOUNCEMENT_AUDIENCES: readonly AnnouncementAudience[] = ['all', 'cleaners', 'contractors']

export interface AnnouncementRecord {
  id: string
  titleEn: string
  bodyEn: string
  titleFr: string | null
  bodyFr: string | null
  priority: AnnouncementPriority
  audience: AnnouncementAudience
  /** Optional Toronto calendar date `YYYY-MM-DD` after which the announcement expires. */
  expiresAt: string | null
  archivedAt: unknown | null
  archivedBy: string | null
  createdAt: unknown
  createdBy: string
  updatedAt: unknown
}

export interface AnnouncementAck {
  uid: string
  staffName: string
  acknowledgedAt: unknown
}

/**
 * Resolves localized title & body for `'en' | 'fr'`, falling back gracefully to EN if FR is omitted.
 */
export function resolveAnnouncementCopy(
  a: Pick<AnnouncementRecord, 'titleEn' | 'bodyEn' | 'titleFr' | 'bodyFr'>,
  lang: string,
): { title: string; body: string } {
  const isFr = lang.toLowerCase().startsWith('fr')
  const title = isFr && a.titleFr && a.titleFr.trim().length > 0 ? a.titleFr.trim() : a.titleEn.trim()
  const body = isFr && a.bodyFr && a.bodyFr.trim().length > 0 ? a.bodyFr.trim() : a.bodyEn.trim()
  return { title, body }
}

/**
 * Whether an announcement targets a staff member with the given `staff.role`.
 */
export function matchesAnnouncementAudience(
  audience: AnnouncementAudience,
  staffRole: 'cleaner' | 'lead' | 'supervisor' | 'contractor' | string | null | undefined,
): boolean {
  if (audience === 'all') return true
  if (audience === 'contractors') return staffRole === 'contractor'
  // 'cleaners': cleaners, leads, and supervisors (non-contractor field crew)
  return staffRole === 'cleaner' || staffRole === 'lead' || staffRole === 'supervisor'
}

/**
 * True when the announcement is active (not archived and not past `expiresAt` on `todayYmd`).
 */
export function isAnnouncementActive(
  a: Pick<AnnouncementRecord, 'archivedAt' | 'expiresAt'>,
  todayYmd: string,
): boolean {
  if (a.archivedAt != null) return false
  if (a.expiresAt && a.expiresAt < todayYmd) return false
  return true
}
