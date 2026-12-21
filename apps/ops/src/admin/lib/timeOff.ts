import { collection, getDocs, orderBy, query, where } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import type {
  AllowedDatabaseId,
  OntarioLeaveType,
  TimeOffRequestRecord,
  TimeOffStatus,
  WeeklyAvailabilityDay,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions } from './firebase'

export interface CrewAvailabilityRow {
  uid: string
  name: string
  role: string
  /** Mon–Sun editable availability only (never exposes P9 Mike's private blockedWindows labels). */
  availability: WeeklyAvailabilityDay[]
}

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: unknown }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis()
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  return 0
}

export function mapTimeOffDoc(id: string, data: Record<string, unknown>): TimeOffRequestRecord {
  const leaveRaw = data.leaveType
  const leaveType: OntarioLeaveType =
    leaveRaw === 'vacation' ||
    leaveRaw === 'sick' ||
    leaveRaw === 'family_responsibility' ||
    leaveRaw === 'personal' ||
    leaveRaw === 'unpaid'
      ? leaveRaw
      : 'personal'
  const statusRaw = data.status
  const status: TimeOffStatus =
    statusRaw === 'approved' || statusRaw === 'declined' || statusRaw === 'cancelled'
      ? statusRaw
      : 'pending'
  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : '',
    staffName: typeof data.staffName === 'string' && data.staffName.trim() ? data.staffName : 'Staff',
    staffLanguage: data.staffLanguage === 'fr' ? 'fr' : 'en',
    startDateYmd: typeof data.startDateYmd === 'string' ? data.startDateYmd : '',
    endDateYmd: typeof data.endDateYmd === 'string' ? data.endDateYmd : '',
    leaveType,
    note: typeof data.note === 'string' && data.note.trim() ? data.note : null,
    status,
    createdAtMs: toMs(data.createdAt),
    reviewedAtMs: data.reviewedAt != null ? toMs(data.reviewedAt) : null,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
    officeNote: typeof data.officeNote === 'string' && data.officeNote.trim() ? data.officeNote : null,
  }
}

export async function fetchAllTimeOffRequests(): Promise<TimeOffRequestRecord[]> {
  const q = query(collection(getOpsDb(), 'timeOffRequests'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => mapTimeOffDoc(d.id, d.data() as Record<string, unknown>))
}

export async function fetchMyTimeOffRequests(uid: string): Promise<TimeOffRequestRecord[]> {
  const q = query(collection(getOpsDb(), 'timeOffRequests'), where('uid', '==', uid))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => mapTimeOffDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
}

export async function fetchCrewAvailability(): Promise<CrewAvailabilityRow[]> {
  const snap = await getDocs(collection(getOpsDb(), 'staff'))
  const rows: CrewAvailabilityRow[] = []
  for (const d of snap.docs) {
    const s = d.data() as Record<string, unknown>
    if (s.isActive === false || s.status === 'inactive') continue
    const first = typeof s.firstName === 'string' ? s.firstName.trim() : ''
    const last = typeof s.lastName === 'string' ? s.lastName.trim() : ''
    const name = `${first} ${last}`.trim() || (typeof s.email === 'string' ? s.email : d.id)
    const rawAvail = Array.isArray(s.availability) ? (s.availability as WeeklyAvailabilityDay[]) : []
    rows.push({
      uid: d.id,
      name,
      role: typeof s.role === 'string' ? s.role : 'cleaner',
      availability: rawAvail,
    })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

export async function reviewTimeOffRequest(payload: {
  requestId: string
  decision: 'approved' | 'declined'
  officeNote?: string | null
}): Promise<{ id: string; status: 'approved' | 'declined' }> {
  const fn = httpsCallable<
    { requestId: string; decision: 'approved' | 'declined'; officeNote?: string | null; databaseId: AllowedDatabaseId },
    { id: string; status: 'approved' | 'declined' }
  >(getOpsFunctions(), 'reviewTimeOffRequest')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function saveMyWeeklyAvailability(
  availability: WeeklyAvailabilityDay[],
): Promise<{ saved: true; days: number }> {
  const fn = httpsCallable<
    { availability: WeeklyAvailabilityDay[]; databaseId: AllowedDatabaseId },
    { saved: true; days: number }
  >(getOpsFunctions(), 'saveMyWeeklyAvailability')
  const res = await fn({ availability, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function requestTimeOff(payload: {
  startDateYmd: string
  endDateYmd: string
  leaveType: OntarioLeaveType
  note?: string | null
}): Promise<{ id: string; status: 'pending' }> {
  const fn = httpsCallable<
    {
      startDateYmd: string
      endDateYmd: string
      leaveType: OntarioLeaveType
      note?: string | null
      databaseId: AllowedDatabaseId
    },
    { id: string; status: 'pending' }
  >(getOpsFunctions(), 'requestTimeOff')
  const res = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return res.data
}

export async function cancelMyTimeOffRequest(
  requestId: string,
): Promise<{ id: string; status: 'cancelled' }> {
  const fn = httpsCallable<
    { requestId: string; databaseId: AllowedDatabaseId },
    { id: string; status: 'cancelled' }
  >(getOpsFunctions(), 'cancelMyTimeOffRequest')
  const res = await fn({ requestId, databaseId: getOpsDatabaseId() })
  return res.data
}
