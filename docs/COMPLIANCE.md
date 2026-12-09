# Fresh Nest Co. — Compliance Reference

**Version:** 2.7 | **Updated:** 2026-12-09 (Added `scheduleAttendance` server-only Ops collection & Ontario ESA / PIPEDA medical-privacy policy for P3-E47, owner-authorized)
**Status:** Active — Reference before writing any form, email, SMS, or Firestore operation

> [!IMPORTANT]
> This document governs all data collection, communication, accessibility, and security decisions. Read in full before implementing any feature involving user data, email, SMS, or Firestore writes.

---

## 1. CASL — Canadian Anti-Spam Legislation

### Scope
CASL applies to all Commercial Electronic Messages (CEMs) sent to clients or prospects, including marketing emails and promotional SMS messages.

### Explicit Opt-In Rules

| Rule | Detail |
|---|---|
| **Marketing emails** | Explicit opt-in required before sending any marketing or promotional content |
| **Opt-in checkbox** | Must be **unchecked by default** — pre-checked consent is non-compliant |
| **Consent wording** | Must clearly state what the user is opting into (e.g., "I agree to receive promotional emails about Fresh Nest Co. services") |
| **Unsubscribe** | Required in every marketing email — one-click mechanism |
| **Consent timestamp** | If marketing opt-in is selected, store `consentTimestamp` on the booking Firestore document |

### Transactional Exemption

> [!NOTE]
> Booking **confirmation emails and SMS** are transactional messages and are **exempt from CASL opt-in requirements**. They may always be sent after a booking is completed, regardless of marketing consent status.

| Message Type | CASL Opt-In Required? |
|---|---|
| Booking confirmation email | ❌ No — transactional |
| Booking confirmation SMS | ❌ No — transactional |
| Service reminder email | ✅ Yes — marketing |
| Promotional discount email | ✅ Yes — marketing |
| "We miss you" re-engagement email | ✅ Yes — marketing |

### Booking Form Implementation

```tsx
// Correct CASL-compliant opt-in field
<label class="flex items-center gap-3 min-h-[48px]">
  <input
    type="checkbox"
    id="marketingConsent"
    defaultChecked={false}          // ← Must be unchecked by default
    {...register('marketingConsent')}
  />
  <span class="font-body text-base text-charcoal">
    I agree to receive promotional emails from Fresh Nest Co.
    I can unsubscribe at any time.
  </span>
</label>
```

### Firestore Consent Storage

When `marketingConsent === true`, the booking document must include:

```ts
{
  marketingConsent: true,
  consentTimestamp: Timestamp.now(),   // ← Required — do not omit
  consentMethod: 'booking-form-v2',
}
```

When `marketingConsent === false` or unchecked, omit `consentTimestamp` entirely — do not store `null`.

---

## 2. Data Privacy — PIPEDA (Federal) & Quebec Law 25 (Bill 64)

### PIPEDA — Personal Information Protection and Electronic Documents Act

Applies to all personal data collected from clients across all provinces.

| Requirement | Implementation |
|---|---|
| **Minimal collection** | Collect only fields required to perform the service (name, email, phone, address, service details) |
| **Storage location** | All client PII stored only in Firestore — never in `localStorage`, `sessionStorage`, or client-side state that persists across sessions |
| **No third-party sharing** | Client PII is never passed to third-party analytics, advertising, or data broker services |
| **Data retention** | Booking records retained **7 years** for tax and business record purposes |
| **Access control** | Office access to booking data requires Firebase Auth and an `owner` or `manager` role claim (Phase 5; roles per ADR-017). Only an Owner can grant or revoke office access, and every role change is written to `auditLog` |
| **Breach notification** | Any suspected data breach must be escalated to a human within 24 hours — AI agents must never attempt to resolve a breach autonomously |

### Quebec Law 25 (Bill 64) — Sophie Persona (Snye QC)

> [!WARNING]
> Clients in Quebec (including Sophie Tremblay-Gagnon in Snye, QC) are subject to Quebec's Law 25, which has stricter requirements than PIPEDA.

| Requirement | Detail |
|---|---|
| **Explicit consent** | Explicit consent required for collection and use of personal information — not bundled with terms of service |
| **Language** | Consent must be presented in French for Quebec clients (Sophie's booking is in French — this is satisfied by the bilingual form) |
| **Purpose limitation** | Data collected may only be used for the stated purpose (fulfilling the cleaning service) |
| **Right to access** | Quebec clients have the right to request access to their data — contact email must be visible |
| **Right to withdrawal** | Clients may withdraw consent at any time; withdrawal stops future marketing communications |
| **Privacy impact assessment** | Required before launching any new data collection feature affecting Quebec clients |

### Client PII Handling Rules

```
✅ Allowed:
  - Store name, email, phone, address in Firestore bookings collection
  - Use email and phone for transactional confirmations
  - Store language preference to drive email/SMS language

❌ Prohibited:
  - Storing PII in localStorage or sessionStorage
  - Logging PII to browser console or external logging services
  - Passing client email or phone to any third-party service not essential to the booking flow
  - Using client data for AI training without explicit consent
```

### Client E-Agreements, Electronic Signatures & Access Codes (P3-E39 / ADR-021, Owner-Approved 2026-11-20)

| Requirement | Policy & Implementation |
|---|---|
| **Electronic signature consent** | Signing requires three separate, unchecked-by-default controls: (1) explicit consent to sign electronically and to retention of signing evidence under PIPEDA and Quebec Law 25, (2) explicit acceptance of the service details and terms, and (3) typed full name. |
| **Signing evidence** | Stored append-only in `agreements/{id}/signatures/{sigId}`: typed name, server timestamp, first-hop IP address, user agent, signing language, template `versionId`, and SHA-256 `documentHash` of the exact canonical rendered text. |
| **Restricted access codes** | Door codes, alarm codes, and key locations are write-only from `/agreement/:token` into `agreements/{id}/private/access` (Owner/Manager read-only via `isOffice()`). They are **strictly excluded** from `agreements/{id}`, `signatures/`, PDFs, emails, audit logs, and every public callable response. |
| **Retention vs. deletion requests** | Signed agreements and legal evidence are retained for `settings/policy.agreementRetentionYears` (**7 years**). On a client privacy/deletion request, an Owner executes `redactAgreementClientData` (audited with a required reason), which clears `private/access` and non-contract client answers while preserving the signed contract and legal evidence. |
| **No-public-prices exception (P3-E29)** | Public marketing and quote pages remain strictly price-free. Narrow exception approved 2026-11-20: private, `noindex` `/agreement/:token` pages and their signed PDFs display that specific client's agreed rate and fees from Firestore (`agreement.` excluded in `noPricing.test.ts`; dollar figures are never hardcoded in `en.json`/`fr.json`). |
| **Token privacy** | Signing links use 32-byte random base64url tokens; only `sha256(token)` is stored, raw tokens are never logged, and Analytics strips `/agreement/<token>` to `/agreement/:token`. |

### Sales Pipeline — Non-Office Lead Owner Access (P3-E40, Owner-Approved 2026-11-23)

| Requirement | Policy & Implementation |
|---|---|
| **Purpose limitation & least privilege** | Direct Firestore reads of `bookings` remain strictly Office-only (`owner`/`manager`) plus the customer's own records. Non-office lead owners (`cleaner`, `lead`, `supervisor`, `contractor`) access **only leads explicitly assigned to their email** through server callables (`listMyLeads`, `getMyLead`, `updateMyLead`, `addMyLeadNote`). |
| **Address minimization** | Server callables return client name, phone, email, language, service details, and notes for assigned leads. Full street address is returned **only** when `pipeline.needsSiteVisit === true` or `pipeline.stage === 'site_visit'`; otherwise only the area/city is returned. Payment/Stripe fields, marketing consent, and unassigned or other owners' leads are never exposed. |
| **Action scope & audit trail** | Non-office owners may log contact notes, update follow-up dates, record internal quote amounts (never shown publicly per P3-E29), and advance stages through `contacted`, `site_visit`, `quoted`, and `lost`. Marking `won` (confirming bookings / creating Dispatch jobs) and reassigning leads remain Office-only. Every write stamps `lastChange` (`source: 'staff_app'`) and is recorded in `auditLog`. |

### Ops Hub Data, Visit Photos & Retention (P3-E41 / ADR-022, Owner-Approved 2026-11-23)

| Requirement | Policy & Implementation |
|---|---|
| **Server-only collections** | All 12 `schedule*` collections (`scheduleAttendance`, `scheduleChangeLog`, `scheduleCleanerTokens`, `scheduleClientRates`, `scheduleFeedback`, `scheduleInvoiced`, `scheduleLiveHandled`, `schedulePlaces`, `scheduleSettings`, `scheduleSnapshots`, `scheduleSoloOk`, `scheduleVisitPhotos`) are denied to all client SDKs (`allow read, write: if false` in `firestore.rules` & `firestore.dev.rules`) and accessed solely through `functions-ops` (`scheduleApi`) via the Admin SDK. |
| **Employee attendance privacy & retention (P3-E47, Ontario ESA / PIPEDA)** | `scheduleAttendance` is strictly office-only (`owner` / `manager` via live `admins/{email}`; cleaners refused with `403` and never shown records on `/me/*`). Stores operational absence metadata only — never medical diagnoses, symptoms, or doctor notes (inline reminder in UI per Ontario ESA Bill 190 & PIPEDA minimal collection). Soft-delete only (`removedAt`/`removedBy`, no auto-TTL, 7-year HR retention). |
| **Unified office auth & instant revocation** | Office access to `ops.freshnestco.ca` uses `freshnest-aa51e` Firebase Auth Google Sign-In verified on the server against the live `admins/{email}` allowlist (`owner` or `manager`, ADR-017). Removing an account in Admin → Team & Roles revokes Ops Hub payroll/invoicing access immediately. |
| **Encrypted cleaner tokens** | Cleaner Camelo tokens in `scheduleCleanerTokens` are encrypted at rest with AES-256-GCM (HKDF key derived from `CAMELO_TOKEN`), never returned to browsers, and auto-deleted by Firestore TTL on `expireAt`. |
| **Visit photo privacy & 1-year retention** | Before/after visit photos live in the private GCS bucket `freshnest-aa51e-schedule-photos` (`us-central1`, uniform bucket-level access, public-access-prevention) with a 365-day object lifecycle rule, paired with a 1-year Firestore TTL on `scheduleVisitPhotos.expireAt`. Bucket object paths (`visits/...`) are never sent to browsers; cleaners may only view photos on their own visits. |
| **Timesheet change-log retention (Ontario ESA)** | `scheduleChangeLog` retains every timesheet approval/edit record for **3 years** (Ontario Employment Standards Act) via Firestore TTL on `expireAt`. |
| **Backups** | Because `schedule*` collections live in `freshnest-aa51e/(default)`, they are automatically covered by W0-5 native daily/weekly backups and `onDailyFirestoreExport`. |

### Won Lead → Camelo Bridge (P3-E42, Owner-Approved 2026-11-25)

| Requirement | Policy & Implementation |
|---|---|
| **Office-only authorization** | All four bridge callables (`prepareLeadForCamelo`, `pushLeadToCamelo`, `addCameloClientNote`, `updateCameloJobSiteNote`) enforce `requireOffice` (`owner` or `manager`). Public booking intake is forbidden from forging `camelo` metadata (`!('camelo' in request.resource.data)`). |
| **Restricted access code isolation** | `agreements/{id}/private/access` door/alarm codes are **never** read or copied into Camelo `jobSite.note` or `CLIENT` comments. Job site notes pre-fill strictly from intake `bookings.notes` and home basics, and are reviewed/edited by Lauren or Ryan before sending. |
| **Address-only geocoding** | OpenStreetMap Nominatim lookups (`functions/src/lib/geocode.ts`, reusing `schedulePlaces` cache per FNC decision 0009) transmit **only** the street address — never client name, email, or phone. |
| **Staging isolation (`freshnest-dev`)** | Requests targeting `databaseId === 'freshnest-dev'` never write to production Camelo (`dryRun: true` safe preview), preventing test leads from polluting live Camelo workspaces. |
| **Audit attribution** | Every Camelo sync and post-sync note update stamps `bookings/{id}.lastChange` (`source: 'admin'`) watched by `auditBookings`, and Camelo `CLIENT` comments append `(<email>, via Fresh Nest)` since Camelo records the workspace API token account as author. |

---

## 3. Operational & Accessibility Rules

These rules derive from persona requirements and Canadian accessibility law.

### Phone Number Visibility (Margaret — P3)

> [!IMPORTANT]
> The business phone number must appear in the **navbar AND footer** on every page, rendered as a tappable `tel:` link. Plain text phone numbers are non-compliant.

```html
<!-- ✅ Correct — tappable tel: link -->
<a href="tel:+16138618812" class="font-body text-base text-slate-brand">
  (613) 861-8812
</a>

<!-- ❌ Incorrect — non-tappable plain text -->
<span>(613) 861-8812</span>
```

### Form Accessibility (WCAG 2.1 AA)

| Rule | Requirement |
|---|---|
| **Visible labels** | Every form field must have a visible `<label>` element — placeholder-only labels are prohibited |
| **Label association** | Labels must be associated via `htmlFor` / `id` pairing or wrapping |
| **Error messages** | Validation errors must appear adjacent to the relevant field, in text (not colour alone) |
| **Focus indicators** | Focus rings must be visible — do not remove default outlines without replacement |
| **Required fields** | Required fields must be indicated visually and programmatically (`aria-required="true"`) |

### Text Size (Margaret — P3)

| Rule | Value |
|---|---|
| **Minimum body text** | 16px (`text-base` in Tailwind) — applies across all viewport sizes |
| **Minimum label text** | 14px (`text-sm`) — labels only, not body copy |
| **Do not** | Use `text-xs` or `text-sm` for body copy, instructions, or form help text |

### Touch Targets (Margaret — P3)

| Rule | Value |
|---|---|
| **Minimum height** | 48px on all interactive elements (buttons, links, inputs, selects, checkboxes) |
| **Minimum width** | 48px on icon-only interactive elements |
| **Tailwind class** | `min-h-[48px]` — apply to all `<button>`, `<a>`, and `<input>` elements |

### Colour Contrast (WCAG 2.1 AA)

| Rule | Value |
|---|---|
| **Normal text** | Minimum 4.5:1 contrast ratio |
| **Large text (18px+ bold or 24px+)** | Minimum 3:1 contrast ratio |
| **UI components** | Minimum 3:1 for borders and interactive states |
| **Tool** | Verify with WebAIM Contrast Checker before shipping |

---

## 4. Firestore Security Rules Policy

> [!CAUTION]
> `firestore.rules` changes require **human review and approval** before deployment. AI agents must **never modify `firestore.rules` autonomously**.

### Rule Governance

| Rule | Policy |
|---|---|
| **Autonomous modification** | AI agents are prohibited from modifying `firestore.rules` or `storage.rules` without explicit human approval |
| **Production deployment (ADR-018)** | Rules and indexes deploy automatically on merge to `main` via the `rules` job in `firebase-deploy.yml`, gated on the full Firestore + Storage emulator test suite passing. Merging a PR that modifies `firestore.rules` / `storage.rules` is the explicit human approval. `deploy-rules.yml` stays available for manual re-deploys. |
| **Human escalation** | Any required security rule change must be written as a proposal and explicitly called out for human sign-off in the PR |

### Production Rules Policy (Post Phase 5)

```
Production firestore.rules must enforce:
  - Unauthenticated users: READ bookings → denied
  - Unauthenticated users: WRITE bookings → allowed (validated booking creation only; cannot forge pipeline or camelo)
  - Unauthenticated users: READ/WRITE all other sensitive collections → denied (public read only on approved reviews, published galleryPairs, and referrals)
  - Authenticated office users (role claim owner or manager): full office access per collection rules
  - The admins allowlist: no client writes; changed only by the setUserRole function (Owners only)
  - Server-only collections (auditLog, settings/policy, agreements, agreementTemplates, all 12 schedule* collections): client writes denied (schedule* also denies all client reads)
  - No wildcard allow: read, write rules in production
```

### Development Rules Policy

`firestore.dev.rules` is deployed only to the `freshnest-dev` database for development and preview testing. It must never be deployed to the `(default)` production database.

### Collections and Write Access Summary

| Collection | Public Access | Staff / Customer Access | Office Access (`owner` / `manager`) | Notes |
|---|---|---|---|---|
| `bookings` | Create only (validated; no `pipeline` or `camelo`) | Customer reads own & cancels (`status: 'cancelled'` only); non-office lead owners use callables | Read, create (phone/walk-in), update | Delete denied (`false`) |
| `bookings/{id}/leadNotes` | ❌ None | Non-office lead owners via callables | Read & create (append-only) | Update & delete denied (`false`) |
| `admins` | ❌ None | Own entry read only | Read all (Team & roles) | Server-only writes (`setUserRole`, Owners only); also gates `ops.freshnestco.ca` |
| `reviews` | Read approved; create pending (`approved: false`) | — | Read all, moderate (update) | Delete denied (`false`) |
| `referrals` | Read (code validation) | — | Read & write | — |
| `staff` | ❌ None | Own doc read & scoped self-update (`constraints`, `preferences`, non-earnings `financials`, `compliance`) | Read & update | Create server-only (`onStaffRegistered`); delete denied |
| `jobs` | ❌ None | Assigned cleaner read & scoped job-execution update | Read, create, update | Delete denied (`false`) |
| `payRates` | ❌ None | ❌ None | Read & create (immutable) | Update & delete denied (`false`) |
| `auditLog` | ❌ None | ❌ None | Read only | Server-only writes (triggers/callables); immutable |
| `checklistTemplates` | ❌ None | Staff read (`isStaff()`) | Read, create, update, delete | — |
| `galleryPairs` | Read published | — | Full read/write | Images in `storage.rules` `gallery/**` |
| `notifications/{uid}/messages` | ❌ None | Own messages read & mark `read: true` only | — | Create & delete server-only |
| `customers/{uid}` | ❌ None | Own doc read & write | — | Customer portal profile |
| `settings/policy` (+ `history/`) | ❌ None | `isStaff()` reads `policy` | Office reads `history/` | Writes Owner-only via `updatePolicySettings` callable |
| `agreements` (+ `signatures/`, `private/`) | ❌ None (signed-out access via App Check callables only) | ❌ None | Read only | Server-only writes (P3-E39 / ADR-021); `private/access` restricted |
| `agreementTemplates` (+ `versions/`) | ❌ None | ❌ None | Read only | Server-only writes |
| `schedule*` (12 Ops Hub collections) | ❌ None | ❌ None | ❌ None via client SDK | Strictly server-only (`allow read, write: if false`); accessed via `functions-ops` (`scheduleApi`) & `functions/` (`schedulePlaces`) Admin SDK |

### Data Routing

- Production database ID: `(default)` — set via `VITE_FIRESTORE_DB_ID`
- Development database ID: `freshnest-dev` — set via `VITE_FIRESTORE_DB_ID` in `.env.local`
- Database IDs must never be hardcoded in component or service code — only in app Firebase entrypoints (`apps/customer/src/lib/firebase/firebase.ts`, `apps/fsm/src/lib/firebase.ts`) and explicitly documented server scripts/functions

---

## 5. Compliance Checklist

Run before closing any Phase C ticket involving data collection, email, SMS, or forms:

### CASL
- [ ] Marketing email opt-in checkbox is unchecked by default
- [ ] Opt-in checkbox has clear consent language
- [ ] If `marketingConsent === true`, `consentTimestamp` is stored on booking document
- [ ] Unsubscribe link is present in all marketing email templates
- [ ] Booking confirmation emails are not gated by marketing consent

### PIPEDA / Quebec Law 25
- [ ] No client PII stored in `localStorage` or `sessionStorage`
- [ ] Quebec client data collection has explicit consent mechanism
- [ ] French-language consent presented for Quebec clients
- [ ] Data retention policy documented for new collections
- [ ] No PII passed to non-essential third-party services

### Accessibility (WCAG 2.1 AA)
- [ ] Phone number in nav and footer as `<a href="tel:...">` link
- [ ] All form inputs have visible `<label>` elements
- [ ] All body text is 16px or larger
- [ ] All interactive elements have 48px minimum height
- [ ] All text/background pairs pass 4.5:1 contrast ratio
- [ ] Focus indicators are visible on all interactive elements
- [ ] No horizontal scroll at 768px viewport

### Firestore Security
- [ ] No changes to `firestore.rules` without human approval
- [ ] Database ID not hardcoded outside `src/lib/firebase.ts`
- [ ] No wildcard allow rules deployed to production
- [ ] Office (Owner / Manager) access to sensitive collections requires Firebase Auth and an office role claim

---

*End of Compliance Reference — maintained by human owners. AI agents must not modify security rules or consent flows without explicit instruction.*
