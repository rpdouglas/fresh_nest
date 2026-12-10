# Website, Gallery, Reports & Settings

## Settings & Policies (`/settings`)

**Settings & Policies** stores company-wide operational rules in one versioned record so you can update buffers, thresholds, and notice windows without a software release. **Owners** can edit and save; **Managers** inspect current values and **Policy Version History** in read-only mode.

1. **Scheduling & Travel Buffers:** Default vehicle (`30` min) and transit (`60` min) buffers, same-area minimum (`10` min), daily hours ceiling (`10` h), rolling schedule horizon (`8` weeks), schedule freeze window (`7` days), shift-claim undo window (`15` min), and swap notice (`12` h).
2. **Staff Earnings, Time & Attendance:** Default ODSP monthly earnings cap (`$1,000` CAD), Safe-to-Earn amber caution threshold (`$100` CAD), vacation notice (`14` days), max concurrent staff off (`2`), GPS check-in radius (`250` m), and timesheet variance threshold (`15` min).
3. **Client Policies & Fees:** Standard/Airbnb cancellation window (`24` h), Deep/Specialty cancellation window (`48` h), quality re-clean window (`24` h), late cancellation fee, and client lockout fee.
4. **Compliance, Retention & Emergency Contacts:** Job verification photo retention (`90` days), signed agreement & tax record retention (`7` years), primary emergency dispatch phone, and backup emergency contact.
5. **Sales Pipeline & First-Contact Targets:** Default lead owner email and business-hours SLA targets for standard (`120` min) and site-visit (`60` min) leads.

Every save increments the version (`v1`, `v2`, `v3`…), records a field-by-field diff in **Policy Version History**, and writes an entry to **Audit Log**.

## Audit Log & Record History (`/audit`)

Every important change is recorded automatically by the server and retained for 7 years. Nobody can edit or delete audit entries, including Owners.

- **Fastest way to check a record:** Open any booking or agreement and tap **Show history**, or tap **History** on a staff row.
- **Audit Log filters:** Search by person, client, record ID, or reason, and filter by record type, person, app, override type, and date range. Deleted records preserve a full snapshot (*Record as it was when deleted*).

## Managing the Before & After Gallery (`/gallery`)

The **Gallery** page works right from your phone:

1. Tap **Add a pair**, choose the service type, and enter an **English and French** caption (never include the client's name or address).
2. Tap **Choose or take a photo** for the before photo and again for the after photo, then use the crop slider to frame each square image.
3. Tick the box confirming the client consented to sharing the photos, then tap **Save pair**. Location metadata (EXIF) is automatically stripped before upload, and new pairs start as **Not published** so you can review them first.
4. On any pair, use **Publish / Unpublish**, **Show on home page**, **Move up / Move down**, **Edit**, or **Delete**. Photos must be JPEG/PNG and at least `600px` on the shorter side.

## Reviews Moderation (`/reviews`)

- Lists customer reviews awaiting moderation with reviewer name, formatted location, language, star rating, and text.
- Click **Approve** to publish on the website, or **Reject** to hide it (rejected reviews remain archived for audit compliance).

## Reports & Analytics (`/reports`)

- **Marketing & Sales:** Track booking volume, estimated revenue trends, referred bookings, lead source distribution, and Sales Pipeline conversion metrics across selectable time ranges.
- **Operations & Fulfillment:** Review job completion rates, shifts completed, labor cost breakdown by role, average job duration, and staff utilization.
