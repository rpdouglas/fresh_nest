# Admin & Operations Guide — Fresh Nest Co.
**For:** Lauren (Owner) and Managers  
**Updated:** 2026-12-06

---

## Accessing the Operations & Admin Workspace (`ops.freshnestco.ca` — P3-E44)

Navigate to **[ops.freshnestco.ca](https://ops.freshnestco.ca)** and sign in with your Google account. Old bookmarks to `www.freshnestco.ca/admin` (or `/admin/leads/<id>`, `/admin?tab=bookings`, etc.) automatically redirect to the matching screen on `ops.freshnestco.ca`. Only **Owners** and **Managers** get office access; contractors/staff signing in at `ops.freshnestco.ca/login` are routed strictly to the lightweight Staff Workspace (`/me/*`).

**Owner and Manager (P3-E35 / ADR-024).** Both have the same access across CRM, Bookings, Agreements, and weekly Camelo Operations (Live board, Schedule, Hours & pay, Billing, Clients). The only difference: Owners also see **Team & Roles** (`/team`) and are the only ones who can grant or revoke Owner and Manager access. Adding or removing a Manager in **Team & Roles** takes effect immediately across the entire unified app.

### Sending a Won Lead to Camelo (P3-E42)

When you mark a lead **Won** in **Leads** (`/leads`), you can push the client, job site, and notes straight to Camelo without re-typing:

1. Open the lead in **Leads** (`/leads`) and change its stage to **Won**, then click **Save Lead Changes**. A banner prompts **Review & Send to Camelo** (or click **Send to Camelo** in the lead header at any time on an unsynced Won lead).
2. **Duplicate check:** Fresh Nest automatically searches existing Camelo clients by email, phone, and name. If a match appears, leave **Link to existing Camelo client** selected to avoid creating a duplicate; otherwise keep **Create new Camelo client**.
3. **Job site & coordinates:** The **Clients** schedule is selected by default and the address is geocoded automatically via OpenStreetMap (street address only). If a rural address (e.g., Cornwall Island / Akwesasne / Snye, QC) isn't found, you can edit the address, enter latitude/longitude manually, or click **Use Cornwall Area Fallback Pin**.
4. **Notes:** Review and edit both notes before creating:
   - **Job Site Note** — visible to cleaners on shifts and **My week** (pre-filled from booking notes and home basics; restricted e-agreement access codes are never copied automatically).
   - **Initial Camelo Client Comment** — visible to the office on the Camelo Client profile (tick which pipeline contact notes to include).
5. Click **Create in Camelo**. Once synced, the lead panel shows a **Synced to Camelo** summary card where you can also **Update Camelo Job Site Note** or **Add Camelo Client Comment** later. Every sync and note update is logged in **Audit Logs**.

### Unified Workspace & Navigation (P3-E43 + P3-E44 + P3-E45)

All internal office tools live together in one app at **[ops.freshnestco.ca](https://ops.freshnestco.ca)** with a single light Fresh Nest theme, a **business-domain left sidebar** with live badge counts on desktop, and a **5-tab bottom bar** on phones:

- **Today (`/today` — Business Command Center):** Opens directly onto Fresh Nest's full business overview above the fold (no `Dashboard | Live board` tab bar):
  - **Quick Actions & 4 Business KPI Tiles:** `+ New Booking`, `+ New Agreement`, `+ Register Staff`, `Quick jump ⌘K`, plus live counts for **Open leads** (with overdue SLA pill), **Pending quotes** (with Camelo sync & unsigned agreement subline), **Timesheets to approve**, and **Billed this period** (with uninvoiced $).
  - **One Unified `Needs attention` Queue (left):** Puts **Sales & Quotes** first (overdue SLA leads, new uncontacted leads, Won leads waiting for Camelo sync, pending bookings, unsigned agreements, pending reviews), followed directly by **Paperwork** (timesheets & invoicing), **Yesterday**, **This pay period**, and **Coming up** (schedule flags).
  - **Incoming Quotes & My Active Follow-Ups + Live Today (right):** Two non-overlapping live lists — **Incoming quotes** (brand-new uncontacted quote requests with `EN`/`FR` language pills, service type, preferred date, `Ref #`, and 1-tap `Call`) and **My active follow-ups** (contacted / site-visit / quoted leads assigned to you with stage, quoted amount, and 1-tap `Call`) — above a compact **Live Today** active-shifts card.
  - **Performance & Deep-Dives (below the fold):** **This pay period so far** + **This month** CRM KPIs paired with **Recent kudos**, plus folded **Schedule check** and **Trends** panels.
- **Home:** **Today** (`/today`), **Live Board** (`/live`).
- **Sales & Clients:** **Leads** (`/leads`, live badge), **Bookings** (`/bookings`, live badge), **Agreements** (`/agreements`, live badge), **Client Feedback** (`/feedback`).
- **Operations:** **Schedule** (`/schedule`), **Hours & Pay** (`/pay`), **Billing** (`/billing`).
- **Team:** **Staff & Contractors** (`/staff`), **Checklists** (`/checklists`). *(Unused legacy Dispatch Board and Pay Rates tabs were retired in P3-E44 — use **Schedule** and **Hours & Pay** while Camelo runs live; native scheduling launches in Wave B.)*
- **Website & Insights (collapsible):** **Reviews** (`/reviews`, live badge), **Gallery** (`/gallery`), **Reports** (`/reports`).
- **Admin (collapsible):** **Settings** (`/settings`), **Team & Roles** (`/team`, **Owners only**), **Audit Log** (`/audit`).
- **Unified Quick Jump (`Ctrl+K` / `⌘+K`):** Press `Ctrl+K` (Windows/Linux) or `⌘+K` (Mac) — or click **Quick jump ⌘K** in the top bar — to jump in-app to any Camelo Ops view or Admin section, search open leads or active staff, switch EN/FR, or open New Booking / New Agreement / Register Staff modals from anywhere.
- **Direct Record Links & Slide-Over Drawers:** Clicking a lead, booking **Details**, or agreement opens a slide-over drawer with a clean shareable URL (`/leads/<id>`, `/bookings/<id>`, `/agreements/<id>`). Lead-assignment emails, SMS alerts, and daily digests link straight to `https://ops.freshnestco.ca/leads/<id>`. Old `/admin/*`, `?tab=*`, and `?view=*` bookmarks automatically redirect.

---

## Using the Operations Workspace on a Phone

The workspace is built for one-handed phone use (P3-E33, P3-E43, P3-E44, P3-E45). On screens narrower than a tablet:

- **5-tab bottom navigation bar:** Five 48px touch targets stay pinned at thumb reach — **Today · Leads · Bookings · Schedule · Menu** (with live badge counts on Leads, Bookings, and Menu). Tap **Menu** to open the full grouped sheet for **Live Board**, **Hours & Pay**, **Billing**, **Agreements**, **Client Feedback**, **Team**, **Website & Insights**, **Admin**, and **EN/FR**.
- **Direct links:** Every section and record drawer has its own URL (e.g. `/leads/<id>`, `/staff`, `/pay?view=payroll`). Refreshing, going back, or tapping a link from a text/email alert opens the exact screen.
- **Dialogs & Drawers:** Slide-over detail drawers and modals (New Booking, New Agreement, Register Staff, Command Palette) fill the screen with a top close button and sticky actions; press **Esc** on a keyboard to close.
- Wide tables (bookings, staff, audit logs, payroll) scroll sideways inside their card without causing page-level horizontal scroll.

---

## Checking for New Quote Requests

Every request sent from the website arrives as a **Pending Confirmation** booking. You are alerted two ways:

- **Text message** to the owner's mobile, within seconds of the request:
  `Fresh Nest Co.: New quote request — Diane Lafleur, Standard Clean, 2026-10-15, 6135550100. Ref #ABCD1234. Follow up within 24 hours.`
  The `Ref #` matches the "Request reference" the client sees on their thank-you page, so you can find their request if they call.
  Alerts go to **(613) 861-8812** unless an `OWNER_PHONE` environment variable is set for the Cloud Functions. That number must be able to receive texts. If it is a landline, set `OWNER_PHONE` to the owner's mobile (E.164 format, e.g. `+16135550100`).
- **"New quote request" email** to the office alert inboxes (Resend live on `freshnestco.ca` since 2026-11-14; hitting **Reply** on a quote alert replies directly to the customer).

> **Email status (P3-E30):** Automated transactional emails (confirmations, quote alerts, e-agreements, staff welcomes) are **live via Resend** (`Reply-To` currently routes client replies to `hr.freshnest@gmail.com`). Dedicated `@freshnestco.ca` Zoho Mail inboxes (`hello@`, `hr@`, `lauren@`) are still being finalized. Check the **Pipeline** tab regularly to keep the 2-hour / 1-hour business-hours first-contact target.

### Finding pending requests
1. Sign in at **[ops.freshnestco.ca](https://ops.freshnestco.ca)** and open **Bookings** (`/bookings`) — or click **Pending bookings awaiting confirmation** straight from **Today** (`/today`).
2. Set **Booking Status** to **Pending Confirmation**. Everything already handled drops out of the list.
3. Set **Sort By** to **Submitted At** and **Sort Order** to **Descending**, so the newest requests are at the top. (The default sorts by the client's preferred cleaning date, which buries new requests.)
4. Leave **Start Date / End Date** as they are. They filter on the **preferred cleaning date** (90 days back to 180 days ahead), so new requests are always included.
5. The list loads 50 bookings at a time. Sorting only reorders what is loaded, so if **Load More** shows at the bottom, click it until it reads "No more bookings".
6. To find one client, type their name, email, phone or address in the search box. Use the `Ref #` from the text to match the request with the **Booking ID** shown in its detail panel (the reference is the ID's first 8 characters).

### Working a request
1. Click the row to open its details: contact information, property, add-ons, notes, and the client's **language**.
2. Call or email the client with a quote **in their language** (EN or FR) within 24 hours. No price is ever shown on the website (P3-E29), so this is where pricing is agreed.
3. **Client accepts** → change **Status** to **Confirmed**, then click **Confirm booking** in the box that asks you to check. This creates the job for the Dispatch Board. It does **not** message the client, so agree the date and time with them directly. They get the day-before reminder text automatically.
4. **Client declines** → change **Status** to **Cancelled**, then click **Cancel booking** in the box that asks you to check. This sends the owner a cancellation text; nothing is sent to the client.

---

## Creating a Phone-In or Walk-In Booking

When a client calls or walks in, you can enter their booking directly from the admin dashboard without them needing to use the website.

1. Go to the **Bookings** tab.
2. Click the **New Booking** button (top-right of the bookings panel).
3. Fill in the three sections:
   - **Service & Property** — service type, property type, bedrooms/bathrooms, pets, add-ons
   - **Schedule & Contact** — preferred date, client name/email/phone/address, frequency, notes
   - **Admin Controls** — communication language, lead source (`Phone Call` or `Walk-In`), assign a cleaner (optional), set the initial status, and the **Checklist** (optional — leave it on **Automatic** to use the saved list for the service type; see [Checklists on Jobs](#checklists-on-jobs))
4. **Status options:**
   - `Pending Confirmation` — creates the booking as a **quote request**. The client immediately receives a "we received your request — we'll follow up with a quote" email/SMS (P3-E29). Use this when the price still needs to be agreed.
   - `Confirmed` — creates the booking, immediately sends a "your booking is confirmed" email/SMS to the client, and creates a job document. Use this when the price was agreed on the call. A warning banner appears if no cleaner is assigned yet.
5. **Marketing consent** — only check this box if the client explicitly opted in during the call.
6. Click **Create Booking**. The booking appears at the top of the bookings list.

> **Note:** Phone-in and walk-in bookings do **not** trigger the owner text alert, since you entered them yourself.
> **Note:** Client email/SMS is sent **once, when a booking is created** — wording depends on the status at creation (`pending` → "quote request received", `confirmed` → "booking confirmed").
> **Changing a booking from `pending` to `confirmed` later does not send any message to the client** (it creates the job only). After a client accepts a quote, confirm the date and time with them directly by phone or email.

---

## Viewing and Managing Bookings

### Booking Statuses
| Status | Meaning |
| :--- | :--- |
| `pending` | **Quote request** — the website shows no prices (P3-E29). Call or email the client within 24 hours with a quote, then set to `confirmed` once they accept |
| `confirmed` | Booking confirmed and scheduled |
| `completed` | Clean completed |
| `cancelled` | Booking cancelled by client or owner |

### Updating a Booking
1. Find the booking in the dashboard table.
2. Click the booking row to expand the detail panel.
3. Use the **Status** dropdown to update the status. Changing to **Confirmed** or **Cancelled** first shows a box naming the client and date. Click the confirm button to go ahead, or **Keep booking** to leave the status as it was.
   *   **Checklist:** under the cleaner assignment, **Change checklist** sets the job's task list. See [Checklists on Jobs](#checklists-on-jobs).
4. Use the **Assigned To** field to assign a cleaner by name (or click custom to type a custom name).
    *   **Constraint Intercepts:** The system automatically checks cleaner constraints (monthly earnings cap, travel buffers, and **Blocked Windows**). If a violation occurs, a modal prompts you for a mandatory override reason. Overrides are recorded in the audit logs.
    *   **Privacy Safeguard:** Blocked window labels (e.g. "Recovery meeting") remain strictly confidential and are never exposed in the override warning.
5. **Referral Metadata:** If a referral code was applied, it is highlighted under the booking metadata in this panel (shows referral code used).

---

## Visual Dispatch Board

The **Visual Dispatch Board** tab provides a daily grid view where you can manage shifts and assignments using drag-and-drop:
*   **Daily Schedule Grid:** Each column represents an active staff member (cleaner or lead) with their role. The rows show the hours from 8:00 AM to 6:00 PM.
*   **Unassigned Sidebar:** A docked, collapsible panel on the left displays unassigned jobs for the selected day.
*   **Drag-and-Drop Assignment:** Drag any job card from the unassigned sidebar and drop it onto a staff column. The card will automatically span the scheduled time slot in that cleaner's column.
*   **Availability & Buffer Audits:** Dropping a job automatically triggers real-time scheduling intelligence audits:
    *   **Earnings Cap Warning:** Flags if the cleaner's projected monthly earnings will exceed their ODSP/financial limit.
    *   **Transit Buffer Check:** Flags if the gap between shifts violates the travel buffer (e.g., 30m for drivers, 60m for transit users), unless both addresses share the same postal prefix (FSA).
    *   **Blocked Windows Conflict:** Flags if a cleaner has blocked out that day/time block.
*   **Override and Audit Logging:** Any detected conflict prompts the **Administrator Override Required** modal. Confirming the assignment requires an override reason, which is recorded in **Audit Logs** with the change itself (who, when, the reason and the override type). Cancelling the modal returns the card to its original position.
*   **Safe to Earn Meter:** Each column header features a color-coded bar (green/amber/red) indicating the cleaner's monthly progress towards their monthly earnings cap.

---

## Checklists on Jobs

Every job has a checklist: the tasks the cleaner ticks off in the staff app, with photo proof where required. Saved lists are managed on the **Checklist Templates** tab. A job gets one automatically (the active saved list for its service type), and you can change it before work starts.

**Where to change it**
- **Bookings tab:** open the booking, then **Checklist → Change checklist** (under the cleaner assignment).
- **Dispatch Board:** click the **📋** chip on a job card. The number is how many tasks the job has.
- **New Booking dialog:** the optional **Checklist** field.

**In the Checklist dialog**
- **Saved list:** pick a list. Its tasks are shown before you save.
- **Custom list:** build a list for this job only. Start from a blank list or a copy of a saved one, then add, remove or drag tasks into order. Every task needs an English **and** a French name, because cleaners see the list in their own language.
  - Tick **Save as a new saved list** (and give it a name) to reuse it later. It then appears on the Checklist Templates tab.
- **Use this list for future visits** (recurring bookings only): later visits created by the auto-renewal get the same list. A custom list must be saved as a saved list for this.
- **Save checklist** applies it.

**Good to know**
- **The job keeps its own copy.** Editing or deactivating a saved list later does **not** change jobs that already have it. To update an upcoming job, open its checklist and pick the list again.
- **Locked once work starts.** After the cleaner checks in or completes a task, the checklist can't be changed. The dialog says so and only shows the tasks.
- **Before a job exists** (pending booking), the choice is stored on the booking. The job gets it when the booking is confirmed.

---

## Team & Roles (Owners only)

The **Team & roles** tab lists everyone with office access and lets an Owner change it.

- **Give access:** enter the person's email, choose **Manager** or **Owner**, then click **Give access**. If they've never signed in to the site, they're **pre-approved**: they get the role the first time they sign in with that email. If they're already signed in, they need to sign out and sign in again.
- **Make Owner / Make Manager:** switches someone between the two roles.
- **Remove access:** asks you to confirm, then takes away office access. Someone who is also on staff keeps the staff app.
- **Older entries:** an entry added by hand in the early setup may be saved under an account ID. The tab shows its email instead. If that account no longer exists, it shows as **Unknown account** and you can only remove it. Changing or removing an older entry also tidies it into the normal email form.
- **You can't change your own role.** Ask another Owner, so there is always at least one Owner.
- **After any change,** the person needs to **sign out and sign in again** before the new access applies.
- **Alert phone & language:** Set each office member's mobile number and preferred alert language (EN/FR) directly on their row so lead assignments and daily follow-up digests reach them by SMS and email in their language.
- Every change is recorded in **Audit Logs**: who made it, when, and the old and new role.

## Sales Pipeline Tab

The **Pipeline** tab tracks every incoming cleaning quote request from first contact to **Won** or **Lost** (recurring renewals are excluded automatically):

- **Views & filters:** Switch between **My leads** (default), **Unassigned**, and **All leads**, filter by stage, **Airbnb only**, or **Site visit only**, and toggle between the **Priority List** (overdue first → due today → oldest uncontacted) and the desktop **Board View** (with keyboard-accessible stage dropdowns on every card).
- **2-click reassign:** Pick any eligible owner (**Owner**, **Manager**, **Supervisor**, **Lead Cleaner**, **Cleaner**, or **Contractor**) directly on a row or inside the detail panel. The new owner receives an email and SMS in their language (plus an in-app notification for staff/contractors). Assigning a lead to yourself does not send a duplicate alert.
- **First-contact SLA:** Uncontacted requests are flagged **Overdue** after **2 business hours** (cleaning request) or **1 business hour** (in-person site visit — defaulted on Commercial and Post-Construction, or toggled manually), counted in `America/Toronto` business hours (`Mon–Fri 08:00–18:00`, `Sat 09:00–15:00`, Sunday closed).
- **Contact log, quotes & outcomes:** Log calls, SMS, emails, and notes (logging your first call/SMS/email automatically records `firstContactAt` and moves `New → Contacted`), record an internal quoted amount (never shown on the public site), open **Create E-Agreement** prefilled from the lead, mark **Won** (confirms the booking and creates the Dispatch job), or mark **Lost** with a required reason (does not send the customer-cancellation SMS).
- **Daily digest & Analytics:** Every morning at `08:00 America/Toronto`, each owner receives an email digest of leads due or overdue that day. Open **Analytics → Sales Pipeline Metrics** for open leads by stage, median business-hours first contact, conversion by source and owner, won quoted value, and lost reasons.

## Client E-Agreements Tab

The **Agreements** tab lets **Owners** and **Managers** create private, click-to-sign service agreements (Residential or Commercial, in English or French) and track each agreement from **Sent** → **Viewed** → **Signed**.

- **Create an agreement:** Click **+ New Agreement**. Optionally pick an existing booking to prefill the client's name, email, phone, address, service type, frequency, and language — or enter them by hand. Confirm the agreed rate (`Hourly`, `Flat per visit`, or `Monthly`; defaults to `Hourly` at `$75.00/hr`), tax-exempt option (when applicable), cancellation/lockout terms (prefilled from **Settings & Policies** and frozen on the agreement), and link validity (`7`, `14`, `30`, or `60` days; default `30`).
- **Deliver the link:** When created, copy the private link (`https://www.freshnestco.ca/agreement/<token>`) right away — for security, only its cryptographic hash is stored so the raw link cannot be viewed again. You can also tick **Email signing link to client now** to send it immediately in the client's language.
- **Reissue or expire:** Open any unsigned agreement and click **Reissue Link** to generate a fresh link (the old link stops working immediately), or **Expire Link** to cancel it.
- **Signed PDF & Access Codes:** Once signed, both the client and the office automatically receive a signed PDF copy by email. You can download the PDF anytime from the agreement's detail panel. Any door codes, alarm codes, or key locations entered by the client are stored separately under **Reveal Access Codes** and are **never** printed in the PDF or sent by email.
- **Privacy deletion requests (Owner only):** Signed agreements are kept for 7 years. If a client requests data deletion (PIPEDA / Quebec Law 25), an **Owner** can click **Clear Access & Answers** and enter a reason to permanently erase door/alarm codes and personal notes while keeping the signed legal record intact.
- **Audit trail:** Every create, view, reissue, sign, expire, and redaction event appears in the agreement's **Show history** section and in **Audit Logs**.

---

## Settings & Policies Tab

The **Settings & Policies** tab stores company-wide operational rules in one versioned record (`settings/policy`) so you can adjust buffers, thresholds, and notice windows without waiting for a software release.

- **Who can view and edit:** **Owners** can edit and save policy settings. **Managers** can open the tab and inspect all current values and the **Policy Version History** in read-only mode.
- **Five policy sections:**
  1. **Scheduling & Travel Buffers:** Default travel buffers for personal vehicles (`30` min) and public transit (`60` min), minimum same-area buffer (`10` min), daily scheduled hours ceiling (`10` h), rolling schedule horizon (`8` weeks), schedule freeze window (`7` days), shift-claim undo window (`15` min), and swap notice (`12` h). Changing the default vehicle or transit buffer immediately updates conflict checks on the **Dispatch Board**, **Booking Detail Panel**, **Shift Board**, and **Claim Job**.
  2. **Staff Earnings, Time & Attendance:** Default ODSP monthly earnings cap (`$1,000` CAD, available as a one-click preset when registering new staff), Safe-to-Earn amber caution threshold (`$100` CAD, used live by the staff profile earnings gauge), vacation notice (`14` days), max concurrent staff off (`2`), GPS check-in radius (`250` m), and timesheet variance threshold (`15` min).
  3. **Client Policies & Fees:** Standard/Airbnb cancellation window (`24` h), Deep/Specialty cancellation window (`48` h), service quality re-clean report window (`24` h), late cancellation fee, and client lockout fee.
  4. **Compliance, Retention & Emergency Contacts:** Job verification photo retention (`90` days), signed agreement & tax record retention (`7` years), primary emergency dispatch phone (`(613) 861-8812`), and backup emergency contact name and phone.
  5. **Sales Pipeline & First-Contact Targets:** Default lead owner email (auto-assigned to every new incoming quote request; blank falls back to `OWNER_EMAIL`) and business-hours first-contact targets for standard (`120` min) and site-visit (`60` min) leads.
- **Version History & Audit Trail:** Every save increments the policy version (`v1`, `v2`, `v3`…), records an immutable snapshot and field-by-field diff in **Policy Version History** at the bottom of the tab, and writes an entry to **Audit Logs** (`policy_change`).

## Audit Log and History
Every change that matters is recorded automatically by the server — you don't have to do anything. Nobody can edit or delete these entries, not even an Owner. They are kept for 7 years.

**What each entry shows:**
- **Created / Changed / Deleted**, the record (e.g. *Booking · Margaret Storey · 2026-11-05*) and when.
- **Who:** the person's email, *Website visitor* (quote form), *System (…)* for automatic changes (e.g. renewals), or *Unknown (older app version or direct change)*.
- **From which app:** Admin panel, Staff app, Customer portal, Website form or System.
- **Each changed field**, old value crossed out → new value, plus any reason and override type typed on the Dispatch Board.
- **Deletes** keep a copy of the record as it was (tap *Record as it was when deleted*).

**History on a record (fastest way to answer "who moved this visit?"):**
- **Bookings:** open a booking and tap **Show history** — it lists the booking and its visit together, newest first.
- **Dispatch Board:** tap the 🕘 button on a card.
- **Staff Registry:** tap **History** on a staff member's row (status, role, earnings limit, availability, contact details, terms).

**Audit Logs tab:** search by person, client, record ID or reason, and filter by record type, person, app, override type and a date range. **Clear filters** resets them.

**Not recorded separately:** each checklist tick and photo upload (the visit keeps those with their times). Starting and finishing a visit *is* recorded.

## Analytics & Metrics Tab

The **Analytics & Metrics** tab contains two sub-tabs to segment marketing/sales performance from operations:

### A. Marketing & Sales
*   **KPI Cards:** Track estimated total bookings count, estimated revenues (calculated dynamically in-memory based on property specs), average booking values, and **Referred Bookings** (total volume of cleans generated via referral codes).
*   **Time Range Filter:** Filter your charts by *All Time*, *Last 30 Days*, *Last 90 Days*, *Year to Date (YTD)*, or *This Month*.
*   **Lead Source Distribution:** A visual donut chart showing booking distribution by marketing channels (organic, google ads, referrals, facebook ads, direct).
*   **Monthly Trends:** A bar chart tracking estimated revenues month-over-month.
*   **Performance Table:** Shows booking count, total estimated revenue, average value, and percentage conversion share for each lead channel.

### B. Operations & Fulfillment
*   **KPI Cards:** Track **Job Completion Rate** (percentage of completed vs scheduled jobs), **Shifts Completed** (total jobs finished), **Total Labor Cost** (payroll expenses calculated using job scheduled durations and snapshot rates), and **Avg Job Duration** (average check-in to check-out time).
*   **Time Range Filter:** Filter metrics by *Today*, *This Week*, *This Month*, or *Custom Range* (using date-pickers).
*   **Fulfillment Share Chart:** A visual chart of jobs breakdown (completed, in-progress, assigned, unassigned).
*   **Labor Cost Breakdown:** A chart dividing labor expenses by cleaner roles.
*   **Staff Utilization Breakdown:** A table listing each active cleaner, their assigned shifts, completed shifts, and completion rate.

---

## Staff Registry Tab

*   **View Registry:** Lists all employees with their names, roles, statuses, and contact information.
*   **Register New Staff:** Click **Register New Staff** to open the creation modal. Fill in the person's name, email, phone, role (`cleaner`, `lead`, `supervisor`, or `contractor` — contractors see **My Leads** and **Profile** only in the staff app), default transport mode, transit buffer minutes, and monthly earnings limit (useful for ODSP tracking). Creating the profile registers the email to allow secure login.

---

## Attendance Tracker (`Team → Attendance` on `ops.freshnestco.ca`)

When an employee calls in sick or misses a shift and you reassign their shift in Camelo, **Attendance** preserves visibility into unplanned absenteeism, notice timing, day-of-week patterns, and teammates who step up to cover.

*   **Office-only privacy:** Only **Owners** and **Managers** can view or log attendance records; cleaners never see them in `/me/*`.
*   **Fast ~10-second logging from anywhere:** Click **Log absence** from **Today** (`/today` Quick Actions), any cleaner card on **Live board** (`/live`), cleaner headers on **Schedule** (`/schedule`), the **Attendance** page (`/attendance`), or `Ctrl/⌘-K`. Logging from Live board or Schedule automatically pre-fills the cleaner, date, scheduled hours, and affected clients.
*   **Event types tracked (unplanned only):** `Sick`, `Family / Caregiver`, `Personal / Other`, `No-call / No-show`, and `Left early`. Planned vacations remain in Camelo so absenteeism metrics stay clean.
*   **Multi-day illnesses & duplicate guard:** Set an optional **Through date** (up to 14 consecutive days) to create one entry per day so each day can track its own coverage. If an entry already exists for that employee and date, the form prompts you to edit the existing record instead of creating a duplicate.
*   **Privacy reminder (Ontario ESA / PIPEDA):** Use the optional note field for operational context only (e.g., *"Texted at 7:15 AM, shifts reassigned"*). Never record medical diagnoses, symptoms, or personal health details.
*   **Per-cleaner summary & CSV export:** Review 30-day, 90-day, 365-day, or YTD totals, **Absence rate** (% of scheduled workdays, calculated on 30d/90d windows), short-notice and no-show counts, recurring day-of-week chips (e.g., `Mon ×3`), **Covered for others** counts, and Watch/Flag highlights (`Watch`: 2+ in 30d or 4+ in 90d; `Flag`: 3+ in 30d, 5+ in 90d, or any no-show). Click any cleaner's name to filter the log, or click **Download CSV** to export. Removing an entry soft-deletes it from active totals while retaining it for 7-year HR audit records.

---

## Pay Rate Management Tab

*   **Active Pay Rates:** Displays the current active hourly rate in CAD for Cleaners, Lead Cleaners, and Supervisors.
*   **Configure New Rate:** Set a new hourly rate for any role. You can choose to have it take **Immediate Effect** or uncheck it to select a custom future date and time for scheduled rate adjustments.
*   **Chronological Rate History:** A table listing all configured rates sorted by effective date, displaying their status (Active, Scheduled, or Historical) and who created them.


---

## Reviews Moderation Tab

*   **View Pending Reviews:** Lists all customer reviews that have been submitted but not yet moderated. Shows reviewer name, location (automatically formatted based on address), selected language, rating (1-5 stars), review text, and submission date.
*   **Approve Review:** Click **Approve** to immediately make the review public on the `/reviews` page.
*   **Reject Review:** Click **Reject** to hide the review. For compliance and auditability (P12 Lauren), rejected reviews are flagged in Firestore as `rejected: true` but are not deleted from the database.


---

## Automated Recurring Booking Auto-Renewal

To maximize retention and ensure cleaning consistency, a scheduled daily background script runs at **2:00 AM America/Toronto time** (ADR-020):
1. **Target Identification:** The function identifies bookings marked as `confirmed` or `completed` with a frequency of `weekly`, `biweekly`, or `monthly`.
2. **Next Date Window:** It projects the next occurrence (+7, +14, or +30 days). If that next date is within a 14-day window from today, it initiates renewal.
3. **De-duplication Check:** The system verifies that no active booking already exists for that user on that specific date.
4. **Draft Generation:** If clear, a new booking is generated with status `pending`, copying all property parameters, preferences, notes, preferred cleaners, the client's existing referral code and the checklist chosen for future visits (if any). It is marked as a renewal (`createdBy: system:recurring-renewal`).
5. **Owner Alert:** The owner gets a **"Recurring renewal"** text and email asking them to confirm the visit. The client is **not** sent a "quote request received" email or SMS, and no new referral code is created.
6. **Confirm to schedule:** Set the renewal to `confirmed` in the admin panel. That creates the job for dispatch, and the client then gets the usual day-before reminder SMS.

> **Reminder SMS:** the day-before reminder goes only to `confirmed` bookings. A `pending` quote request or unconfirmed renewal gets no "your cleaning is tomorrow" text.

---

## Firestore Databases

| Environment | Database | Used For |
| :--- | :--- | :--- |
| Production | `(default)` | Real client bookings |
| Development | `freshnest-dev` | Testing and preview PRs |

To view databases: [Firebase Console → Firestore](https://console.firebase.google.com/project/freshnest-aa51e/firestore)

---

## Managing the Before & After Gallery

The **Gallery** tab on the admin page is where photo pairs are added and managed. It works on a phone.

**To add a pair**

1. Open the admin page, choose the **Gallery** tab, then **Add a pair**.
2. Pick the service and type a caption in English and in French. Do not include the client's name or address.
3. Choose **Choose or take a photo** for the before photo, then again for the after photo.
4. Use the slider under each photo to choose what stays in frame. The shaded edges are trimmed in the grid view.
5. Tick the box confirming the client agreed to the photos being shown, then choose **Save pair**.

Every photo is fitted to the same square shape and shrunk for fast loading. Its location data is removed
before it leaves your phone. A new pair is saved as **Not published** so you can check it first.

**On each pair you can**

| Button | What it does |
|---|---|
| Publish / Unpublish | Shows or hides the pair on the public gallery |
| Show on home page / Remove from home page | Adds or removes it from the home page preview |
| Move up / Move down | Changes the order pairs appear in |
| Edit | Change the captions or service, or replace a photo |
| Delete | Removes the pair and its photos for good |

**If a photo is refused:** it is either not a JPEG/PNG (pick it on a phone, which converts it for you),
could not be opened, or is smaller than 600 pixels on its shorter side.

Published pairs only appear to visitors once the gallery itself is switched on (see below).

---

## Showing the Gallery, Team and Reviews Sections

Public sections are controlled by feature flags in `apps/customer/src/lib/config.ts` (P3-E31 / P3-E32). **`SHOW_GALLERY` is now live (`true`)**; `SHOW_TEAM` and `SHOW_REVIEWS` remain hidden (`false`) until their content is ready:

| Switch | Current | What it shows when set to `true` |
|---|---|---|
| `SHOW_GALLERY` | `true` (live) | Before/after section on the home page, the footer Gallery link, and the `/gallery` page |
| `SHOW_TEAM` | `false` | Meet the Team on the home page and the About page |
| `SHOW_REVIEWS` | `false` | Reviews on the home page, the footer Reviews link, the `/reviews` page, the "4.9 / 5 Google Rating" trust bar item, and the rating shown to search engines |

To show a section: change its switch from `false` to `true`, update the expected values in
`apps/customer/src/lib/sectionFlags.test.tsx`, open a PR, and merge it (merging deploys).
While a page is hidden, `/gallery` and `/reviews` send visitors to the home page.

---

## Automated Timesheet Approval (`ops.freshnestco.ca`)

On **Timesheets → Unapproved timesheets** (`/pay?view=review`), every unapproved timesheet is automatically checked against Fresh Nest's approval rules:

- **Scheduled time (±15 min default):** Clock-in within ±15 min of scheduled start, clock-out within ±15 min of scheduled end, AND total worked duration within ±15 min of scheduled duration.
- **Multi-cleaner team agreement (±5 min default):** On jobs with 2 or more cleaners, every scheduled partner must have a completed timesheet, and partners sharing a scheduled start or end time must clock in/out within 5 minutes of each other. Staggered shifts compare matching scheduled boundaries only. If any partner on the visit is flagged, the entire visit is held for manual review together.
- **Always held for manual review:** Incomplete checklists (`<100%`), cleaner/office notes or human comments (Camelo's automatic system logs are ignored), hand-entered timesheets, unlinked/overlap-guessed shifts, open clock-ins, rejected/leave/On Call entries, overlapping timesheets, or entries over 12 hours.

### Two Ways to Use It
1. **1-click "Approve X clean" (Owner & Manager):** Both Lauren and Ryan see **✓ Clean** badges and specific **hold-reason pills** on every row. Clicking **Approve X clean** opens the standard preview/confirm box with only the clean entries (no cool-off delay needed when approving manually).
2. **Hourly background auto-approval (Owner-only):** Click **Configure auto-approve** at the top of Unapproved timesheets to choose:
   - **Off (default):** Manual 1-click only.
   - **Dry-run preview:** Runs hourly (8 AM–9 PM Toronto) and shows what *would* have been approved without changing Camelo. You can also click **Run dry-run preview now** at any time.
   - **Live auto-approve:** Runs hourly (8 AM–9 PM Toronto) after the configured cool-off (default 60 min after visit completion). Only evaluates visits completed **after Live mode was enabled** in the current pay period — older backlog is never retroactively auto-approved.
   - Every auto-approved entry is recorded in the 3-year change log (`auto-approve@system`) and summarized in the collapsible **Auto-approved this period** panel on Unapproved timesheets and the status bar on **Today** (`/today`). Managers see rules read-only.

### Duplicating a Missing Partner's Timesheet
When one cleaner clocked in and out on a multi-cleaner visit and their partner forgot to punch in:
1. Click **Duplicate for {Partner}** on the waiting cleaner's row (or **Duplicate {Partner}'s times** in **Scheduled but no timesheet** below, which also works if the first partner was already approved).
2. If both partners had the same scheduled hours, the **Confirm** banner opens immediately with the actual clock-in/out times, the missing partner's own scheduled position, and any **Attendance** absence warning for that day. If the shifts were staggered (or 2+ partners clocked in more than 5 minutes apart), the pre-filled form opens first so you can double-check the times.
3. Confirming creates the missing partner's entry as a **Draft**, saves an automatic `"Duplicated from {Partner}'s timesheet"` note in Camelo, and records the source in the change log. Once you review and approve that draft, the first cleaner's row can clear to **✓ Clean**.

---

## Upcoming Week Capacity Report (`ops.freshnestco.ca`)

Open **Schedule → Capacity** (`/schedule?view=capacity`), click **Capacity** under **Operations** in the left sidebar, or press `Ctrl/⌘-K` and search **Capacity**.

- **Defaults to Next week (Mon–Sat):** Use **This week / Next week / +2 weeks** shortcuts or the arrow buttons to step across weeks. Sunday stays hidden unless cleaning shifts exist on Sunday.
- **Published + Unpublished shifts included by default:** Both released Camelo shifts and unpublished drafts (`DRAFT` / `READY`), plus unassigned (`OPENING`) visits, count against daily team capacity so you never overbook while building next week's schedule. Use the **Shifts** toggle (**All shifts / Published only / Unpublished only**) whenever you want to compare committed vs. draft load.
- **8:00 AM – 3:00 PM start window & 15-min travel buffer:** Pick the visit length you need to fit (**1.5h / 2h / 3h / 4h**, default **2h**). The report highlights exact bookable start windows for each cleaning team lane and any open teams, and shows **On Call** staff separately as backup. Open slots that would push a cleaner over **10h/day** or **44h/week** stay visible with an amber warning badge.
- **Shared defaults & temporary adjustments:** Click **Capacity settings** (both Lauren and Ryan can edit) to update the saved Mon–Sat team targets (default: 3 teams Mon–Fri, 1 on Sat), earliest/latest start window, or travel buffer. For one-off changes (like a sick day or holiday), use the **− / +** team buttons directly on any day card without changing saved defaults, then click **Reset** when done.
- **Copy open slots:** Click **Copy open slots** to copy a clean English or French availability list for the selected visit length straight into a client text or email.

---

## Deploying Updates

### Automatic on merge to `main` (`firebase-deploy.yml`)
- Merging a PR to `main` automatically deploys only the areas that changed: `functions:default`, `freshnest-prod` (public Customer Site), `freshnest-fsm` (retired redirect stub), and emulator-tested Firestore/Storage rules & indexes (ADR-018).
- Opening a PR runs path-filtered tests and posts ephemeral 7-day `freshnest-dev` preview URLs (`firebase-preview.yml`).

### Unified Operations Hub & Admin (`deploy-ops.yml` — Path-Filtered Auto-Deploy)
- Merging a PR to `main` that touches `apps/ops/**` (excluding `e2e/`), `packages/shared/**`, `functions-ops/**`, `firebase.json`, or `.github/workflows/deploy-ops.yml` automatically deploys `functions:ops` and/or `freshnest-ops` (`ops.freshnestco.ca`) and runs an automated `/api/health` SHA smoke check. Manual triggers are also available via **Actions → Deploy Ops → Run workflow**.

### Manual (Emergency)
```bash
npm run build
firebase deploy --only hosting:freshnest-prod
```

---

## Critical Rules

- **Never commit `.env.local`** — it contains private credentials.
- **Never modify `firestore.rules` without human review** — security changes require approval.
- **Never run `git push` directly** — always create a PR for review.
- **Always run `npm run build` before any deploy** — catch TypeScript errors before CI.
