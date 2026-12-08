# Camelo Replacement — Gap Report

**Date:** 2026-12-05
**Status:** Analysis only. No code, schema or ADR changes. Feeds the Camelo-replacement project (Programme Phases 2–3 / FSM Waves 1–3 in [`ACTIVE_CYCLE.md`](../ACTIVE_CYCLE.md)).
**Inputs:** Camelo's public site (read 2026-12-05: `camelohq.com`, `/pricing`, `/features`, `/features/scheduling-software`, `/features/time-and-attendance`, `/features/timesheets`, `/features/workplace-communication`, `/features/tasking`); the code on `feat/P3-E44-pr1-ops-groundwork` (`cad2a78`); [`GAP_ANALYSIS_2026-10-27.md`](../gap-analysis/GAP_ANALYSIS_2026-10-27.md) (the W-item backlog); [`unified-ops-final-plan-2026-12-05.md`](unified-ops-final-plan-2026-12-05.md) §5.

---

## 1. Summary

- **Camelo is our system of record for four things:** the schedule (shifts, who works where), the time clock (punches), timesheets (approval), and the client / job-site list that shifts hang off. Everything else we use Camelo for is a *read* that `functions-ops` turns into our own reports.
- **We have already built more of the "brain" than the "spine".** Payroll hours, the 44-hour overtime check, invoicing with QuickBooks CSV, live board, punctuality, schedule-vs-actual, visit photos, and persona protections (earnings caps, blocked windows, travel buffers) all run on our own code today. They just read Camelo data. What we don't have is the native data underneath them: **shifts, time punches, timesheets, availability/time off, and a staff app that cleaners actually use.**
- **Gap count:** 24 capability areas compared. **9 are Must-build for cutover, 4 Should, 5 Could / optional, 6 already covered or better than Camelo.** The Must items map almost one-to-one onto existing backlog items `W0-6`, `W1-1`–`W1-4`, `W2-1`–`W2-3`, `W2-5`, `W2-9`, `W3-1`, `W3-5`, `W3-7`, plus two items the backlog doesn't name yet (§5).
- **Critical path:** `W0-6` write path → `W1-1/2` clients & sites → `W1-3/4` staff, availability & time off → `W2-1/2/3/5` native scheduler → `W3-1` clock events → `W3-5/7` timesheet approval & payroll export → `W2-9` import + nightly parity → 2 matching pay weeks → cancel Camelo.
- **Biggest risk isn't code.** It's the cleaners' daily phone habit: Camelo is a native iOS/Android app with push notifications. Ours is a PWA. Push notifications, offline clock-in and "my schedule changed" alerts must be proven on real cleaner phones before cutover (§4, row 20).

---

## 2. What Camelo does for Fresh Nest today (integration surface)

Taken from the GraphQL operations in `functions-ops/src/` and `functions/src/lib/cameloClient.ts`.

| Direction | Camelo operation | Where | What it gives us |
|---|---|---|---|
| Read | `shifts` (`WeekByClient`, `LiveShifts`, `MyShifts`, `ReviewShifts`, `ShiftTimeCard`) | `routes/shifts.ts`, `live.ts`, `my-week.ts`, `timesheet-review.ts`, `clock.ts` | Shift id, state, start/end, timezone, break, notes, **client**, **assignee**, **jobSite** (name, address, note), **schedule**, **group** (team), **checklistAssignments** (% complete) |
| Read | `timesheets` (`PayPeriod`, `LiveTimesheets`, `MyTimesheets`, `ReviewTimesheets`) | `routes/timesheets.ts`, `timesheet-review.ts`, `live.ts` | Clocked entries: from/to, total duration, state (pending/approved/rejected/processed), employee, client, job site, linked shift, comments |
| Write | `approve` / `reject` / `update` / `create` / `comment` timesheet | `routes/timesheet-actions.ts` | Office approves, fixes and annotates hours from ops |
| Write | `SyncTimeCardPunches`, `GenerateUploadUrl`, `SyncTimeCardPunchAttachment` | `routes/clock.ts` | Cleaner clock-in/out with door photo (dormant: `SCHEDULE_STAFF=off`) |
| Write | `RequestLoginSession`, `VerifyOtp` | `who.ts` | Cleaner sign-in to ops by Camelo 6-digit code (`c1.` sessions, FNC decision 0045) |
| Read/Write | `ListClients`, `ListSchedules`, `CreateClient`, `CreateJobSite`, `UpdateJobSite`, `CreateComment` | `functions/src/lib/cameloClient.ts` (P3-E42 bridge) | Won lead → Camelo client + job site |

**Done directly in Camelo's own app/dashboard (no API trace in our code):** building and publishing the schedule, cleaners viewing their week and clocking in on the Camelo phone app, and whatever staff use of chat, open shifts, swaps and time-off requests exists. §6 asks the owner to confirm which of these are actually used. That answer can move several rows between Must and Could.

---

## 3. Camelo feature inventory (public site, 2026-12-05)

Plans: Free (≤10 members, 1 schedule), Pro $29/mo (first 30 members, +$3.50 each; availability & time off, team chat, tasks, advanced reports), Premium $99/mo (+$4.50 each; payroll integration, advanced timesheets, labor forecasting, overtime & time-off policies), Enterprise (custom). Job sites billed at $1.90 per active site/month on Pro and Premium. USD.

| Area | Camelo features |
|---|---|
| Scheduling | Drag-and-drop, bulk edit, shift templates, recurring shifts, copy/paste, open shifts with manager approval, shift swap/offer, shift confirm/reject status, availability submission, conflict alerts (overlap, availability, hour limits), schedule by skill/role/location, shift notes, task lists & attachments, publish with delivery confirmation |
| Time & attendance | Clock in/out from any device, GPS / geofence / photo / Wi-Fi verification (claimed on home page), automatic break tracking, real-time attendance alerts, early clock-in and missed clock-out prevention |
| Timesheets | Auto-generated from punches, hours/break/PTO/overtime calculation, rounding rules, approve/reject singly or in bulk, discrepancy flags, employee chat on timesheet issues, export |
| Overtime & labour cost | Overtime policy, overtime monitoring, pay rates, budgets, labour forecasting (Premium) |
| Payroll | Timesheet export; "payroll integration" on Premium (no provider named) |
| Time off | Requests with manager approval in-app, time-off policy (Premium); accruals and leave types not described |
| Communication | Announcements, team feed with acknowledgement and read receipts, DMs, group chats, channels, notification preferences |
| Tasks | Team, individual and per-shift task lists, sub-tasks, recurring tasks, in-app task discussion |
| Clients & sites | Client records ("CRM"), job sites |
| Documents | Document storage with recipients and expiry reminders |
| People | Team directory, forms, roles & advanced permissions, branding, API keys |
| Reports | Advanced reports, dashboard, data export |
| Apps | Native iOS & Android, web dashboard |

---

## 4. Gap matrix

**Priority:** **Must** = needed before Camelo can be cancelled · **Should** = expected by staff/office, can trail cutover by weeks · **Could** = optional · **Covered** = we already have it, possibly better.
**Size:** S ≈ days, M ≈ 1–2 weeks, L ≈ 3+ weeks (one developer + agents).

| # | Capability | Camelo | Fresh Nest today | Gap to close | Backlog item | Priority | Size |
|---|---|---|---|---|---|---|---|
| 1 | **Clients & job sites** | Client and job-site records that every shift references | `bookings`, `customers`; `scheduleClientRates` keyed by Camelo client name; P3-E42 pushes won leads **into** Camelo | Native `clients` + `sites` (geocoded, access notes, status) with `cameloClientId` for the parity period; move client rates onto clients in integer cents | `W1-1`, `W1-2` | **Must** | M–L |
| 2 | **Schedule data & safe write path** | Camelo owns shifts | `jobs` (one cleaner, created from bookings; unused for live work); no server-checked write path | `applyScheduleChange` with `rev` concurrency; rules deny direct client writes to schedule fields | `W0-6` | **Must** | M |
| 3 | **Schedule builder (office)** | Drag-and-drop, bulk edit, copy week, templates, groups/teams | Ops shows Camelo's week read-only; `DispatchBoard` exists but is unused and slated for deletion (plan C2) | Office week/day board on clients & sites: create/edit/move/cancel shifts, multi-cleaner jobs with per-person role, team ("group") assignment, copy week | `W2-1`, `W2-2` | **Must** | L |
| 4 | **Recurring visits** | Recurring shifts & templates | `onDailyRecurringRenewal` creates bookings 14 days ahead for weekly/biweekly/monthly | Recurring series (8-week horizon, edit "this / this and following", needs-attention list) replacing renewals | `W2-5` | **Must** | M |
| 5 | **Conflict & eligibility checks** | Overlap, availability, hour-limit alerts | Stronger than Camelo: shared `scheduling.ts` (overlap, earnings cap P7/P13, blocked windows P9, travel buffer P8/P15); ops `scheduleCheck.ts` runs on Camelo weeks | Validator with error codes wired into the write path; drive-time engine with Akwesasne/Snye/Cornwall Island overrides | `W2-3`, `W2-4` | **Must** (`W2-3`) / Should (`W2-4`) | M + M |
| 6 | **Availability** | Staff submit availability | `staff.constraints.blockedWindows` only (P9 hidden windows) | Four-state availability (keeping P9 privacy), self-service in staff app | `W1-4` | **Must** | M |
| 7 | **Time off / leave** | Requests, approval, policy | None. Ops overtime treats Camelo "leave" entries as not worked | Requests, approval inbox, Ontario leave types, blocks scheduling on approved dates; feed leave into payroll hours | `W1-4` | **Must** | M |
| 8 | **Staff "my schedule" app** | Native iOS/Android app | Ops `MyWeekView` (Camelo-code login, dormant); FSM `MyJobsPage`/`JobPage` (unused, not being ported) | Bilingual `/me/week` and `/me/jobs/:id` in the ops staff shell (P11 Brenda FR, P14 Sylvie, P10 icon-first), shift confirm/decline | `W1-6` (re-scoped by P3-E44) + Wave B | **Must** | L |
| 9 | **Time clock** | Clock in/out, GPS/geofence/photo, breaks, prevention of early/missed punches | Ops `clock.ts` (door photo, writes punches **to Camelo**); `jobs.checkedInAt/Geo` | Append-only `timeEvents` (server + device time, location + accuracy), check-in window enforced server-side, break capture, missed-clock-out alert, offline queue | `W3-1`, `W3-2` | **Must** | L |
| 10 | **Timesheets & approval** | Auto from punches, edit, approve/reject, bulk approve, comments, rounding | Ops `ReviewView` + `timesheet-actions.ts` approve/reject/edit **in Camelo**; `scheduleChangeLog` keeps the ESA 3-year trail | Native timesheet store derived from `timeEvents`, office edit with reason, approve/reject, batch approve clean visits, lock after pay run ("processed") | `W3-5`, `W3-7` | **Must** | M–L |
| 11 | **Payroll export** | Export; Premium integration | Ops `PayrollView`, `snapshots`, quarter-hour rounding, approved vs unapproved split, ESA 44h overtime (`overtime.ts`) — logic already ours | Repoint to native timesheets; confirm the export format the payroll person needs (§6 Q2); drive legs / 3-hour flags | `W3-7` | **Must** | S–M |
| 12 | **Live board & attendance alerts** | Real-time alerts | Ops `LiveView`, `useLiveBoard`, `scheduleLiveHandled`, punctuality, schedule-vs-actual — ours, on Camelo data | Repoint to native shifts + `timeEvents`; running-late / on-the-way tap | `W3-5`, `W3-6` | **Must** (repoint) / Should (late tap) | M |
| 13 | **Invoicing** | Not a Camelo feature | Ops `InvoicingView`, QBO + universal CSV, `scheduleInvoiced` — fully ours | Repoint to native visits; rates from client records in cents (retire ADR-020 exception) | `W2-6`, Wave C | **Must** (repoint) | S–M |
| 14 | **Reports (15 ops views)** | Advanced reports, dashboard | All 15 views are ours, Camelo-fed, English-only | Move each to native data one at a time with EN/FR keys; nightly parity check against Camelo | Wave C | **Must** | M (spread) |
| 15 | **Camelo import & parity** | — | None | One-time import of clients/sites/shifts/timesheets + nightly Camelo→Firestore mirror from the start of Wave A; parity report on hours, OT, pay and invoice totals | `W2-9` + mirror (plan §5) | **Must** | M |
| 16 | **Historical records export** | Holds our timesheet history | Only `scheduleChangeLog` (edits) and pay `snapshots` | Before cancelling, export full Camelo timesheet/shift history into Firestore or GCS (ESA requires 3 years of hours records) | *Not in backlog* — add as cutover task | **Must** | S |
| 17 | **Cleaner sign-in** | Camelo app login | Ops `c1.` sessions borrow Camelo's OTP; FSM has Firebase email/password/magic-link staff accounts | Every cleaner gets a Firebase staff account; delete `c1.` sessions, `SCHEDULE_STAFF`, `CAMELO_TOKEN` | P3-E44 PR 3 + Wave C | **Must** | S |
| 18 | **Open shifts & claim** | Open shifts with manager approval | `listOpenShifts`, `claimJob` callables with eligibility; `ShiftBoardPage` unused | `/me/shifts` board on the new model, office approval option | Wave B | Should | M |
| 19 | **Checklists / tasks on visits** | Per-shift task lists, % complete | `checklistTemplates`, job `checklistTasks` snapshots, photo-required tasks (FR/EN) — richer than Camelo; staff UI unused | Attach lists to sites/series, staff tick-off UI, required vs optional, skip with reason | `W2-7`, `W3-3` | Should | M |
| 20 | **Notifications & reminders** | Push on schedule change, delivery confirmation | Twilio SMS (day-before booking reminder, lead alerts), email; no push | One notify function (SMS + web push + email) with quiet hours, consent, delivery log; "your schedule changed" alerts; **prove PWA push on cleaners' real iPhones/Androids** | `W3-8`, `W3-6` | **Must** (schedule-change alert) / Should (rest) | M |
| 21 | **Shift swaps / hand-offs** | Swap and offer | None | Hand-off and trade on top of the shift board, never offering a swap that fails drive time | `W2-8` | Could (Should if staff use it in Camelo) | M |
| 22 | **Team chat / announcements** | DMs, groups, channels, team feed, read receipts | None (one-way SMS/email) | Decide: build a minimal announcements + acknowledgement feed, or move chat to an existing tool (SMS group, WhatsApp). Not in backlog | *Not in backlog* | Could — **owner decision** | S (announce) – L (chat) |
| 23 | **Staff documents with expiry** | Docs with expiry reminders | `staff.onboardingChecklist`, agreements (client) | Staff document uploads (police check, WSIB, licence) with 60/30/7-day expiry alerts | `W1-5`, `P3-E27` B2/C/D | Could | M |
| 24 | **Labour forecasting / budgets** | Premium | Overtime projection, client patterns, trends | Not needed at our size | — | Not needed | — |

**Already covered or better than Camelo (no build):** roles & permissions (Owner/Manager/supervisor/staff/contractor + audit log), team directory (`staff`, Admin staff table), bilingual EN/FR UI and messages (Camelo has none for our personas), persona protections (ODSP/OSAP earnings caps, blocked windows, transit and bridge buffers, 2:30pm limit), invoicing and QuickBooks export, private geo-tagged visit photos with 1-year retention.

**Not worth rebuilding:** Wi-Fi/kiosk/PIN clock-in, branding customisation, API keys for third parties, labour forecasting, generic "forms".

---

## 5. Items to add to the backlog

1. **Camelo history export before cancellation** (row 16): full shift and timesheet history, stored for the ESA 3-year minimum (and 7 years if it supports invoices, matching the booking retention rule in `COMPLIANCE.md`).
2. **Team communication decision** (row 22): either a small announcements + acknowledgement feed in the staff shell, or a written decision that chat moves off-platform.
3. **"Schedule changed" alert** (row 20): `W3-8` covers the notify function, but the specific alert to a cleaner when their shift is added, moved or cancelled after publishing isn't named anywhere. Camelo does this today. Make it an explicit acceptance criterion of `W2-1`/`W2-2`.
4. **Real-device PWA proof** (row 20): before cutover, web push and offline clock-in tested on the actual cleaners' phones (iOS needs the app added to the home screen, iOS 16.4+).

---

## 6. Questions for the owner (they change priorities)

1. **What do staff actually use in Camelo day to day?** Chat, open-shift pickup, swaps, time-off requests, availability, task lists? Anything nobody uses drops to Could.
2. **Who runs payroll, and in what?** Ops computes hours and overtime but no dollars (`payroll.ts` has no pay rates). Is pay calculated in QuickBooks Payroll, Wagepoint, or by hand? That sets the export format for row 11 and whether we need per-person pay rates (today `payRates` is per role).
3. **Which Camelo plan are we on, and what does it cost per month** (members + $1.90 per active job site)? This sets the payback window for the project.
4. **Cutover style:** big-bang after 2 matching pay weeks (current plan), or staged by team (`group`) so one crew runs native while others stay on Camelo?
5. **Rounding:** Ops rounds to the nearest quarter hour for payroll. Is that the pay rule, or only a display choice? Camelo applies its own rounding; parity depends on matching it.

---

## 7. Suggested order (fits the existing waves)

| Step | Delivers | Backlog | Camelo still needed for |
|---|---|---|---|
| 0 | Nightly Camelo mirror + history export starts | `W2-9` (mirror part), §5.1 | Everything |
| 1 | Write path, clients & sites | `W0-6`, `W1-1`, `W1-2` | Schedule, clock, timesheets |
| 2 | Staff records, availability, time off | `W1-3`, `W1-4` | Schedule, clock, timesheets |
| 3 | Native scheduler + recurring + validator; staff `/me/week` + schedule-change alerts | `W2-1`–`W2-3`, `W2-5`, Wave B | Clock, timesheets (shadow schedule runs in parallel) |
| 4 | Clock events, timesheet approval, payroll export | `W3-1`, `W3-2`, `W3-5`, `W3-7` | Parity only |
| 5 | Repoint the 15 reports + invoicing; parity green for 2 pay weeks | Wave C | Nothing — cancel Camelo, delete `functions-ops` & `CAMELO_TOKEN` |

Each step still goes through the AGY Phase A planning gate with its own persona test.
