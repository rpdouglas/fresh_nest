# Replacing Camelo inside `ops.freshnestco.ca` — Research, Audit & Recommendation

**Date:** 2026-12-12 · **Type:** research + architecture only (no code changed) · **Inputs:** web research on 8 FSM/workforce tools; code audit of `functions-ops/`, `functions/`, `apps/ops/`, `packages/shared/`; `FSM_MASTER_SPEC.md`, `GAP_ANALYSIS_2026-10-27.md`, ADR-022/024, ACTIVE_CYCLE, HANDOFF, firestore-schema §17.

> [!NOTE]
> **Evidence quality.** Competitor facts come from web-search summaries of vendor pages/reviews (directional, vendor-marketing biased). Code facts cite files I read. Items marked **⚠ verify** are inferences I could not confirm — Camelo's schema has introspection disabled (`functions-ops/src/routes/shifts.ts:9`), so the only confirmed Camelo surface is what our code already calls.

---

## 0. Executive summary

1. **Camelo is not just a data source — it is the scheduler.** Our code *reads* shifts/timesheets and *writes* only timesheet approvals/edits/comments, punches, and Won-lead → client/site/comment. **No code anywhere creates, edits, or recurs a shift.** Lauren/Ryan build the schedule in Camelo's UI; cleaners use Camelo's mobile app (or, for pilots, our `MyWeekView` via per-cleaner Camelo tokens). So "replacing Camelo" = building a **scheduler + crew app + master data**, not re-pointing reports.
2. **The reports layer is already the hard-won asset.** The 15 views, auto-approve engine, capacity engine, billing, attendance, invoicing are tested and encode your real rules. They consume Camelo-shaped `Shift`/`Timesheet` objects. **Biggest leverage move: a `ScheduleSource` adapter** that emits that exact shape from Fresh Nest data, so each report switches over without being rewritten.
3. **The existing roadmap (Waves A→B→C, ADR-022) is sound; I recommend four adjustments:**
   - **Step 0 (1 week): a Camelo usage inventory** — nobody has written down everything Lauren/Ryan/cleaners do in Camelo. Without it the cutover list is a guess.
   - **Build the data spine first** (`clients`, `sites`, `employees`, `visits`, `assignments`, append-only `timeEvents`) behind **one server-side write path** (`applyScheduleChange` with `rev`, still-open `W0-6`), *before* any UI.
   - **Cleaner PWA before office scheduler.** Time capture is the payroll-critical, highest-risk piece and needs the longest parallel-run; the office scheduler can be built while it runs.
   - **Run a Camelo write-API spike** (2 days): if Camelo mutations for shifts exist, a *write-through* bridge de-risks the transition (see §3.5). Introspection is disabled so this needs the Camelo docs (`docs.camelohq.com`) or support.
4. **Build-vs-keep honesty check.** At ~45–70 visits/week (FSM spec §2 scale check) the engineering cost of a full replacement is large relative to Camelo's subscription. The **business case is not cost** — it is one client record, no duplicate entry, drive-time/Akwesasne-aware scheduling, persona rules (ODSP/OSAP caps, blocked windows) Camelo cannot enforce, and per-visit billing. **Owner should confirm Camelo's price, contract end date and API/export terms first** (still open Q8 from 2026-10-27).
5. **PWA is viable** *because* you decided to record location only at check-in/out (foreground GPS works in PWAs). Don't build a native app unless the pilot shows iOS offline/push failures. Make **SMS the guaranteed channel**, web push the bonus.

---

## 1. Part 1 — Industry research & best practices

### 1.1 Tool landscape (what each is good for)

| Tool | Positioning | Notable practices worth copying | Gaps vs our need |
|---|---|---|---|
| **Camelo** | Shift/hourly workforce scheduling, time clock, timesheets | Drag-drop calendar, templates & recurring shifts, open shifts + swaps (manager-approved), availability/PTO, GPS/photo/Wi-Fi-verified clock, bulk timesheet approval, GraphQL API (confirmed in our code: `punches.attachment{geoLat,geoLong,photoToken,wifiSsid,wifiBssid}`) | Not cleaning-specific: no client/site master, no drive-time, no per-visit billing, no bilingual cleaner UX, ghost duplicate timesheets (we dedupe in `camelo.ts:98`) |
| **ZenMaid** | Residential maid services | Recurring engine (weekly/bi-weekly/monthly), **"Spotfinder"** (slot a new recurring client into existing routes), team pairing, checklists, SOS button, reminders | Closed system; no ODSP/OSAP rules; no FR cleaner app |
| **Jobber** | General field service | Recurring templates, "Find a Time" w/ drive-time, strong QuickBooks sync, two-way SMS, job costing | Editing one leg of a bi-weekly series causes anchor drift (known pain); general-tech vocabulary |
| **Housecall Pro** | All-in-one trades | Series vs single-occurrence edit scopes, multi-day segments, card-on-file | GPS/checklists gated to higher tiers |
| **Swept / CleanManager / Resort Cleaning** | Commercial cleaning | Site checklists, NFC/QR proof-of-attendance, inspections | Heavier than needed |
| **Connecteam** | Deskless workforce | GPS geofence + **auto clock-out on leaving geofence**, breadcrumbs (⚠ we explicitly don't want), NFC tag clock, swap conflict detection (flags overtime), offline sync | Breadcrumb tracking conflicts with owner decision & ESA monitoring guidance |
| **Homebase** | Hourly SMB | Selfie at clock-in, shift trade w/ approval, offline for spotty signal | Retail/restaurant model |
| **Deputy** | Compliance-heavy shifts | **Rule-based swap eligibility** (role/qualification filter), leave balances & accruals | Weak offline on the standard mobile app |

### 1.2 Cross-tool best practices → what they mean for Fresh Nest

**Scheduling & dispatch**
- **Recurring = rolling window of real documents, not infinite copies** (ZenMaid/Jobber/HCP). Edit scopes: *this visit / this and following / whole series*. Series carries a **crew template**. (Already specified in `FSM_MASTER_SPEC` Part 2 §4; matches best practice.)
- **Lock the recurring backbone, fit one-offs into gaps** — "Spotfinder"/"Find a Time". We already have this *as a report* (Capacity view) but not as an action.
- **Validate on every save with coded errors + a fix hint** (overlap = hard block; others = warn). One validator for UI, recurrence run and import.
- **Drive time is the main margin lever**; buffers should vary by job/site, not a flat number. For you this is *override table* territory (Cornwall Island/Akwesasne/Snye bridge, ferry-free but border-adjacent).
- **Swap/cover**: Deputy-style *eligibility filtering before offering* (a hand-off that fails drive time/availability/earnings cap is never offered); manager approval for swaps; open-shift claim (you keep both models — owner decision D4).

**Cleaner mobile**
- Converged flow: *My day → navigate → check in → checklist → notes/photos → flag issue → check out*. Weak points reported in competitors: no required-checklist gating, no found/damaged photo, **crashes uploading ~20 photos** → compress on device, upload one at a time, retry silently.
- **Offline**: Connecteam/Homebase queue punches locally; Deputy's mobile app is weak → this is a differentiator for rural Akwesasne/Snye.
- **Proof of attendance**: GPS at punch (optional photo/Wi-Fi/NFC). Camelo already records Wi-Fi SSID/BSSID + photo; our PWA can't read Wi-Fi BSSID (not exposed to web) — acceptable if you keep GPS + accuracy + optional selfie.
- **Privacy**: Ontario requires a written electronic-monitoring policy at ≥25 employees; GPS counts. Check-in/out-only capture (your decision) keeps this simple. Still publish a short "what we record and why" statement (COMPLIANCE.md).

**Time, payroll & billing**
- **Approve by exception** (Camelo, Connecteam, Homebase): auto-pass clean timesheets. *You already beat the market here* (P3-E46/48/50: ±15 min, team-spread, partner duplication).
- **Immutable events + derived timesheets**: store raw punches append-only; timesheets are a computed/approved layer with a correction trail. This is the single most important integrity pattern for payroll disputes (GAP CRW-S7).
- **Ontario ESA rule checks** worth automating (verified in search): **44 h/wk overtime**, **3-hour reporting pay** (regular >3 h/day), **30-min eating period after 5 h**, public-holiday pay (4-week wages ÷ 20), **records kept ≥3 years** (your `scheduleChangeLog` TTL already = 3 yrs; HR attendance = 7 yrs).
- **Billing**: per-visit review → "ready to invoice" → export (QuickBooks CSV already built in P3-E51/53). Wave bridge is Wave 4.

**Communication & reliability**
- Reminders cut no-shows (client day-before; cleaner day-before per P14 Sylvie: day-before SMS + 2:30 pm hard limit).
- One `notify()` function with quiet hours, consent (CASL), bilingual templates, **delivery log + visible failures**.
- Small office team: *exceptions-first home screen* (your `/today`), keyboard palette (done), batch actions (done for approvals).

### 1.3 PWA vs native for the crew app (web research)
| Capability | PWA | Native/Capacitor | Fresh Nest need |
|---|---|---|---|
| Foreground GPS at punch | ✅ | ✅ | **Required — fine** |
| Background tracking/geofence wake | ❌ (esp. iOS) | ✅ | Not wanted (policy) |
| Offline queue | ✅ IndexedDB; iOS may evict if app unused/low storage | ✅ SQLite | Required → mitigate with `navigator.storage.persist()`, re-sync on open, visible "pending upload" badge |
| Web push | Android ✅; **iOS only after Add-to-Home-Screen (16.4+)** | ✅ | Use **SMS as primary**, push as bonus |
| Camera/photos | ✅ file input + client compression | ✅ | Fine |
| Wi-Fi BSSID, NFC | ❌ | partial | Not needed |

**Verdict:** PWA now; keep a **Capacitor wrapper** as a contingency if the 2-week pilot shows iOS offline loss or push reliance. (Your cleaners already run Camelo's *native* app, so the PWA must be *at least as reliable* — this is the cutover's main UX risk.)

---

## 2. Part 2 — Audit of the current app

### 2.1 Camelo dependency map (what we use from Camelo today)

| Domain | Camelo operation (from code) | Where | R/W | Used by |
|---|---|---|---|---|
| Shifts (the schedule) | `shifts(filter)` w/ `client, assignee, jobSite{name,address,note}, schedule{id,name}, group, shiftPartners, checklistAssignments{completionPercentage}, timeCard{state,punches}, state, breakDuration, note, systemNote` | `routes/shifts.ts`, `live.ts`, `my-week.ts`, `timesheet-review.ts` | **R** | Schedule, Live, Capacity, Patterns, SchedVsActual, Punctuality, Review |
| Timesheets | `timesheets(filter)` (states DRAFT/SUBMITTED/APPROVED/PROCESSED/REJECTED; `referenceObject` TimeCard/leave) | `timesheets.ts`, `live.ts`, `timesheet-review.ts` | **R** | Payroll, Review, ClientHours, Invoicing, Trends |
| Timesheet mutations | `approveTimesheets`, `rejectTimesheet`, `updateTimesheet`, `draftTimesheet`, `addComment`/`createComment` | `timesheet-actions.ts`, `auto-approve-job.ts` (hourly sweep) | **W** | Approval panel, auto-approve, P3-E50 partner duplication |
| Time capture (cleaner) | `requestLoginSession`, `verifyOtp` (6-digit code login), `ShiftTimeCard`, `syncTimeCardPunches`, `generateUploadUrl`, `syncTimeCardPunchAttachment` | `routes/clock.ts` (607 lines) | **R/W** | `MyWeekView` (**not routed in prod** — `SCHEDULE_STAFF=off`; `StaffShell` has only `/me/leads` + `/me/profile`) |
| People | `users`/people list (cached 10 min) → cleaner identity & `SCHEDULE_STAFF` gating | `who.ts`, `PeopleCache` | **R** | Role mapping, attendance `employeeEmail` capture |
| Clients/sites | `ListClients`, `CreateClient`, `CreateJobSite`, `UpdateJobSite`, `CreateComment`; schedules list | `functions/src/lib/cameloClient.ts`, `callable/camelo.ts` | **R/W** | Won Lead → Camelo bridge (P3-E42) |
| Recurring | `shift.schedule{id,name}` read-only | `shifts.ts` | **R** | Only identifies series; **no generation** |

**Camelo entity IDs persisted in Fresh Nest:** `employeeId`, `timesheetId`, `shiftId` (keys of `scheduleSoloOk`, `scheduleLiveHandled`, `scheduleVisitPhotos`, `scheduleAttendance`, `scheduleChangeLog`), `clientKey` (name-derived, **not an ID**) in `scheduleInvoiced`/`scheduleClientRates`/`scheduleFeedback`. ⚠ The name-keyed `clientKey` is a **migration risk**: renames/duplicates in Camelo silently split rate & invoice history → resolve to a stable `clientId` in the client/site model (W1-1).

### 2.2 Implicit Camelo behaviour we depend on (⚠ hidden functions to inventory)
Things Camelo does that are **not in our code** and therefore easy to miss at cutover:
1. **Creating/editing/recurring/publishing shifts** (states seen: DRAFT/READY/OPENING; "On Call"; unpublished vs published in P3-E49).
2. **Cleaner notifications** (shift published/changed, reminders) — ⚠ verify what Camelo sends and when.
3. **Open-shift claiming, swaps, drop requests, manager approvals** — ⚠ verify which are actually used.
4. **Time-off / leave requests** (leave appears as timesheet `referenceObject` types we exclude in auto-approve).
5. **Availability** capture and conflict warnings in the scheduler.
6. **Cleaner mobile app**: login (OTP), offline punches, selfie/Wi-Fi/GPS verification, checklist completion, messaging/announcements.
7. **`PROCESSED` state** — is payroll exported/locked from Camelo? ⚠ verify how pay is actually run (we compute "Payroll hours" Fri–Thu; QuickBooks is invoicing/payroll target).
8. **Ghost duplicate timesheets** — a Camelo quirk we compensate for; native events avoid it.
9. **Rate limiting/latency**: week query takes 12 s+ in one query (`shifts.ts` comment) → we shard per day + 60 s cache. Native Firestore removes this; a user-visible speedup.

### 2.3 What we already have (native, reusable)

| Area | Built | Reuse value |
|---|---|---|
| Reports (15) | Schedule, Live, Review, Payroll, ClientHours, Invoicing, Pricing, Patterns/routes, SchedVsActual, Punctuality, Feedback, Attendance, Capacity, Trends, MyWeek | Keep; point at adapter |
| Approval engine | `autoApprove.ts` (638 lines, shared+parity-tested), ±15/±5 rules, dry-run/live, owner toggle, hourly sweep | **Keep verbatim** — becomes the native approval policy |
| Capacity engine | `capacity.ts` (990 lines) lane-packing, windows, buffer | Foundation for "Fit it for me"/Spotfinder |
| Billing | per-cleaner-rate × visit-hours (E51/E53), QuickBooks/Universal CSV | Keep; swap data source |
| Attendance | `scheduleAttendance` (E47) incl. `employeeEmail` capture "for Phase 2/3 /staff migration" | Becomes employee-linked |
| Domain libs | `scheduling.ts` (eligibility, buffers), `time.ts`, `money.ts` (ADR-020), `policy.ts`, `audit.ts`, `agreements.ts`, `pipeline.ts`, `cameloBridge.ts` | Spine of validator |
| Platform | Owner/Manager auth + live allowlist, i18n EN/FR, palette, nav, `scheduleChangeLog` audit, Firestore backups/restore drill, GCS private photo bucket, `schedulePlaces` geocode cache | Reuse |
| Sales → ops | Pipeline (E40), e-agreements (E39), Won-lead → Camelo (E42) | Re-point to native clients/sites |
| Legacy native model | `bookings → jobs → staff`, Shift Board (HOTFIX-02), checklistTemplates, payRates, ODSP/OSAP `earnings` logic in `functions/` | **Decide: migrate or retire** (see §3.2 note) |

### 2.4 Gap summary (from `GAP_ANALYSIS` 273 rows: 16 done / 74 partial / 139 missing) re-scored for Camelo replacement

**Blockers to turning Camelo off (nothing native today):**
1. Client + Site + Employee master records (CE) — *no `clients`/`sites`/`employees` collections*.
2. Shift/visit creation, edit, **recurring series**, multi-cleaner assignment, publish/notify (SCH).
3. Server-validated write path (`applyScheduleChange` + `rev`) — rules still allow client writes (R3).
4. Cleaner app: **My week + clock-in/out + checklist + photos** *in production* (code exists, off by `SCHEDULE_STAFF=off`, and is **Camelo-token based**).
5. Append-only `timeEvents` with server+device time, location+accuracy; timesheet derivation (CRW-S7).
6. Availability, time-off, swaps/open-shift (AVL) — at least parity with Camelo's *used* features.
7. Notifications (cleaner + client, EN/FR, delivery log) (W3-8).
8. Parity tooling: nightly mirror + diff (W2-9).

---

## 3. Part 3 — Recommendation & blueprint

### 3.1 Feature gap & priority matrix

| # | Capability | Class | Persona | Notes |
|---|---|---|---|---|
| 1 | Camelo usage inventory + API spike | **Must (Step 0)** | P12 | 1 wk; unblocks everything |
| 2 | `clients`, `sites` (coords, windows, access record), stable IDs, payer | **Must** | P12, P6 | Fix name-keyed `clientKey` |
| 3 | `employees` (extend `staff`): titles, skills, availability, start location, transport mode | **Must** | P7–P15 | Reuse `employeeEmail` link |
| 4 | `visits` + `assignments` (multi-cleaner, per-person times) + validator (OVERLAP, TIME_OFF, EXCLUDED, CLIENT_WINDOW, EARNINGS_CAP, OVERTIME_RISK, drive-time) | **Must** | P7,P8,P9,P13,P15 | Overlap non-overridable (HOTFIX-08) |
| 5 | `applyScheduleChange` single write path + `rev` + audit | **Must** | P12 | W0-6; do first |
| 6 | Recurring series (rolling 8 wk, edit scopes, undo) | **Must** | P1,P6 | Replaces +14/+30-day renewals (R9) |
| 7 | Cleaner PWA: My day/week, GPS clock in/out, checklist, required photos, offline queue | **Must** | P8,P10,P11,P14 | FR-first, icon-first, 48 px |
| 8 | Append-only `timeEvents` + derived timesheets + correction trail | **Must** | P12 | Payroll-grade |
| 9 | Approvals/payroll hours/invoicing on native data (adapter) | **Must** | P12 | Reuse engines |
| 10 | Notifications: day-before reminders, schedule-change alerts, EN/FR, delivery log | **Must** | P1,P14 | SMS primary (Twilio exists) |
| 11 | Time off + availability w/ private blocked windows (P9) | **Must** | P7,P9,P13 | Use Ontario leave types |
| 12 | Nightly Camelo mirror + parity report | **Must (Wave A)** | P12 | Start now |
| 13 | Drive-time engine w/ island/bridge override table + cache | **High-ROI** | P8,P15 | Start with override table + FSA waiver; Routes API later |
| 14 | "Fit it for me"/Spotfinder (slot a new recurring client) | **High-ROI** | P12 | Build on `capacity.ts` |
| 15 | Swap / hand-off / open-shift with eligibility pre-filter | **High-ROI** | P8,P14 | Keep Shift Board + add hand-offs (owner D4) |
| 16 | ESA checks: 44 h, 3-hour pay, eating period flags in review | **High-ROI** | P12 | Cheap on top of timeEvents |
| 17 | On-my-way tap + running-late message to client | **High-ROI** | P2,P6 | Fixes D9 |
| 18 | Office "needs attention" for unfilled/unpublished/at-risk visits | **High-ROI** | P12,P16 | Extend `/today` |
| 19 | SOS/emergency alert w/ backup contact | **High-ROI** | P11 | Owner → backup (answered Q18) |
| 20 | Client e-agreement → auto-generate series on signing | **High-ROI** | P1 | Wire E39 → series (W3-10) |
| 21 | Offline-first hardening + upload resilience (≥30 queued photos) | **Must (pilot gate)** | P11 | Camelo parity |
| 22 | Native shift **drag-and-drop board** (week grid by cleaner) | **Must (office parity)** | P12 | Biggest UI chunk; keep simple |
| 23 | Messaging / announcement board | **Defer** | — | Use SMS/email broadcast instead |
| 24 | Native app / background tracking / breadcrumbs | **Skip** | — | Policy + PWA decision |
| 25 | Route optimization (full VRP), live ETA map | **Defer (Phase 4)** | — | Override table suffices at 3 crews |
| 26 | Wave billing bridge | **Defer (Wave 4)** | — | QuickBooks CSV works |
| 27 | Customer portal re-point, reviews/referrals to clients | **Defer (Phase 4)** | — | D6 |
| 28 | Selfie/NFC attendance proof | **Defer** | — | Add only if GPS disputes occur |
| 29 | AI cleaner suggestions v2 (P3-E28) | **Defer** | — | After validator exists |

### 3.2 Recommended architecture (UX + data)

```mermaid
flowchart LR
  subgraph Clients
    OFF["Office: apps/ops (Today, Schedule board, Reports)"]
    PWA["Cleaner PWA: /me/* (My day, clock, checklist, photos, time-off)"]
  end
  subgraph Server["Cloud Functions (single write path)"]
    ASC["applyScheduleChange (rev, validator, audit)"]
    CLK["recordTimeEvent (server+device time, geo)"]
    NOTIFY["notify() SMS/email/push + delivery log"]
    GEN["series generator (rolling 8 wk)"]
    DER["deriveTimesheets + autoApprove (existing engine)"]
  end
  subgraph FS["Firestore (server-write only for schedule data)"]
    C[clients]-->S[sites]
    E[employees]
    SER[series]-->V[visits]
    V-->A[assignments]
    TE[timeEvents append-only]
    TS[timesheets derived+approval]
    AV[availability / timeOff / swaps]
  end
  OFF-->ASC
  PWA-->CLK
  PWA-->ASC
  ASC-->FS
  CLK-->TE-->DER-->TS
  GEN-->V
  ASC-->NOTIFY
  ADP["ScheduleSource adapter (Camelo | Native)"]-->OFF
  FS-->ADP
  CAM[(Camelo GraphQL)]-->ADP
```

**Key design choices (opinionated)**
1. **`ScheduleSource` adapter, not report rewrites.** Define the interface the 15 reports already consume (`Shift`, `Timesheet`, `Employee`). Implement `CameloSource` (today) and `NativeSource`. A per-report flag (`scheduleSettings/source`) flips each report; nightly parity compares both outputs. Money stays in dollars-legacy shape until Wave C per ADR-022 exception.
2. **One data model: Client → Site → Series → Visit → Assignment.** Visits are real documents with `startAt/endAt` (UTC) + `tz`, `status`, `rev`, `seriesId`, `exceptionOf`, `crewTemplate`. Per-person `assignments/{employeeId}` with `title`, `plannedStart/End`, and later actual times from events. Camelo IDs stored as `cameloShiftId/cameloClientId/cameloSiteId/cameloEmployeeId` on every record for idempotent re-import and parity.
3. **Server-only schedule writes.** All schedule/time collections `allow write: if false` for clients (same pattern as `schedule*`, agreements `private/access`). Rules change = human approval (GEMINI rule); every callable writes `scheduleChangeLog`-style audit with before/after.
4. **Time capture = events, not fields.** `timeEvents/{id}`: `type` (`on_the_way|arrive|depart|break_start|break_end|correction`), `serverAt`, `deviceAt`, `lat/lng/accuracyM`, `visitId`, `employeeId`, `clientEventId` (idempotency key for offline retries). Timesheets are *derived* + approval state; corrections are new events with reason. Check-in outside the assignment window → server rejects/flags (CRW R4).
5. **Validator before UI.** Pure `validateAssignment()` in `packages/shared/src/domain/` (extends `scheduling.ts`), codes + fix hints, unit tests per code (W2-3). It *subsumes* transport-mode buffers (D2), blocked windows stay private (D3), keeps ODSP/OSAP earnings caps (D1), adds 10 h/day (owner answer 12b) and 44 h/wk.
6. **Office scheduler UX:** a single **week board by cleaner** (rows = cleaners, lanes = days) with a **"Needs attention" rail** (unassigned, unpublished, conflict, understaffed, client-window risk) — not a generic calendar. Drag to move/assign → validator → inline fix hints; undo for 15 min. Mobile office view = list, not board.
7. **Cleaner `/me/*`:** `My day` (ordered visits, tap-to-navigate, access info visible only to assigned crew), `Visit` (check-in → checklist → photos → check-out), `Time off`, `Availability`, `Profile`. Icon-first, FR/EN toggle first-run, 48 px/16 px, offline banner + pending-upload counter, SMS deep link for login (replace Camelo OTP with Firebase phone/magic link — pick one).
8. **Notifications:** one `notify()`; template per event in EN/FR; consent + quiet hours; delivery log doc; failures surface on `/today`.
9. **Legacy native model (`bookings→jobs`, `staff`, Shift Board):** treat as **input to migrate**, not a competing scheduler. Keep `bookings` as the *request record* (lead/quote), `staff` → `employees`, Shift Board → "open visits" view over `visits` with `status=open`. Retire duplicate dispatch code after Wave B.
10. **`functions-ops/` stays untouched** (isolated, Admin 14) until Camelo retires; new native logic lives in `functions/` (default codebase) + `packages/shared`, consumed through the adapter. Retire `functions-ops` last.

### 3.3 Phased plan (Waves A → B → C), with parity validation

| Wave | Goal | Deliverables (ID refs to existing backlog) | Exit gate |
|---|---|---|---|
| **Step 0** (1–2 wk) | Know what we're replacing | Camelo usage inventory (screen recording + admin export of settings/automations), Camelo API write spike, pricing/contract/notice date (Q8), cleaner survey (3 questions: what do you use daily?) | Signed-off **cutover checklist** |
| **A — Spine & mirror** | Data + safety | **Nightly Camelo snapshot** → `mirror*` (with Camelo IDs); `W0-6` `applyScheduleChange`+`rev`; `F18` stamp-required, `F21` e2e-required; `W1-1/1-2/1-3` clients/sites/employees (importer + review list, geocode via existing `schedulePlaces`); `ScheduleSource` adapter skeleton + parity report | Re-import is idempotent; parity report runs nightly; no duplicate clients; every Camelo employee mapped |
| **B1 — Crew & time (pilot)** | Highest-risk piece first | `/me/*` My day + clock + checklist + photos + offline queue; `timeEvents`; derived timesheets; `W1-4` availability/time-off; `notify()` for cleaners; **pilot 1 crew** dual-running with Camelo for 2 pay weeks | Pilot totals = Camelo to the minute; 30 queued photos upload after reconnect; FR crew (P11/P14) sign-off; iOS+Android offline test passed |
| **B2 — Scheduler** | Replace Camelo's UI | `visits/assignments` + validator (`W2-1..3`), week board, recurring series + edit scopes + undo (`W2-5`), drive-time override table (`W2-4`), swaps/hand-offs (`W2-8`), Spotfinder, client reminders, agreement→series | Lauren builds a real week natively in <½ the clicks; series of 8 wks, no dupes; each validator code has a test |
| **C — Switch reports & cut over** | Retire Camelo | Flip reports one by one via adapter flag (each EN/FR keys added), `W3-5/3-7` review + payroll export + ESA flags, comms log, final import + freeze, 8-wk read-only fallback | **Gate:** 2 consecutive pay weeks (Fri–Thu) native == Camelo for payroll hours *and* invoice totals; schedule parity 2 wks; backup restore + rollback rehearsed; all active crew on PWA + FR quick card; failed notifications visible |

**Parity method (concrete)**
- Nightly job writes `parity/{date}`: per employee-day hours, per client-day billed minutes, visit count, crew set, start-time drift. Diff buckets: *match*, *explained* (known Camelo ghost dup, late edit), *unexplained* (blocks gate).
- Pay-week gate compares `PayrollView` totals and `InvoicingView` totals from both sources for the same Fri–Thu; tolerance 0 minutes after rounding rules (15-min billing rounding is in `billedMinutes`).
- **Cutover timing:** start of a pay week (Friday), avoid DST change/stat holiday weeks (note: Mar & Nov clock changes; Dec 25/26, Jan 1).
- **Rollback:** crews revert to Camelo app for that week; native data frozen, fix, re-import. Camelo stays untouched until the fallback window ends.

**Cleaner migration with minimal disruption:** one pilot crew → bilingual 2-page quick card (EN/FR) + 15-min in-person walkthrough → add crews weekly → Camelo clock still works as fallback until Wave C. Onboard **once** (shared with P3-E27 onboarding slices B2/C/D, pending owner OK).

**Rough sizing (engineering, solo+AI, indicative only):** Step 0: 1–2 wk · A: 4–6 wk · B1: 5–7 wk · B2: 8–12 wk · C: 4–6 wk + 2-pay-week gate. ≈ **6–8 months** to a safe cutover. Treat as a planning range, not a commitment; B2 is the largest uncertainty.

### 3.4 Persona fit checks (acceptance tests per Rule 2)
- **P11 Brenda / P14 Sylvie:** full FR PWA; mandatory timestamped geo photos; day-before SMS; 2:30 pm hard limit; plain-language errors.
- **P8 Jasmine / P15 Daniel:** transport-mode + Akwesasne bridge buffers via override table; earnings export.
- **P7 Carla / P13 Marcus:** pre-claim Safe-to-Earn check inside validator (`EARNINGS_CAP`).
- **P9 Mike:** blocked windows hidden (not greyed) in open-visit offers; reason never shown in override warnings.
- **P10 Ahmed:** icon-first; EN/FR only (no Arabic).
- **P12 Lauren / P16 Ryan:** week built natively faster than in Camelo; immutable rate snapshots; audit trail; "My leads" retained.

### 3.5 Risks & trade-offs

| Risk | Likelihood/Impact | Mitigation |
|---|---|---|
| Camelo does things nobody documented (notifications, swaps, leave, automations) | High / High | Step 0 inventory; cutover checklist signed |
| iOS PWA offline loss / push unreliability | Med / High | `storage.persist()`, idempotent `clientEventId`, SMS-first, Capacitor fallback, 2-week pilot |
| Payroll mismatch at cutover | Med / High | Events + parity report + 2-pay-week gate; Camelo kept read-only 8 weeks |
| Scope creep rebuilding all of Camelo | High / Med | Matrix above; "Defer/Skip" list enforced; build office board last |
| Rules changes need human approval and deploy on merge | Med / Med | Batch rules PRs, emulator tests (ADR-018) |
| Name-keyed `clientKey` splits history | Med / Med | Stable `clientId` + one-time key-map migration |
| Camelo write-API absent/rate-limited | Med / Low | Spike; native-first doesn't depend on it |
| Google Routes/Maps cost | Low / Low | Override table + cache first; budgets exist (W0-5) |
| Solo-maintainer bus factor | Med / High | Keep reports on adapter; docs-as-code; shared domain tests |

**Optional lower-risk path (needs the API spike):** if Camelo exposes shift *mutations*, build the native scheduler to **write through** to Camelo during Wave B2 (like P3-E42's lead bridge). Cleaners and payroll stay untouched while Lauren learns the new board; then flip the source of truth. Costs a bridge to throw away, so only do it if the spike shows it's cheap.

### 3.6 Owner decisions needed before writing specs (top 8)

1. **Camelo facts:** monthly cost, contract end/notice date, API write access, export formats. *(Open Q8 — decides urgency and whether write-through is possible.)*
2. **Go/no-go on full replacement vs "hybrid" (native cleaner app + reports, keep Camelo scheduler):** a legitimate stopping point after B1 if scheduler build cost outweighs benefit. *Recommend deciding at the end of B1 with pilot data.*
3. **Geofence strictness:** flag-only vs hard-block outside radius (spec default 250 m *flag*); rural Akwesasne GPS accuracy & "no access" cases argue for **flag + reason, never block**. Also confirm no photo-geo (R12) and approve a one-paragraph monitoring statement.
4. **Cleaner platform:** PWA-only (recommended) vs Capacitor wrapper; **login method** (SMS code vs magic link vs password) for cleaners with shared/old phones.
5. **Notification channels & consent:** SMS primary (Twilio cost cap + CASL consent capture for cleaners & clients), web push optional; who gets *emergency* alerts (backup contact name still open).
6. **Swap/open-shift policy:** office-assign + open claim + hand-offs/trades (answered "keep both") — confirm approval needed for trades, 12 h notice, and whether `lead`/`supervisor` can approve.
7. **Pay rules to encode:** three-hour pay, eating-period handling, whether breaks are billed (still open Q16), early clock-in billed (answered yes), **public-holiday pay** handling, vacation pay %.
8. **Contractors vs employees** (`H13`/Q6) and open **rates** for deep/move-out/post-construction/organizing + Lead/Trainee billing — blocks pricing and agreement templates.
(+ Drive-time: island/bridge travel times (Q10) to seed the override table; Routes API budget yes/no.)

### 3.7 Immediate next actions (no code)
1. Owner answers items 1–3 above; schedule the **Camelo usage inventory** (I can draft the checklist/script).
2. Open `P3-E54` spec: *Camelo mirror + ScheduleSource adapter + `applyScheduleChange` skeleton* (Phase A per GEMINI.md; 3-strategy plan, halt for approval).
3. Draft ADR: *Native schedule data model & time events (supersedes parts of Gap Analysis D5)*.
4. Settle the contractor/pay-rule questions so Wave A schemas aren't reworked.

---
### Appendix — key code evidence
- Camelo is read-only for schedule: only `shifts`/`timesheets` queries + timesheet/comment/punch/client/site mutations (`functions-ops/src/routes/*.ts`, `functions/src/lib/cameloClient.ts:94-170`).
- Cleaner flow is off in prod: `Root.tsx:5` ("unreachable in prod while SCHEDULE_STAFF=off"), `StaffShell.tsx:174-177` (only `/me/leads`, `/me/profile`).
- Week fetch sharded by day because Camelo takes 12 s+ (`routes/shifts.ts`), cache TTL 60 s (`api.ts:87`).
- Dedupe of Camelo ghost timesheets (`camelo.ts:98-145`).
- Other sources: `docs/projects/FSM_MASTER_SPEC.md` (Part 2 §2/§10, Part 6 §2, Part 1 §8), `docs/gap-analysis/GAP_ANALYSIS_2026-10-27.md` §3–§7, ADR-022.

---

## 4. Owner decisions recorded (2026-12-12)

| # | Decision | Answer | Effect on the plan |
|---|---|---|---|
| 1 | Camelo cost | **$100/mo + $25/user** | Annual cost = $1,200 + $300 x users. Example: 15 users = $5,700/yr; 25 users = $8,700/yr. Still open: user count, contract end/notice date, API write access |
| 2 | Scope | **Full replacement** | Keep the full B1 -> B2 -> C path. The B1 checkpoint becomes a progress review, not a go/no-go |
| 3 | Geofence | **Flag only** | Out-of-radius check-ins save with a flag and a reason prompt. Never block. No photo geo |
| 4a | Cleaner login | **Magic link** | Firebase email-link sign-in, deep-linked from the SMS/email invite. Needs a verified email per cleaner (matches `employeeEmail` already captured). Magic links open in the default browser, so handle iOS installed-PWA handoff and offer a re-send |
| 4b | Three-hour rule | **Not applied** | Drop the 3-hour reporting-pay flag. Keep the 44 h overtime flag |
| 4c | Minimum shift | **1 hour** | Validator minimum visit = 60 min. Capacity filters (1.5/2/3/4 h) should add a 1 h option. Billing rounding stays at 15 min |

Remaining open: Camelo user count, contract end date, API write access, break billing, holiday pay, contractor status, rates for deep/move-out/post-construction/organizing, island travel times, emergency backup contact.

### 4.1 Camelo facts confirmed (2026-12-12)

| Fact | Answer | Effect |
|---|---|---|
| Users | **10** | Cost = $100 + 10 x $25 = **$350/mo = $4,200/yr** |
| Contract | **Month to month** | No lock-in or notice deadline. The 8-week read-only fallback costs about $2,800. Cutover timing is driven by readiness only, and Camelo can be dropped to fewer users after cutover |
| API | **Can create and update shifts** | The write-through bridge is now viable (see below) |

**Revised recommendation: write-through first.** Native scheduling can write shifts into Camelo (`createShift`/`updateShift`, exact mutation names to confirm from `docs.camelohq.com`) while Camelo stays the source for the cleaner app, time clock and payroll. This changes Wave B2:

1. **B2a - Native scheduler, write-through.** Lauren builds the week in Fresh Nest (clients/sites/series/validator/drive-time). Each change is validated, saved natively (with Camelo IDs), then pushed to Camelo. Cleaners and payroll see no change. Same pattern as the P3-E42 lead bridge (dry-run guard on `freshnest-dev`, idempotent, audited).
2. **B1 - Cleaner PWA pilot** runs in parallel and is independent of the scheduler.
3. **Cutover** is then only: flip time capture to native `timeEvents`, run 2 matching pay weeks, stop the push, cancel Camelo.

Benefits: the scheduler gets real daily use for months before cutover, parity is checked continuously (what we pushed vs what Camelo returns), and the riskiest step (payroll) is isolated at the end. Cost: a bridge that is thrown away. Guardrails: Camelo mutations are never auto-retried (existing rule in `camelo.ts`), every push is logged in `scheduleChangeLog`, and a failed push shows on /today.

Open: confirm the exact shift mutations, required fields (assignee, jobSite, group/position, break, publish state), whether recurring schedules can be created via API, and rate limits.
