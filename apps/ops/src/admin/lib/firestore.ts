import {
  addDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import {
  CONTACT_NOTE_KINDS,
  bookingStatusForPipelineStage,
  bookingsCollection,
  canChangeChecklist,
  changeStamp,
  checklistTemplatesCollection,
  computeBookingEstimatedPriceCents,
  defaultNeedsSiteVisit,
  jobsCollection,
  leadNotesCollection,
  orderedTasks,
  reviewsCollection,
  staffCollection,
  type AdminBookingFormData,
  type Booking,
  type BookingPipeline,
  type BookingStatus,
  type ChecklistSource,
  type ChecklistTask,
  type ChecklistTemplate,
  type Job,
  type LeadNote,
  type LeadNoteKind,
  type LeadOwnerRole,
  type LostReason,
  type PipelineStage,
  type Review,
} from '@freshnest/shared'
import { getOpsAuth, getOpsDb, isFirebaseConfigured } from './firebase'

const adminStamp = (extra?: { reason?: string | null; overrideType?: string | null }) =>
  changeStamp(isFirebaseConfigured ? getOpsAuth().currentUser?.email : undefined, 'admin', extra)

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function createAdminBooking(data: AdminBookingFormData, adminEmail: string): Promise<string> {
  const { marketingConsent, ...formFields } = data

  const estimatedPriceCents = computeBookingEstimatedPriceCents(data.propertyType, data.serviceType, data.frequency)
  const normalizedAdmin = normalizeEmail(adminEmail)
  const isConfirmed = data.status === 'confirmed'
  const nowTs = Timestamp.now()

  const docData: Record<string, unknown> = {
    ...formFields,
    email: normalizeEmail(data.email),
    assignedTo: data.assignedTo ?? null,
    isAirbnb: data.serviceType === 'airbnb',
    photoConfirmation: data.serviceType === 'airbnb',
    fsmAppointmentId: null,
    estimatedPriceCents,
    checklistTemplateId: data.checklistTemplateId || null,
    createdBy: adminEmail,
    createdAt: serverTimestamp(),
    pipeline: {
      stage: isConfirmed ? 'won' : 'new',
      ownerEmail: normalizedAdmin || null,
      ownerRole: normalizedAdmin ? 'owner' : null,
      ownerAssignedAt: normalizedAdmin ? nowTs : null,
      ownerAssignedBy: normalizedAdmin || null,
      needsSiteVisit: defaultNeedsSiteVisit(data.serviceType),
      nextFollowUpDate: null,
      firstContactAt: isConfirmed ? nowTs : null,
      quotedPriceCents: null,
      quoteSentAt: null,
      closedAt: isConfirmed ? nowTs : null,
      lostReason: null,
      lostNote: null,
    },
    lastChange: changeStamp(adminEmail, 'admin'),
  }

  if (marketingConsent) {
    docData.marketingConsent = true
    docData.consentTimestamp = Timestamp.now()
    docData.consentMethod = 'booking-form-v2'
  }

  const ref = await addDoc(bookingsCollection(getOpsDb()), docData as unknown as Booking)
  return ref.id
}

export async function updateBookingStatus(bookingId: string, status: BookingStatus): Promise<void> {
  const docRef = doc(bookingsCollection(getOpsDb()), bookingId)
  await updateDoc(docRef, { status, lastChange: adminStamp() })
}

export interface LeadPipelinePatch {
  stage?: PipelineStage
  ownerEmail?: string | null
  ownerRole?: LeadOwnerRole | null
  needsSiteVisit?: boolean
  nextFollowUpDate?: string | null
  quotedPriceCents?: number | null
  lostReason?: LostReason | null
  lostNote?: string | null
}

export async function updateLeadPipeline(
  bookingId: string,
  patch: LeadPipelinePatch,
  currentBooking?: Pick<Booking, 'status' | 'serviceType' | 'pipeline'>,
  reason?: string,
): Promise<void> {
  const actorEmail = normalizeEmail((isFirebaseConfigured ? getOpsAuth().currentUser?.email : null) ?? '')
  const prev: BookingPipeline = currentBooking?.pipeline ?? {
    stage:
      currentBooking?.status === 'confirmed' || currentBooking?.status === 'completed'
        ? 'won'
        : currentBooking?.status === 'cancelled'
          ? 'lost'
          : 'new',
    ownerEmail: null,
    ownerRole: null,
    needsSiteVisit: defaultNeedsSiteVisit(currentBooking?.serviceType),
  }

  const nowTs = Timestamp.now()
  const nextStage: PipelineStage = patch.stage ?? prev.stage
  const nextPipeline: Record<string, unknown> = {
    stage: nextStage,
    ownerEmail:
      patch.ownerEmail !== undefined ? (patch.ownerEmail ? normalizeEmail(patch.ownerEmail) : null) : prev.ownerEmail,
    ownerRole: patch.ownerRole !== undefined ? patch.ownerRole : prev.ownerRole,
    ownerAssignedAt: prev.ownerAssignedAt ?? null,
    ownerAssignedBy: prev.ownerAssignedBy ?? null,
    needsSiteVisit: patch.needsSiteVisit !== undefined ? patch.needsSiteVisit : Boolean(prev.needsSiteVisit),
    nextFollowUpDate:
      patch.nextFollowUpDate !== undefined ? patch.nextFollowUpDate || null : (prev.nextFollowUpDate ?? null),
    firstContactAt: prev.firstContactAt ?? null,
    quotedPriceCents:
      patch.quotedPriceCents !== undefined ? patch.quotedPriceCents : (prev.quotedPriceCents ?? null),
    quoteSentAt: prev.quoteSentAt ?? null,
    closedAt: prev.closedAt ?? null,
    lostReason: prev.lostReason ?? null,
    lostNote: prev.lostNote ?? null,
  }

  if (patch.ownerEmail !== undefined && nextPipeline.ownerEmail !== prev.ownerEmail) {
    nextPipeline.ownerAssignedAt = nextPipeline.ownerEmail ? nowTs : null
    nextPipeline.ownerAssignedBy = actorEmail || null
  }
  if (nextStage !== 'new' && !nextPipeline.firstContactAt) {
    nextPipeline.firstContactAt = nowTs
  }
  if (
    (nextStage === 'quoted' || (patch.quotedPriceCents !== undefined && patch.quotedPriceCents !== null)) &&
    !nextPipeline.quoteSentAt
  ) {
    nextPipeline.quoteSentAt = nowTs
  }

  const updatePayload: Record<string, unknown> = {
    pipeline: nextPipeline,
    lastChange: adminStamp(reason ? { reason } : undefined),
  }

  if (nextStage === 'won') {
    nextPipeline.closedAt = nowTs
    nextPipeline.lostReason = null
    nextPipeline.lostNote = null
    updatePayload.status = bookingStatusForPipelineStage('won')
  } else if (nextStage === 'lost') {
    nextPipeline.closedAt = nowTs
    nextPipeline.lostReason = patch.lostReason ?? prev.lostReason ?? 'other'
    nextPipeline.lostNote =
      patch.lostNote !== undefined ? patch.lostNote?.trim() || null : (prev.lostNote ?? null)
    updatePayload.status = bookingStatusForPipelineStage('lost')
  } else if (prev.stage === 'lost' || prev.stage === 'won') {
    nextPipeline.closedAt = null
    nextPipeline.lostReason = null
    nextPipeline.lostNote = null
    if (currentBooking?.status === 'cancelled') {
      updatePayload.status = 'pending'
    }
  }

  const docRef = doc(bookingsCollection(getOpsDb()), bookingId)
  await updateDoc(docRef, updatePayload)
}

export async function addLeadNote(
  bookingId: string,
  kind: LeadNoteKind,
  body: string,
  currentBooking?: Pick<Booking, 'status' | 'serviceType' | 'pipeline'>,
): Promise<void> {
  const actorEmail = normalizeEmail((isFirebaseConfigured ? getOpsAuth().currentUser?.email : null) ?? '')
  const trimmed = body.trim()
  if (!trimmed) return

  await addDoc(leadNotesCollection(getOpsDb(), bookingId), {
    kind,
    body: trimmed,
    by: actorEmail,
    at: serverTimestamp() as unknown as Date,
  })

  if ((CONTACT_NOTE_KINDS as readonly string[]).includes(kind) && !currentBooking?.pipeline?.firstContactAt) {
    const prevStage = currentBooking?.pipeline?.stage ?? 'new'
    const nextStage: PipelineStage = prevStage === 'new' ? 'contacted' : prevStage
    await updateLeadPipeline(bookingId, { stage: nextStage }, currentBooking, `Logged ${kind}`)
  }
}

export function subscribeToLeadNotes(bookingId: string, callback: (notes: LeadNote[]) => void): () => void {
  if (!isFirebaseConfigured) {
    callback([])
    return () => {}
  }
  const q = query(leadNotesCollection(getOpsDb(), bookingId), orderBy('at', 'desc'))
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => d.data()))
  })
}

export async function updateBookingAssignment(bookingId: string, cleanerName: string | null): Promise<void> {
  const docRef = doc(bookingsCollection(getOpsDb()), bookingId)
  await updateDoc(docRef, { assignedTo: cleanerName, lastChange: adminStamp() })
}

export async function assignCleanerTransaction({
  bookingId,
  jobId,
  cleanerId,
  cleanerName,
  oldCleanerId,
  estimatedPayCents,
  overrideReason = null,
  overrideType = null,
  changedByEmail,
}: {
  bookingId: string
  jobId: string | null
  cleanerId: string | null
  cleanerName: string | null
  oldCleanerId: string | null
  estimatedPayCents: number
  overrideReason?: string | null
  overrideType?: string | null
  changedByEmail: string
}): Promise<void> {
  const db = getOpsDb()
  const stamp = () => changeStamp(changedByEmail, 'admin', { reason: overrideReason, overrideType })
  await runTransaction(db, async (transaction) => {
    const newStaffRef = cleanerId ? doc(staffCollection(db), cleanerId) : null
    const oldStaffRef = oldCleanerId ? doc(staffCollection(db), oldCleanerId) : null
    const newStaffSnap = newStaffRef ? await transaction.get(newStaffRef) : null
    const oldStaffSnap = oldStaffRef ? await transaction.get(oldStaffRef) : null

    const bookingRef = doc(bookingsCollection(db), bookingId)
    transaction.update(bookingRef, { assignedTo: cleanerName, lastChange: stamp() })

    if (jobId) {
      const jobRef = doc(jobsCollection(db), jobId)
      transaction.update(jobRef, {
        assignedTo: cleanerId,
        status: cleanerId ? 'assigned' : 'unassigned',
        lastChange: stamp(),
      })
    }

    const earningsOf = (snap: typeof newStaffSnap): number =>
      snap?.exists() ? (snap.data()?.financials?.currentMonthEarningsCents ?? 0) : 0

    if (cleanerId !== oldCleanerId) {
      if (newStaffRef && newStaffSnap?.exists()) {
        transaction.update(newStaffRef, {
          'financials.currentMonthEarningsCents': earningsOf(newStaffSnap) + estimatedPayCents,
          lastChange: stamp(),
        })
      }
      if (oldStaffRef && oldStaffSnap?.exists()) {
        transaction.update(oldStaffRef, {
          'financials.currentMonthEarningsCents': Math.max(0, earningsOf(oldStaffSnap) - estimatedPayCents),
          lastChange: stamp(),
        })
      }
    }
  })
}

export function subscribeToJobs(isAuthorized: boolean, callback: (jobs: Job[]) => void): () => void {
  if (!isAuthorized || !isFirebaseConfigured) return () => {}
  const q = query(jobsCollection(getOpsDb()), orderBy('createdAt', 'desc'))
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((docSnap) => docSnap.data()))
  })
}

export function subscribeToChecklistTemplates(
  isAuthorized: boolean,
  callback: (templates: ChecklistTemplate[]) => void,
): () => void {
  if (!isAuthorized || !isFirebaseConfigured) return () => {}
  const q = query(checklistTemplatesCollection(getOpsDb()), orderBy('serviceType', 'asc'))
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => d.data()))
  })
}

export async function createChecklistTemplate(template: Omit<ChecklistTemplate, 'id'>): Promise<string> {
  const ref = await addDoc(checklistTemplatesCollection(getOpsDb()), { ...template, lastChange: adminStamp() })
  return ref.id
}

export async function updateChecklistTemplate(
  templateId: string,
  updates: Partial<Omit<ChecklistTemplate, 'id'>>,
): Promise<void> {
  const docRef = doc(checklistTemplatesCollection(getOpsDb()), templateId)
  await updateDoc(docRef, { ...(updates as Record<string, unknown>), lastChange: adminStamp() })
}

export async function deleteChecklistTemplate(templateId: string): Promise<void> {
  const docRef = doc(checklistTemplatesCollection(getOpsDb()), templateId)
  await updateDoc(docRef, { active: false, lastChange: adminStamp() })
}

export interface JobChecklist {
  templateId: string
  name: string
  source: Exclude<ChecklistSource, 'auto'>
  tasks: ChecklistTask[]
}

export const CHECKLIST_LOCKED = 'checklist-locked'

export async function attachJobChecklist(jobId: string, checklist: JobChecklist): Promise<void> {
  const db = getOpsDb()
  const jobRef = doc(jobsCollection(db), jobId)
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(jobRef)
    if (!snap.exists() || !canChangeChecklist(snap.data())) {
      throw new Error(CHECKLIST_LOCKED)
    }
    transaction.update(jobRef, {
      checklistTemplate: checklist.templateId,
      checklistName: checklist.name,
      checklistSource: checklist.source,
      checklistTasks: orderedTasks(checklist.tasks),
      lastChange: adminStamp(),
    })
  })
}

export async function setBookingChecklistTemplate(bookingId: string, templateId: string | null): Promise<void> {
  const docRef = doc(bookingsCollection(getOpsDb()), bookingId)
  await updateDoc(docRef, { checklistTemplateId: templateId, lastChange: adminStamp() })
}

export function subscribeToPendingReviews(isAuthorized: boolean, callback: (reviews: Review[]) => void): () => void {
  if (!isAuthorized || !isFirebaseConfigured) return () => {}
  const q = query(
    reviewsCollection(getOpsDb()),
    where('approved', '==', false),
    where('rejected', '==', false),
    orderBy('createdAt', 'desc'),
  )
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => d.data()))
  })
}

export async function updateReviewStatus(reviewId: string, status: 'approved' | 'rejected'): Promise<void> {
  const docRef = doc(reviewsCollection(getOpsDb()), reviewId)
  if (status === 'approved') {
    await updateDoc(docRef, { approved: true, rejected: false, lastChange: adminStamp() })
  } else {
    await updateDoc(docRef, { approved: false, rejected: true, lastChange: adminStamp() })
  }
}
