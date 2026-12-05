import { httpsCallable } from 'firebase/functions'
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore'
import { getDownloadURL, ref } from 'firebase/storage'
import type {
  AgreementAccessRecord,
  AgreementLanguage,
  AgreementLinkValidityDays,
  AgreementParty,
  AgreementRecord,
  AgreementSignature,
  AgreementTerms,
  AgreementType,
  AllowedDatabaseId,
} from '@freshnest/shared'
import { getOpsDatabaseId, getOpsDb, getOpsFunctions, getOpsStorage } from './firebase'

// Client signing links always live on the public customer site (`www.freshnestco.ca/agreement/:token`),
// never on the internal `ops.freshnestco.ca` origin (ADR-024).
function customerSigningOrigin(): string {
  return (import.meta.env.VITE_CUSTOMER_SITE_URL ?? '').trim().replace(/\/+$/, '') || 'https://www.freshnestco.ca'
}

export interface CreateAgreementPayload {
  type: AgreementType
  language: AgreementLanguage
  party: AgreementParty
  terms: Partial<AgreementTerms> & {
    serviceType: AgreementTerms['serviceType']
    frequency: AgreementTerms['frequency']
    startDate: string
    rateType: AgreementTerms['rateType']
    rateCents: number
    taxExempt: boolean
  }
  linkValidityDays: AgreementLinkValidityDays
  sendEmail: boolean
}

export interface CreateAgreementResult {
  agreementId: string
  signingUrl: string
  expiresAtIso: string
  emailSent: boolean
}

export async function createClientAgreement(payload: CreateAgreementPayload): Promise<CreateAgreementResult> {
  const fn = httpsCallable<
    CreateAgreementPayload & { databaseId: AllowedDatabaseId; origin: string },
    CreateAgreementResult
  >(getOpsFunctions(), 'createAgreement')
  const result = await fn({
    ...payload,
    databaseId: getOpsDatabaseId(),
    origin: customerSigningOrigin(),
  })
  return result.data
}

export async function reissueClientAgreementLink(params: {
  agreementId: string
  linkValidityDays: AgreementLinkValidityDays
  sendEmail: boolean
}): Promise<CreateAgreementResult> {
  const fn = httpsCallable<
    {
      agreementId: string
      linkValidityDays: AgreementLinkValidityDays
      sendEmail: boolean
      databaseId: AllowedDatabaseId
      origin: string
    },
    CreateAgreementResult
  >(getOpsFunctions(), 'reissueAgreementLink')
  const result = await fn({
    ...params,
    databaseId: getOpsDatabaseId(),
    origin: customerSigningOrigin(),
  })
  return result.data
}

export async function expireClientAgreement(params: {
  agreementId: string
  reason?: string
}): Promise<{ success: boolean; agreementId: string }> {
  const fn = httpsCallable<
    { agreementId: string; reason?: string; databaseId: AllowedDatabaseId },
    { success: boolean; agreementId: string }
  >(getOpsFunctions(), 'expireAgreement')
  const result = await fn({ ...params, databaseId: getOpsDatabaseId() })
  return result.data
}

export async function redactClientAgreementData(params: {
  agreementId: string
  reason: string
}): Promise<{ success: boolean; agreementId: string }> {
  const fn = httpsCallable<
    { agreementId: string; reason: string; databaseId: AllowedDatabaseId },
    { success: boolean; agreementId: string }
  >(getOpsFunctions(), 'redactAgreementClientData')
  const result = await fn({ ...params, databaseId: getOpsDatabaseId() })
  return result.data
}

/** Office-only read of all client agreements, newest first (enforced by firestore.rules). */
export async function listAgreements(): Promise<Array<AgreementRecord & { id: string }>> {
  const q = query(collection(getOpsDb(), 'agreements'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AgreementRecord) }))
}

/** Office-only read of append-only signatures for an agreement. */
export async function getAgreementSignatures(agreementId: string): Promise<Array<AgreementSignature & { id: string }>> {
  const q = query(collection(getOpsDb(), 'agreements', agreementId, 'signatures'), orderBy('signedAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as AgreementSignature) }))
}

/** Office-only read of restricted access record (`private/access`). */
export async function getAgreementAccessRecord(agreementId: string): Promise<AgreementAccessRecord | null> {
  const snap = await getDoc(doc(getOpsDb(), 'agreements', agreementId, 'private', 'access'))
  return snap.exists() ? (snap.data() as AgreementAccessRecord) : null
}

/** Office-only signed PDF download URL (enforced by storage.rules). */
export async function getAgreementPdfDownloadUrl(pdfPath: string): Promise<string> {
  return getDownloadURL(ref(getOpsStorage(), pdfPath))
}
