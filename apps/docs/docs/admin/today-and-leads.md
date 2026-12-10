# Today & Sales Pipeline

## Today (`/today` — Business Command Center)

**Today** opens directly onto the full business overview above the fold:

- **Quick Actions & 4 KPI Tiles:** `+ New Booking`, `+ New Agreement`, `+ Register Staff`, `Log absence`, and `Quick jump ⌘K`, paired with live counts for **Open leads** (with overdue SLA pill), **Pending quotes** (with Camelo sync and unsigned agreement subline), **Timesheets to approve**, and **Billed this period**.
- **One Unified `Needs attention` Queue (left):** Puts **Sales & Quotes** first (overdue SLA leads, new uncontacted leads, Won leads waiting for Camelo sync, pending bookings, unsigned agreements, pending reviews), followed by **Paperwork** (timesheets and invoicing), **Yesterday**, **This pay period**, and **Coming up** (schedule flags).
- **Incoming Quotes & My Active Follow-Ups + Live Today (right):** Two non-overlapping live lists — **Incoming quotes** (brand-new uncontacted requests with `EN`/`FR` pills, service type, preferred date, `Ref #`, and 1-tap `Call`) and **My active follow-ups** (contacted / site-visit / quoted leads assigned to you) — above a compact **Live Today** card.
- **Performance & Deep-Dives (below the fold):** **This pay period so far**, **This month** CRM KPIs, **Recent kudos**, and folded **Schedule check** and **Trends** panels.

## Checking for New Quote Requests

Every request submitted on the public website arrives as a **Pending Confirmation** booking and appears immediately in **Incoming quotes** on **Today** and in **Leads** (`/leads`). You are alerted two ways:

- **Text message** to the office mobile within seconds of the request, including the client's name, service, preferred date, phone number, and `Ref #` (matching the reference the client sees on their thank-you page).
- **Quote alert email** to the office inbox — hitting **Reply** responds directly to the customer.

### Working a Quote Request

1. Open the lead from **Today** or **Leads** (`/leads`) to review contact info, property details, add-ons, notes, and the client's **language** (`EN` or `FR`).
2. Call or email the client **in their language** within the business-hours SLA target. Because no prices are shown on the public website, pricing is always agreed during this follow-up.
3. Log your call, SMS, or email in the **Contact Log** (the first logged outreach automatically records first contact and moves the stage from `New` → `Contacted`).

## Sales Pipeline (`/leads`)

**Leads** tracks every incoming quote request from first contact to **Won** or **Lost** (recurring renewals are excluded automatically):

- **Views & Filters:** Switch between **My leads** (default), **Unassigned**, and **All leads**; filter by stage, **Airbnb only**, or **Site visit only**; toggle between the **Priority List** (overdue first → due today → oldest uncontacted) and the desktop **Board View**.
- **2-Click Reassign:** Assign any eligible owner (**Owner**, **Manager**, **Supervisor**, **Lead Cleaner**, **Cleaner**, or **Contractor**) directly on a row or inside the detail panel. The new owner receives an email and SMS in their language (plus an in-app notification for staff/contractors).
- **First-Contact SLA:** Uncontacted requests are flagged **Overdue** after **2 business hours** (standard cleaning) or **1 business hour** (in-person site visit — defaulted on Commercial and Post-Construction, or toggled manually), counted in Toronto business hours (`Mon–Fri 8:00 AM–6:00 PM`, `Sat 9:00 AM–3:00 PM`, Sunday closed).
- **Outcomes:**
  - **Create E-Agreement:** Opens a prefilled [Client E-Agreement](/admin/bookings-and-agreements#client-e-agreements-agreements) straight from the lead.
  - **Won:** Confirms the booking and prompts you to send the client and job site into Camelo.
  - **Lost:** Requires a lost reason and does **not** send a customer-cancellation SMS.
- **Daily Digest:** Every morning at `8:00 AM` Toronto time, each lead owner receives an email digest of leads due or overdue that day.

## Sending a Won Lead to Camelo

When you mark a lead **Won** in **Leads** (`/leads`), you can push the client, job site, and notes straight into Camelo without re-typing:

1. Change the lead stage to **Won** and click **Save Lead Changes**. Click **Review & Send to Camelo** in the banner (or **Send to Camelo** in the lead header on any unsynced Won lead).
2. **Duplicate Check:** Fresh Nest searches existing Camelo clients by email, phone, and name. If a match appears, leave **Link to existing Camelo client** selected to prevent duplicates; otherwise keep **Create new Camelo client**.
3. **Job Site & Coordinates:** The **Clients** schedule is selected by default and the street address is geocoded automatically. For rural addresses (such as Cornwall Island / Akwesasne / Snye, QC), you can edit the address, enter latitude/longitude manually, or click **Use Cornwall Area Fallback Pin**.
4. **Notes:** Review and edit both notes before creating:
   - **Job Site Note** — visible to cleaners on shifts (pre-filled from booking notes and home basics; restricted e-agreement door/alarm codes are never copied automatically).
   - **Initial Camelo Client Comment** — visible to the office on the Camelo Client profile (tick which pipeline contact notes to include).
5. Click **Create in Camelo**. Once synced, the lead panel shows a **Synced to Camelo** summary card where you can also **Update Camelo Job Site Note** or **Add Camelo Client Comment** later. Every sync and note update is logged in **Audit Log**.
