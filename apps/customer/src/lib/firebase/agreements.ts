import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase/firebase'
import {
  normalizeDatabaseId,
  type AgreementAnswers,
  type AgreementLanguage,
  type AllowedDatabaseId,
  type PublicAgreementView,
} from '@freshnest/shared'

function currentDatabaseId(): AllowedDatabaseId {
  return normalizeDatabaseId(import.meta.env.VITE_FIRESTORE_DB_ID)
}

export interface SignAgreementPayload {
  token: string
  language?: AgreementLanguage
  answers: AgreementAnswers
  access: {
    doorCode: string
    alarmCode: string
    keyLocation: string
    accessNotes: string
  }
  consentESign: true
  consentTerms: true
  signedName: string
  website?: string
}

export interface SignAgreementResult {
  ok: true
  alreadySigned: boolean
  agreementId: string
  signedAtIso: string
}

export async function fetchAgreementForSigning(token: string): Promise<PublicAgreementView> {
  const fn = httpsCallable<{ token: string; databaseId: AllowedDatabaseId }, PublicAgreementView>(
    functions,
    'getAgreementForSigning',
  )
  const result = await fn({ token, databaseId: currentDatabaseId() })
  return result.data
}

export async function submitSignedAgreement(payload: SignAgreementPayload): Promise<SignAgreementResult> {
  const fn = httpsCallable<SignAgreementPayload & { databaseId: AllowedDatabaseId }, SignAgreementResult>(
    functions,
    'signAgreement',
  )
  const result = await fn({ ...payload, databaseId: currentDatabaseId() })
  return result.data
}
