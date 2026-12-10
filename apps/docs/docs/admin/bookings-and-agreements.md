# Bookings, Checklists & Agreements

## Viewing & Managing Bookings (`/bookings`)

### Booking Statuses

| Status | Meaning |
| :--- | :--- |
| `pending` | **Quote request** — call or email the client with a quote, then set to `confirmed` once they accept. |
| `confirmed` | Booking confirmed and scheduled. |
| `completed` | Clean completed. |
| `cancelled` | Booking cancelled by client or office. |

### Finding & Updating Bookings

1. Open **Bookings** (`/bookings`). To review incoming requests, filter **Booking Status** to **Pending Confirmation**, set **Sort By** to **Submitted At** and **Sort Order** to **Descending**.
2. If **Load More** appears at the bottom (lists load 50 bookings at a time), click it before sorting or searching older records. You can match a client's text-alert `Ref #` against the first 8 characters of the **Booking ID**.
3. Click any row to open the slide-over detail drawer (`/bookings/<id>`):
   - **Status:** Changing to **Confirmed** or **Cancelled** asks you to confirm the client name and date first.
   - **Assigned To:** Assign a cleaner by name. The system checks monthly earnings caps, travel buffers, and confidential **Blocked Windows** (never revealing a cleaner's private reason) and requires an override reason if a conflict is overridden.
   - **Checklist:** Click **Change checklist** to pick or customize the visit's task list.
   - **Show history:** Lists every change to the booking and its visit, newest first.

## Creating a Phone-In or Walk-In Booking

1. Click **+ New Booking** from **Today**, **Bookings**, or `⌘K`.
2. Complete **Service & Property**, **Schedule & Contact**, and **Admin Controls** (language, lead source `Phone Call` or `Walk-In`, optional cleaner, initial status, and optional checklist).
3. Choose the initial status carefully:
   - **`Pending Confirmation`** — sends the client a *"quote request received"* email/SMS immediately (use when price is still to be agreed).
   - **`Confirmed`** — sends the client a *"your booking is confirmed"* email/SMS immediately (use when price was agreed on the call).
4. Tick **Marketing consent** only if the client explicitly opted in during the call, then click **Create Booking**.

::: tip Good to know
- Phone-in and walk-in bookings do **not** trigger the owner SMS alert since you entered them yourself.
- Client confirmation email/SMS is sent **once, at creation**. Changing a booking from `pending` to `confirmed` later does not message the client automatically, so confirm the date and time with them directly (they still receive the automatic day-before reminder text).
:::

## Automated Recurring Booking Auto-Renewal

Every day at **2:00 AM Toronto time**, the system checks `confirmed` and `completed` recurring bookings (`weekly`, `biweekly`, `monthly`):

1. If the next occurrence (+7, +14, or +30 days) falls within the next 14 days and no booking already exists for that date, a draft `pending` renewal is created with the client's property details, notes, preferred cleaners, and saved future-visit checklist.
2. The office receives a **"Recurring renewal"** alert (no message is sent to the client yet).
3. Set the renewal to `confirmed` in **Bookings** to schedule it; the client then receives the normal day-before reminder SMS.

## Checklists on Jobs (`/checklists`)

Saved task lists are managed under **Team → Checklists** (`/checklists`). Every job automatically receives the active saved list for its service type, and you can change it before work starts from **Bookings → Change checklist** or inside **New Booking**:

- **Saved list:** Pick an existing template and preview its tasks before saving.
- **Custom list:** Build a one-off list (blank or copied from a saved list) and drag tasks into order. Every task requires both an English **and** a French name so cleaners see it in their language. Tick **Save as a new saved list** to reuse it later.
- **Use this list for future visits** (recurring bookings): Carries the chosen saved list forward onto future auto-renewals.
- **Locked once work starts:** Each job keeps its own snapshot copy; editing a template later does not alter already-scheduled jobs, and a job's checklist locks once the cleaner starts work.

## Client E-Agreements (`/agreements`)

**Owners** and **Managers** can create private, click-to-sign service agreements (Residential or Commercial, EN or FR) and track them from **Sent** → **Viewed** → **Signed**:

1. Click **+ New Agreement** (or launch it prefilled from a lead in **Leads**).
2. Confirm client details, agreed rate (`Hourly`, `Flat per visit`, or `Monthly`), tax-exempt option if applicable, cancellation/lockout terms (prefilled from **Settings & Policies** and frozen on the agreement), and link validity (`7`, `14`, `30`, or `60` days; default `30`).
3. **Deliver the link:** Copy the private signing link immediately (for security, only its hash is stored so the raw link cannot be viewed again), or tick **Email signing link to client now** to send it in the client's language.
4. **Reissue or Expire:** On any unsigned agreement, **Reissue Link** generates a fresh link and invalidates the old one immediately; **Expire Link** cancels it.
5. **Signed PDF & Restricted Access Codes:** Once signed, both the client and the office receive the signed PDF by email, and you can re-download it anytime from the agreement drawer. Door codes, alarm codes, and key locations are stored separately under **Reveal Access Codes** and are **never** printed in the PDF or emailed.
6. **Privacy Redaction (Owner only):** Signed agreements are retained for 7 years. If a client requests erasure of access details, an **Owner** can click **Clear Access & Answers** with a reason to permanently erase door/alarm codes and personal notes while preserving the signed legal record.
