// Domain trigger re-exports
export { onBookingCreated, onBookingStatusConfirmed, onBookingCancelled } from './triggers/booking'
export { onBookingPipelineUpdated } from './triggers/pipeline'
export { onJobCreatedTrigger } from './triggers/job.created'
export { onJobUpdatedTrigger, onJobStatusCompleted } from './triggers/job.updated'
export { onStaffUpdatedTrigger } from './triggers/staff'
export {
  auditBookings,
  auditJobs,
  auditStaff,
  auditChecklistTemplates,
  auditPayRates,
  auditGalleryPairs,
  auditReviews,
  auditAgreements,
} from './triggers/audit'
export { onUserCreated } from './triggers/auth'

// Domain callable re-exports
export { setUserRole, resolveOfficeEntries, syncMyRole, updateOfficeContact } from './callable/auth'
export { listMyLeads, getMyLead, updateMyLead, addMyLeadNote } from './callable/leads'
export {
  prepareLeadForCamelo,
  pushLeadToCamelo,
  addCameloClientNote,
  updateCameloJobSiteNote,
} from './callable/camelo'
export { createPaymentIntent, stripeWebhookHandler } from './callable/payments'
export { claimJob } from './callable/job'
export { listOpenShifts } from './callable/shifts'
export { getAnalyticsKPIs } from './callable/analytics'
export { onStaffRegistered, migrateComplianceRecords, resendWelcomeEmail } from './callable/staff'
export { updatePolicySettings } from './callable/settings'
export { applyScheduleChange } from './callable/schedule'
export {
  upsertSiteAccessNote,
  setStaffPayRate,
  linkStaffCameloId,
  importCameloMasterData,
} from './callable/masterRecords'
export { createPwaHandoffCode, exchangePwaHandoffCode } from './callable/pwaHandoff'
export { createAnnouncement, updateAnnouncement, archiveAnnouncement } from './callable/announcements'
export {
  createAgreement,
  reissueAgreementLink,
  expireAgreement,
  redactAgreementClientData,
  getAgreementForSigning,
  signAgreement,
} from './callable/agreements'

// Domain scheduled cron re-exports
export { onDailyReminderCheck } from './scheduled/reminders'
export { onDailyRecurringRenewal } from './scheduled/renewals'
export { onMonthlyEarningsRollover } from './scheduled/earnings'
export { onReviewEmailScheduler } from './scheduled/reviews'
export { onDailyFirestoreExport } from './scheduled/backup'
export { onDailyLeadDigest } from './scheduled/leadDigest'
export { getMyCleanerWeek } from './callable/cleanerWeek'
export { recordTimeEvent } from './callable/timeClock'
export {
  saveMyWeeklyAvailability,
  requestTimeOff,
  cancelMyTimeOffRequest,
  reviewTimeOffRequest,
} from './callable/timeOff'
export {
  saveNativeVisit,
  createRecurringSeries,
  updateRecurringSeries,
  cancelNativeVisit,
} from './callable/planner'
export { setWriteThroughMode, pushVisitToCamelo } from './callable/writeThrough'
export {
  listNativeOpenShifts,
  claimNativeOpenShift,
  requestShiftHandoff,
  releaseVisitToOpenShifts,
} from './callable/openShiftsNative'
export {
  reportVisitRunningLate,
  approveShiftCascade,
  undoShiftCascade,
  dismissShiftCascade,
} from './callable/shiftCascade'
export { onShiftOverrunSweep } from './scheduled/shiftOverruns'
