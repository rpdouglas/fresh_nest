# Timesheets & Auto-Approve

Open **Operations → Hours & Pay → Unapproved timesheets** (`/pay?view=review`). Every unapproved timesheet is automatically evaluated against Fresh Nest's approval rules so you can clear clean visits in one click and focus only on exceptions.

## Clean vs. Held Rules

- **Scheduled Time (±15 min default):** Clock-in within ±15 min of scheduled start, clock-out within ±15 min of scheduled end, AND total worked duration within ±15 min of scheduled duration.
- **Multi-Cleaner Team Agreement (±5 min default):** On visits with 2 or more cleaners, every scheduled partner must have a completed timesheet, and partners sharing a scheduled start or end time must clock in/out within 5 minutes of each other. Staggered shifts compare matching scheduled boundaries only. If any partner on the visit is flagged, the entire visit is held for manual review together.
- **Always Held for Manual Review:** Incomplete checklists (`<100%`), cleaner or office human notes/comments (Camelo's automatic system logs are ignored), hand-entered timesheets, unlinked or overlap-guessed shifts, open clock-ins, rejected/leave/On Call entries, overlapping timesheets, or entries over 12 hours.

## Two Ways to Approve Clean Timesheets

### 1. One-Click "Approve X clean" (Owner & Manager)
Both Owners and Managers see **✓ Clean** badges and specific **hold-reason pills** on every row. Click **Approve X clean** to open the preview/confirm box with only the clean entries (no cool-off delay is required when approving manually).

### 2. Hourly Background Auto-Approval (Owner Only)
Click **Configure auto-approve** at the top of Unapproved timesheets to choose a mode:

- **Off (default):** Manual 1-click approval only.
- **Dry-run preview:** Runs hourly (8:00 AM–9:00 PM Toronto) and records what *would* have been approved without changing Camelo. You can also click **Run dry-run preview now** at any time.
- **Live auto-approve:** Runs hourly (8:00 AM–9:00 PM Toronto) after the configured cool-off (default 60 min after visit completion). Only evaluates visits completed **after Live mode was enabled** in the current pay period — older backlog is never retroactively auto-approved.
- Every auto-approved entry is recorded in the change log and summarized in the collapsible **Auto-approved this period** panel on Unapproved timesheets and in the status bar on **Today** (`/today`). Managers see the active rules in read-only mode.

## Duplicating a Missing Partner's Timesheet

When one cleaner clocked in and out on a multi-cleaner visit and their scheduled teammate forgot to punch in:

1. Click **Duplicate for {Partner}** on the waiting cleaner's row (or **Duplicate {Partner}'s times** in **Scheduled but no timesheet** below, which also works if the first partner was already approved).
2. **Safeguard check:**
   - If both partners had the same scheduled hours, the **Confirm** banner opens immediately with the actual clock-in/out times, the missing partner's own scheduled position, and any [Attendance](/admin/team-and-attendance#attendance-tracker-attendance) absence warning logged for that day.
   - If the shifts were staggered (or 2+ partners clocked in more than 5 minutes apart), the pre-filled timesheet form opens first so you can verify the exact times.
3. Confirming creates the missing partner's entry as a **Draft**, saves an automatic `"Duplicated from {Partner}'s timesheet"` note in Camelo, and logs the source in the change log. Once you review and approve that draft, the first cleaner's row clears to **✓ Clean**.
