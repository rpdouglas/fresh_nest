import { httpsCallable } from 'firebase/functions'
import type {
  LeadNoteKind,
  LostReason,
  PipelineStage,
  StaffLeadDetail,
  StaffLeadNoteDto,
  StaffLeadSummary,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsFunctions, isFirebaseConfigured } from '../lib/firebase'

export async function listMyLeads(): Promise<{ leads: StaffLeadSummary[]; openCount: number }> {
  if (!isFirebaseConfigured) {
    return { leads: [], openCount: 0 }
  }
  const fn = httpsCallable<{ databaseId: string }, { leads: StaffLeadSummary[]; openCount: number }>(
    getOpsFunctions(),
    'listMyLeads',
  )
  const res = await fn({ databaseId: getOpsDatabaseId() })
  return res.data
}

export async function getMyLead(bookingId: string): Promise<StaffLeadDetail> {
  const fn = httpsCallable<{ databaseId: string; bookingId: string }, { lead: StaffLeadDetail }>(
    getOpsFunctions(),
    'getMyLead',
  )
  const res = await fn({ databaseId: getOpsDatabaseId(), bookingId })
  return res.data.lead
}

export interface UpdateMyLeadInput {
  bookingId: string
  stage?: Exclude<PipelineStage, 'won'>
  needsSiteVisit?: boolean
  nextFollowUpDate?: string | null
  quotedPriceCents?: number | null
  lostReason?: LostReason | null
  lostNote?: string | null
}

export async function updateMyLead(input: UpdateMyLeadInput): Promise<StaffLeadSummary> {
  const fn = httpsCallable<UpdateMyLeadInput & { databaseId: string }, { success: true; lead: StaffLeadSummary }>(
    getOpsFunctions(),
    'updateMyLead',
  )
  const res = await fn({ ...input, databaseId: getOpsDatabaseId() })
  return res.data.lead
}

export async function addMyLeadNote(
  bookingId: string,
  kind: LeadNoteKind,
  body: string,
): Promise<StaffLeadNoteDto> {
  const fn = httpsCallable<
    { databaseId: string; bookingId: string; kind: LeadNoteKind; body: string },
    { success: true; note: StaffLeadNoteDto }
  >(getOpsFunctions(), 'addMyLeadNote')
  const res = await fn({ databaseId: getOpsDatabaseId(), bookingId, kind, body })
  return res.data.note
}
