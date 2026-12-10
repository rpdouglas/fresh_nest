# Team, Staff & Attendance

## Team & Roles (`/team` — Owners Only)

**Team & Roles** lists everyone with office access and lets an **Owner** manage it:

- **Give access:** Enter the person's email, choose **Manager** or **Owner**, and click **Give access**. If they have not signed in yet, they are **pre-approved** and receive the role on first sign-in. If they are already signed in, they need to sign out and sign in again.
- **Make Owner / Make Manager:** Switches someone between the two roles (you cannot change your own role, ensuring there is always at least one Owner).
- **Remove access:** Revokes office access after confirmation. Anyone who is also on staff keeps their Staff Workspace access.
- **Alert phone & language:** Set each office member's mobile number and preferred alert language (**EN** / **FR**) on their row so lead assignments and daily follow-up digests reach them in their language.
- Every role change is recorded permanently in **Audit Log**.

## Staff & Contractors (`/staff`)

- **View Registry:** Lists all staff and contractors with their roles, statuses, and contact details.
- **Register New Staff:** Click **+ Register Staff** (from **Staff**, **Today**, or `⌘K`). Enter name, email, phone, role (`cleaner`, `lead`, `supervisor`, or `contractor` — contractors see **My Leads** and **Profile** only in `/me/*`), default transport mode, transit buffer minutes, and optional monthly earnings limit (for ODSP/OSAP tracking).
- **History:** Click **History** on any row to see past status, role, earnings limit, availability, or contact changes.

## Attendance Tracker (`/attendance`)

When an employee calls in sick or misses a shift and you reassign their shift in Camelo, **Attendance** preserves visibility into unplanned absenteeism, notice timing, day-of-week patterns, and teammates who step up to cover.

- **Office-Only Privacy:** Only **Owners** and **Managers** can view or log attendance records; cleaners never see them in `/me/*`.
- **Fast ~10-Second Logging from Anywhere:** Click **Log absence** from **Today** (`/today` Quick Actions), any cleaner card on **Live Board** (`/live`), cleaner headers on **Schedule** (`/schedule`), the **Attendance** page (`/attendance`), or `Ctrl/⌘-K`. Logging from Live Board or Schedule automatically pre-fills the cleaner, date, scheduled hours, and affected clients.
- **Event Types Tracked (Unplanned Only):** `Sick`, `Family / Caregiver`, `Personal / Other`, `No-call / No-show`, and `Left early`. Planned vacations remain in Camelo so absenteeism metrics stay clean.
- **Multi-Day Illnesses & Duplicate Guard:** Set an optional **Through date** (up to 14 consecutive days) to create one entry per day so each day can track its own coverage. If an entry already exists for that employee and date, the form prompts you to edit the existing record instead of creating a duplicate.
- **Per-Cleaner Summary & CSV Export:** Review 30-day, 90-day, 365-day, or YTD totals, **Absence rate** (% of scheduled workdays on 30d/90d windows), short-notice and no-show counts, recurring day-of-week chips (e.g. `Mon ×3`), **Covered for others** counts, and Watch/Flag highlights (`Watch`: 2+ in 30d or 4+ in 90d; `Flag`: 3+ in 30d, 5+ in 90d, or any no-show). Click any cleaner's name to filter the log, or click **Download CSV** to export. Removing an entry soft-deletes it from active totals while retaining it for 7-year HR audit records.

::: warning Ontario ESA & PIPEDA Privacy Reminder
Use the optional note field for **operational context only** (for example: *"Texted at 7:15 AM, shifts reassigned"*). Never record medical diagnoses, symptoms, or personal health details.
:::
