/**
 * P3-E56 (W1-1, W1-2, W1-3): Pure Master Records Domain — Clients, Sites, Staff Pay Rates &
 * Idempotent Camelo Import Planner.
 *
 * Zero Firebase imports: synced automatically into `functions/src/shared/masterRecords.ts`
 * by `functions/scripts/sync-shared.cjs`.
 */

export type ClientLanguage = 'en' | 'fr'
export type BillingRateKind = 'hourly' | 'flat'
export type SiteGeoSource = 'camelo' | 'nominatim' | 'manual' | 'fallback'

export interface BillingRateEntry {
  /** Toronto calendar date `YYYY-MM-DD`. */
  effectiveFrom: string
  kind: BillingRateKind
  /** Integer cents per cleaner-hour (`hourly`) or per visit (`flat`) per ADR-020. */
  amountCents: number
  setAt: unknown
  setBy: string
  reason?: string | null
}

export interface StaffPayRateRecord {
  /** Toronto calendar date `YYYY-MM-DD`. */
  effectiveFrom: string
  /** Integer cents per hour (e.g. `2350` = `$23.50/hr`) per ADR-020. */
  hourlyRateCents: number
  setAt: unknown
  setBy: string
  reason: string | null
}

export interface ClientRecord {
  id: string
  name: string
  email: string | null
  phone: string | null
  language: ClientLanguage
  billingEmail: string | null
  payerName: string | null
  cameloClientId: string | null
  legacyClientKey: string | null
  billingRateHistory: BillingRateEntry[]
  active: boolean
  rev: number
}

export interface SiteRecord {
  id: string
  clientId: string | null
  name: string
  address: string
  geoLat: number | null
  geoLong: number | null
  geoSource: SiteGeoSource | null
  cameloSiteId: string | null
  generalNotes: string | null
  active: boolean
  rev: number
}

export interface SitePrivateAccess {
  doorCode: string | null
  alarmCode: string | null
  lockboxNote: string | null
  keyLocation: string | null
  updatedAt?: unknown
  updatedBy?: string | null
}

export const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/

export function normalizeMatchKey(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/**
 * Inserts or replaces an effective-dated rate entry (matched by `effectiveFrom`), returning
 * a new array sorted ascending by `effectiveFrom`.
 */
export function upsertEffectiveRate<T extends { effectiveFrom: string }>(
  history: readonly T[],
  next: T,
): T[] {
  const filtered = history.filter((item) => item.effectiveFrom !== next.effectiveFrom)
  return [...filtered, next].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}

/**
 * Resolves the active rate entry for a given Toronto calendar date (`YYYY-MM-DD`).
 * Returns the latest entry whose `effectiveFrom <= asOfDate`, or `null` if none applies.
 */
export function resolveEffectiveRate<T extends { effectiveFrom: string }>(
  history: readonly T[] | null | undefined,
  asOfDate: string,
): T | null {
  if (!history || history.length === 0) return null
  let best: T | null = null
  for (const entry of history) {
    if (entry.effectiveFrom <= asOfDate) {
      if (!best || entry.effectiveFrom >= best.effectiveFrom) {
        best = entry
      }
    }
  }
  return best
}

/**
 * Resolves the active hourly pay rate in integer cents on `asOfDate` (or latest entry if `asOfDate` omitted).
 */
export function resolveHourlyRateCents(
  history: readonly StaffPayRateRecord[] | null | undefined,
  asOfDate?: string,
): number | null {
  if (!history || history.length === 0) return null
  if (asOfDate) {
    return resolveEffectiveRate(history, asOfDate)?.hourlyRateCents ?? null
  }
  const sorted = [...history].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  return sorted[sorted.length - 1]?.hourlyRateCents ?? null
}

// ---------------------------------------------------------------------------
// Idempotent Camelo Master Data Import Planner (Read-only diff against Camelo)
// ---------------------------------------------------------------------------

export interface CameloImportClient {
  id: string
  name: string | null
  email: string | null
  phoneNumber: string | null
}

export interface CameloImportJobSite {
  id: string
  name: string | null
  address: string | null
  note: string | null
  geoLat: number | null
  geoLong: number | null
  clientId: string | null
}

export interface CameloImportUser {
  id: string
  name: string | null
  email: string | null
  state: string | null
}

export interface ExistingStaffRef {
  uid: string
  email: string | null
  cameloEmployeeId: string | null
  firstName?: string | null
  lastName?: string | null
}

export interface PlannedClientAction {
  op: 'create' | 'update' | 'noop'
  docId: string
  expectedRev: number
  cameloClientId: string
  patch: Record<string, unknown>
}

export interface PlannedSiteAction {
  op: 'create' | 'update' | 'noop'
  docId: string
  expectedRev: number
  cameloSiteId: string
  patch: Record<string, unknown>
}

export interface PlannedStaffLink {
  uid: string
  cameloEmployeeId: string
  email: string | null
  cameloName: string | null
  op: 'link' | 'noop'
}

export interface UnmatchedCameloUser {
  cameloEmployeeId: string
  name: string | null
  email: string | null
}

export interface ImportConflict {
  kind: 'duplicate_camelo_staff'
  cameloEmployeeId: string
  detail: string
}

export interface CameloMasterImportPlan {
  clients: PlannedClientAction[]
  sites: PlannedSiteAction[]
  staffLinks: PlannedStaffLink[]
  unmatchedUsers: UnmatchedCameloUser[]
  conflicts: ImportConflict[]
  summary: {
    clientsToCreate: number
    clientsToUpdate: number
    clientsUnchanged: number
    sitesToCreate: number
    sitesToUpdate: number
    sitesUnchanged: number
    staffToLink: number
    staffAlreadyLinked: number
    staffUnmatched: number
    conflicts: number
  }
}

export function deterministicCameloClientDocId(cameloClientId: string): string {
  const safe = cameloClientId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 96)
  return `camelo-c-${safe}`
}

export function deterministicCameloSiteDocId(cameloSiteId: string): string {
  const safe = cameloSiteId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 96)
  return `camelo-s-${safe}`
}

/**
 * Pure idempotent planner: compares Camelo clients, jobSites, and active users against
 * existing Firestore `clients`, `sites`, and `staff` records.
 *
 * Guarantees:
 * - Re-running on unchanged data produces `noop` for every record (zero writes, zero duplicates).
 * - Never overwrites `sites/{id}/private/access` or `staff.payRateHistory`.
 * - Preserves existing `generalNotes` on `sites` if already populated.
 */
export function planCameloMasterImport(params: {
  cameloClients: readonly CameloImportClient[]
  cameloSites: readonly CameloImportJobSite[]
  cameloUsers: readonly CameloImportUser[]
  existingClients: readonly ClientRecord[]
  existingSites: readonly SiteRecord[]
  existingStaff: readonly ExistingStaffRef[]
}): CameloMasterImportPlan {
  const { cameloClients, cameloSites, cameloUsers, existingClients, existingSites, existingStaff } = params

  const clientByCameloId = new Map<string, ClientRecord>()
  const clientByEmail = new Map<string, ClientRecord>()
  const clientByName = new Map<string, ClientRecord>()
  for (const c of existingClients) {
    if (c.cameloClientId) clientByCameloId.set(c.cameloClientId, c)
    const emailKey = normalizeMatchKey(c.email)
    if (emailKey && !clientByEmail.has(emailKey)) clientByEmail.set(emailKey, c)
    const nameKey = normalizeMatchKey(c.name)
    if (nameKey && !clientByName.has(nameKey)) clientByName.set(nameKey, c)
  }

  const cameloClientIdToNativeDocId = new Map<string, string>()
  const clients: PlannedClientAction[] = []

  for (const cc of cameloClients) {
    const cleanName = (cc.name ?? '').trim() || 'Unnamed client'
    const cleanEmail = cc.email ? cc.email.trim().toLowerCase() : null
    const cleanPhone = cc.phoneNumber ? cc.phoneNumber.trim() : null

    const existing =
      clientByCameloId.get(cc.id) ??
      (cleanEmail ? clientByEmail.get(cleanEmail) : undefined) ??
      clientByName.get(normalizeMatchKey(cleanName))

    if (!existing) {
      const docId = deterministicCameloClientDocId(cc.id)
      cameloClientIdToNativeDocId.set(cc.id, docId)
      clients.push({
        op: 'create',
        docId,
        expectedRev: 0,
        cameloClientId: cc.id,
        patch: {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          language: 'en',
          billingEmail: cleanEmail,
          payerName: null,
          cameloClientId: cc.id,
          legacyClientKey: cleanName,
          billingRateHistory: [],
          active: true,
        },
      })
      continue
    }

    cameloClientIdToNativeDocId.set(cc.id, existing.id)
    const patch: Record<string, unknown> = {}
    if (existing.cameloClientId !== cc.id) patch.cameloClientId = cc.id
    if (!existing.email && cleanEmail) patch.email = cleanEmail
    if (!existing.phone && cleanPhone) patch.phone = cleanPhone
    if (!existing.legacyClientKey) patch.legacyClientKey = cleanName

    clients.push({
      op: Object.keys(patch).length > 0 ? 'update' : 'noop',
      docId: existing.id,
      expectedRev: existing.rev,
      cameloClientId: cc.id,
      patch,
    })
  }

  const siteByCameloId = new Map<string, SiteRecord>()
  const siteByClientAndAddr = new Map<string, SiteRecord>()
  for (const s of existingSites) {
    if (s.cameloSiteId) siteByCameloId.set(s.cameloSiteId, s)
    const key = `${s.clientId ?? ''}|${normalizeMatchKey(s.address)}`
    if (s.address && !siteByClientAndAddr.has(key)) siteByClientAndAddr.set(key, s)
  }

  const sites: PlannedSiteAction[] = []
  for (const cs of cameloSites) {
    const cleanName = (cs.name ?? '').trim() || 'Unnamed site'
    const cleanAddress = (cs.address ?? '').trim()
    const cleanNote = cs.note && cs.note.trim().length > 0 ? cs.note.trim() : null
    const nativeClientId = cs.clientId ? (cameloClientIdToNativeDocId.get(cs.clientId) ?? null) : null
    const hasCoords = typeof cs.geoLat === 'number' && typeof cs.geoLong === 'number'

    const existing =
      siteByCameloId.get(cs.id) ??
      (cleanAddress ? siteByClientAndAddr.get(`${nativeClientId ?? ''}|${normalizeMatchKey(cleanAddress)}`) : undefined)

    if (!existing) {
      const docId = deterministicCameloSiteDocId(cs.id)
      sites.push({
        op: 'create',
        docId,
        expectedRev: 0,
        cameloSiteId: cs.id,
        patch: {
          clientId: nativeClientId,
          name: cleanName,
          address: cleanAddress,
          geoLat: hasCoords ? cs.geoLat : null,
          geoLong: hasCoords ? cs.geoLong : null,
          geoSource: hasCoords ? 'camelo' : null,
          cameloSiteId: cs.id,
          generalNotes: cleanNote,
          active: true,
        },
      })
      continue
    }

    const patch: Record<string, unknown> = {}
    if (existing.cameloSiteId !== cs.id) patch.cameloSiteId = cs.id
    if (!existing.clientId && nativeClientId) patch.clientId = nativeClientId
    if (!existing.address && cleanAddress) patch.address = cleanAddress
    if (existing.geoLat == null && existing.geoLong == null && hasCoords) {
      patch.geoLat = cs.geoLat
      patch.geoLong = cs.geoLong
      patch.geoSource = 'camelo'
    }
    if (!existing.generalNotes && cleanNote) patch.generalNotes = cleanNote

    sites.push({
      op: Object.keys(patch).length > 0 ? 'update' : 'noop',
      docId: existing.id,
      expectedRev: existing.rev,
      cameloSiteId: cs.id,
      patch,
    })
  }

  const staffByCameloId = new Map<string, ExistingStaffRef[]>()
  const staffByEmail = new Map<string, ExistingStaffRef>()
  for (const st of existingStaff) {
    if (st.cameloEmployeeId) {
      const list = staffByCameloId.get(st.cameloEmployeeId) ?? []
      list.push(st)
      staffByCameloId.set(st.cameloEmployeeId, list)
    }
    const emailKey = normalizeMatchKey(st.email)
    if (emailKey && !staffByEmail.has(emailKey)) staffByEmail.set(emailKey, st)
  }

  const staffLinks: PlannedStaffLink[] = []
  const unmatchedUsers: UnmatchedCameloUser[] = []
  const conflicts: ImportConflict[] = []

  for (const cu of cameloUsers) {
    if (cu.state && cu.state !== 'ACTIVE') continue
    const linked = staffByCameloId.get(cu.id)
    if (linked && linked.length > 1) {
      conflicts.push({
        kind: 'duplicate_camelo_staff',
        cameloEmployeeId: cu.id,
        detail: `Multiple staff profiles (${linked.map((s) => s.uid).join(', ')}) already share cameloEmployeeId ${cu.id}`,
      })
      continue
    }
    if (linked && linked.length === 1) {
      staffLinks.push({
        uid: linked[0].uid,
        cameloEmployeeId: cu.id,
        email: linked[0].email,
        cameloName: cu.name,
        op: 'noop',
      })
      continue
    }

    const emailKey = normalizeMatchKey(cu.email)
    const matched = emailKey ? staffByEmail.get(emailKey) : undefined
    if (matched) {
      if (matched.cameloEmployeeId && matched.cameloEmployeeId !== cu.id) {
        conflicts.push({
          kind: 'duplicate_camelo_staff',
          cameloEmployeeId: cu.id,
          detail: `Staff ${matched.uid} (${matched.email}) is already linked to Camelo user ${matched.cameloEmployeeId}, not ${cu.id}`,
        })
        continue
      }
      staffLinks.push({
        uid: matched.uid,
        cameloEmployeeId: cu.id,
        email: matched.email,
        cameloName: cu.name,
        op: 'link',
      })
    } else {
      unmatchedUsers.push({
        cameloEmployeeId: cu.id,
        name: cu.name,
        email: cu.email,
      })
    }
  }

  return {
    clients,
    sites,
    staffLinks,
    unmatchedUsers,
    conflicts,
    summary: {
      clientsToCreate: clients.filter((c) => c.op === 'create').length,
      clientsToUpdate: clients.filter((c) => c.op === 'update').length,
      clientsUnchanged: clients.filter((c) => c.op === 'noop').length,
      sitesToCreate: sites.filter((s) => s.op === 'create').length,
      sitesToUpdate: sites.filter((s) => s.op === 'update').length,
      sitesUnchanged: sites.filter((s) => s.op === 'noop').length,
      staffToLink: staffLinks.filter((s) => s.op === 'link').length,
      staffAlreadyLinked: staffLinks.filter((s) => s.op === 'noop').length,
      staffUnmatched: unmatchedUsers.length,
      conflicts: conflicts.length,
    },
  }
}
