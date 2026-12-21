import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import type {
  AllowedDatabaseId,
  CameloMasterImportPlan,
  ClientRecord,
  SitePrivateAccess,
  SiteRecord,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions } from './firebase'

export interface ApplyScheduleChangePayload {
  collection: 'clients' | 'sites' | 'visits' | 'assignments' | 'timeEvents'
  docId?: string
  action: 'create' | 'update' | 'softDelete'
  expectedRev?: number
  patch?: Record<string, unknown>
  reason?: string | null
  idempotencyKey?: string
}

export interface ApplyScheduleChangeResponse {
  collection: ApplyScheduleChangePayload['collection']
  docId: string
  action: ApplyScheduleChangePayload['action']
  rev: number
  idempotent: boolean
}

export interface UpsertSiteAccessPayload {
  siteId: string
  doorCode?: string | null
  alarmCode?: string | null
  lockboxNote?: string | null
  keyLocation?: string | null
  reason?: string | null
}

export interface SetStaffPayRatePayload {
  staffUid: string
  effectiveFrom: string
  hourlyRateCents: number
  reason?: string | null
}

export interface SetStaffPayRateResponse {
  staffUid: string
  effectiveFrom: string
  hourlyRateCents: number
  currentHourlyRateCents: number | null
  historyCount: number
}

export interface LinkStaffCameloPayload {
  staffUid: string
  cameloEmployeeId: string | null
  reason?: string | null
}

export interface ImportCameloMasterResponse {
  dryRun: boolean
  summary: CameloMasterImportPlan['summary']
  unmatchedUsers: CameloMasterImportPlan['unmatchedUsers']
  conflicts: CameloMasterImportPlan['conflicts']
  applied: {
    clientsCreated: number
    clientsUpdated: number
    sitesCreated: number
    sitesUpdated: number
    staffLinked: number
  }
}

export async function applyScheduleChange(
  payload: ApplyScheduleChangePayload,
): Promise<ApplyScheduleChangeResponse> {
  const fn = httpsCallable<
    ApplyScheduleChangePayload & { databaseId: AllowedDatabaseId },
    ApplyScheduleChangeResponse
  >(getOpsFunctions(), 'applyScheduleChange')
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function upsertSiteAccessNote(
  payload: UpsertSiteAccessPayload,
): Promise<{ siteId: string; updated: true }> {
  const fn = httpsCallable<
    UpsertSiteAccessPayload & { databaseId: AllowedDatabaseId },
    { siteId: string; updated: true }
  >(getOpsFunctions(), 'upsertSiteAccessNote')
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function setStaffPayRate(payload: SetStaffPayRatePayload): Promise<SetStaffPayRateResponse> {
  const fn = httpsCallable<
    SetStaffPayRatePayload & { databaseId: AllowedDatabaseId },
    SetStaffPayRateResponse
  >(getOpsFunctions(), 'setStaffPayRate')
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function linkStaffCameloId(
  payload: LinkStaffCameloPayload,
): Promise<{ staffUid: string; cameloEmployeeId: string | null }> {
  const fn = httpsCallable<
    LinkStaffCameloPayload & { databaseId: AllowedDatabaseId },
    { staffUid: string; cameloEmployeeId: string | null }
  >(getOpsFunctions(), 'linkStaffCameloId')
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function importCameloMasterData(dryRun: boolean): Promise<ImportCameloMasterResponse> {
  const fn = httpsCallable<{ dryRun: boolean; databaseId: AllowedDatabaseId }, ImportCameloMasterResponse>(
    getOpsFunctions(),
    'importCameloMasterData',
  )
  const result = await fn({ dryRun, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function fetchNativeClients(): Promise<ClientRecord[]> {
  const snap = await getDocs(collection(getOpsDb(), 'clients'))
  return snap.docs
    .map((d): Record<string, unknown> & { id: string } => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
    .filter((d) => d.deletedAt == null)
    .map((d): ClientRecord => ({
      id: d.id,
      name: typeof d.name === 'string' ? d.name : 'Unnamed client',
      email: typeof d.email === 'string' ? d.email : null,
      phone: typeof d.phone === 'string' ? d.phone : null,
      language: d.language === 'fr' ? 'fr' : 'en',
      billingEmail: typeof d.billingEmail === 'string' ? d.billingEmail : null,
      payerName: typeof d.payerName === 'string' ? d.payerName : null,
      cameloClientId: typeof d.cameloClientId === 'string' ? d.cameloClientId : null,
      legacyClientKey: typeof d.legacyClientKey === 'string' ? d.legacyClientKey : null,
      billingRateHistory: Array.isArray(d.billingRateHistory) ? d.billingRateHistory : [],
      active: d.active !== false,
      rev: typeof d.rev === 'number' ? d.rev : 1,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export async function fetchNativeSites(): Promise<SiteRecord[]> {
  const snap = await getDocs(collection(getOpsDb(), 'sites'))
  return snap.docs
    .map((d): Record<string, unknown> & { id: string } => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
    .filter((d) => d.deletedAt == null)
    .map((d): SiteRecord => ({
      id: d.id,
      clientId: typeof d.clientId === 'string' ? d.clientId : null,
      name: typeof d.name === 'string' ? d.name : 'Unnamed site',
      address: typeof d.address === 'string' ? d.address : '',
      geoLat: typeof d.geoLat === 'number' ? d.geoLat : null,
      geoLong: typeof d.geoLong === 'number' ? d.geoLong : null,
      geoSource:
        d.geoSource === 'camelo' || d.geoSource === 'nominatim' || d.geoSource === 'manual' || d.geoSource === 'fallback'
          ? d.geoSource
          : null,
      cameloSiteId: typeof d.cameloSiteId === 'string' ? d.cameloSiteId : null,
      generalNotes: typeof d.generalNotes === 'string' ? d.generalNotes : null,
      active: d.active !== false,
      rev: typeof d.rev === 'number' ? d.rev : 1,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export async function fetchSitePrivateAccess(siteId: string): Promise<SitePrivateAccess | null> {
  const snap = await getDoc(doc(getOpsDb(), 'sites', siteId, 'private', 'access'))
  if (!snap.exists()) return null
  const d = snap.data() as Record<string, unknown>
  return {
    doorCode: typeof d.doorCode === 'string' ? d.doorCode : null,
    alarmCode: typeof d.alarmCode === 'string' ? d.alarmCode : null,
    lockboxNote: typeof d.lockboxNote === 'string' ? d.lockboxNote : null,
    keyLocation: typeof d.keyLocation === 'string' ? d.keyLocation : null,
    updatedAt: d.updatedAt,
    updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : null,
  }
}
