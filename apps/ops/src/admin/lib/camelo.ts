import { httpsCallable } from 'firebase/functions'
import type {
  AddCameloClientNoteInput,
  AddCameloClientNoteResult,
  AllowedDatabaseId,
  PrepareLeadForCameloResult,
  PushLeadToCameloInput,
  PushLeadToCameloResult,
  UpdateCameloJobSiteNoteInput,
  UpdateCameloJobSiteNoteResult,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsFunctions } from './firebase'

export async function prepareLeadForCamelo(params: {
  bookingId: string
  addressOverride?: string
}): Promise<PrepareLeadForCameloResult> {
  const fn = httpsCallable<
    { bookingId: string; addressOverride?: string; databaseId: AllowedDatabaseId },
    PrepareLeadForCameloResult
  >(getOpsFunctions(), 'prepareLeadForCamelo')
  const result = await fn({ ...params, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function pushLeadToCamelo(payload: PushLeadToCameloInput): Promise<PushLeadToCameloResult> {
  const fn = httpsCallable<PushLeadToCameloInput & { databaseId: AllowedDatabaseId }, PushLeadToCameloResult>(
    getOpsFunctions(),
    'pushLeadToCamelo',
  )
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function addCameloClientNote(payload: AddCameloClientNoteInput): Promise<AddCameloClientNoteResult> {
  const fn = httpsCallable<AddCameloClientNoteInput & { databaseId: AllowedDatabaseId }, AddCameloClientNoteResult>(
    getOpsFunctions(),
    'addCameloClientNote',
  )
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function updateCameloJobSiteNote(
  payload: UpdateCameloJobSiteNoteInput,
): Promise<UpdateCameloJobSiteNoteResult> {
  const fn = httpsCallable<
    UpdateCameloJobSiteNoteInput & { databaseId: AllowedDatabaseId },
    UpdateCameloJobSiteNoteResult
  >(getOpsFunctions(), 'updateCameloJobSiteNote')
  const result = await fn({ ...payload, databaseId: getOpsDatabaseId() })
  return result.data
}
