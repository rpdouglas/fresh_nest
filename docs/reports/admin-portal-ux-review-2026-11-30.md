# Admin Portal — Main Page & Navigation Review (2026-11-30)

**Scope:** `/admin` in `apps/customer`: the page shell, header, section navigation, and the landing screen. The sections themselves (Pipeline, Dispatch and the rest) are only reviewed where they affect the main page.
**Personas:** P12 Lauren Arsenault (Owner, primary), P16 Ryan (Manager). Margaret's (P3) accessibility rules apply to admin under CLAUDE.md Rule 3.
**Builds on:** [`admin-mobile-review-2026-10-27.md`](admin-mobile-review-2026-10-27.md) (phone layout; P3-E33 shipped phase 1). That review required the desktop layout to stay pixel-identical. **This review drops that constraint:** the request is to modernise the desktop experience as well.
**Status:** Findings and recommendations only. No code changed. Any build work goes through a Phase A plan.

---

## 1. How it works today

| Area | Implementation | File |
|---|---|---|
| Route | A single route, `/admin`, rendered **inside the public marketing `Layout`** (Navbar + Footer). On desktop the cookie banner and install prompt also appear. | `apps/customer/src/App.tsx:110`, `components/layout/Layout.tsx` |
| Page | One 339-line component. It handles auth gating, the header, the tabs and 13 tab bodies, with each body wrapped in the same `motion.div` block, copied 13 times. | `apps/customer/src/pages/AdminPage.tsx` |
| Navigation | A flat strip of **13 horizontal tabs** (12 for Managers) with `?tab=` in the URL. Phones get a `<select>` instead. "Operations ↗" opens the Ops Hub in a new tab. | `components/admin/AdminSectionNav.tsx`, `adminTabs.ts` |
| Header | A large `text-5xl` "Admin dashboard" H1, a welcome line, and an avatar card with Sign out. | `AdminPage.tsx:93-149` |
| Landing screen | Defaults to **Bookings Management**: a "New booking" button, 3 counter tiles (Total / Pending / Confirmed), then filters and a table. | `components/admin/BookingsTable.tsx` |
| Analytics | Its own tab, with a second level of sub-tabs: Marketing / Operations. | `AdminPage.tsx:194-238` |

**Section order today:** Bookings · Pipeline · Agreements · Dispatch · Analytics · Staff · Checklist Templates · Pay Rates · Audit Logs · Reviews · Gallery · Settings · Team & roles.

---

## 2. Findings

### Information architecture and navigation
- **F1. Thirteen tabs, one level, no grouping.** The tabs mix:
  - daily work: Bookings, Pipeline, Dispatch;
  - weekly work: Staff, Reviews;
  - rare set-up: Templates, Pay Rates, Settings, Team;
  - compliance: Audit Logs.

  All of them get equal weight in a strip wider than the screen. At 1280px the strip already scrolls sideways, and nothing shows that more tabs are off-screen. Current guidance sees a top tab bar as working for about 3–6 areas and a sidebar beyond that.
- **F2. Labels name features, not jobs.** For example "Bookings Management", "Staff Registry", "Reviews Moderation" and "Analytics & Metrics". The long labels make the strip wider still.
- **F3. Nothing tells you where work is waiting.** No tab shows a badge or count, for example new leads, overdue leads, pending bookings, unassigned jobs, reviews awaiting approval or unsigned agreements. Lauren has to open each tab to find out. This works against her "10-minute windows" constraint (P12) and against Ryan's "see at a glance which of my leads are new or overdue" (P16).
- **F4. No deep links.** A section is a query string (`?tab=pipeline`). A single lead, booking or staff member has no URL of its own. So the lead-assignment email/SMS that Ryan receives (P16) cannot open *that lead*, and a booking cannot be shared with a colleague by link.
- **F5. Two office apps feel like two products.** "Operations ↗" leaves for `ops.freshnestco.ca` in a new tab. The Ops Hub has a different visual language: pill tabs, a parchment header and Tailwind v4 tokens. This split is expected during ADR-022 Phase 1–2. Still, nothing in the Admin Portal says what lives where (payroll, invoicing, live board) or prepares for the Phase 3 merge.
- **F6. No search.** There is no global way to find a client, booking, lead or staff member by name, phone or address. Search exists only inside the Bookings filters.

### Page shell and visual design
- **F7. The admin runs inside the marketing site.** Desktop admins see the public Navbar (Services, Locations, booking CTA) and the full marketing Footer. Desktop admins also get the cookie banner and install prompt. The page is capped at the public content width (`max-w-content`) and padded with `py-20`. This is the main reason it "feels like a website page, not an app".
- **F8. The header spends space on ceremony.** The `text-5xl` display-font H1, the welcome line and the boxed profile card take roughly the first 200px of every section, before any data. Modern tools keep the page title small and move the account to a menu in the corner.
- **F9. Animation on every tab switch.** Each tab change runs a fade-and-slide exit, then an entrance (`AnimatePresence mode="wait"`, 0.2s each). Switching sections therefore always waits ~0.4s. That feels slow in a tool used many times a day.
- **F10. Brand styling is applied to dense data screens unchanged.** The public brand (large display serif, generous spacing, `p-6` tiles) suits the marketing site. On data screens it means fewer rows on screen and no density control. The brand tokens are fine. The scale is the problem.

### Landing screen ("main page")
- **F11. The landing screen is a list, not a home.** Opening `/admin` lands on the full bookings table. Nothing says "here is what needs you today". Leading field-service tools now open on an action-oriented Home. In Jobber, for example, admins land on a workflow view with a to-do list (new requests, quotes needing changes, approved quotes to convert, jobs to invoice) plus today's appointments. Each to-do item opens the filtered list for that stage.
- **F12. ⚠ The counter tiles are wrong once there are more than 50 bookings.** `totalCount`, `pendingCount` and `confirmedCount` are computed from the **rows loaded so far** (`useBookings.ts:81-83`, page size `limit(50)`). As a result:
  - "Total bookings" stops at 50 until the admin pages further;
  - "Pending" undercounts any pending bookings beyond the first page.

  This is a correctness bug on the most-viewed screen. Fix it whatever else is decided.

### Performance and code structure
- **F13. Every section loads up front.** `AdminPage` statically imports all 13 section components, including DispatchBoard (886 lines) and the charting in AnalyticsDashboard. They all go into one lazy chunk, so the first admin load downloads everything.
- **F14. Analytics are fetched even when nobody looks at them.** `useAdminAnalytics()` runs at page level with no `enabled` flag. It calls the `getAnalyticsKPIs` Cloud Function on every admin visit, including before sign-in has finished, whichever tab is open.
- **F15. Copy-pasted section blocks.** The 13 identical `motion.div` wrappers and a hand-built analytics sub-tab strip make each new section a copy-paste job. A route-per-section layout removes this.

### What works and should be kept
- `?tab=` state, the phone `<select>` switcher, 48px targets and a visible focus ring everywhere (P3-E33).
- Owner-only gating of Team & roles, and read-only Settings for Managers.
- Every label goes through `t()`, so EN/FR is already handled.
- The dialogs have focus trap, Escape and scroll lock (`AdminDialog`, `useDialogBehavior`).

---

## 3. What modern equivalents do

| Pattern | Who does it | Relevance to Fresh Nest |
|---|---|---|
| **Action-oriented Home / to-do list.** Counts per workflow stage; each item opens the filtered list. | Jobber (admin Home), Housecall Pro, ServiceTitan "dispatch-first" homes | Directly answers F3/F11 and P12's "10-minute windows" |
| **Grouped left sidebar** (~240px, icons + labels, collapses to icons on tablet), with badges on items | Linear, Stripe Dashboard, Shopify Admin, Jobber web | Answers F1/F2; standard for admin tools with more than ~6 areas |
| **Command palette (Ctrl/⌘-K)** to jump to any page, record or action ("New booking", "Find Diane Lafleur") | Linear, Vercel, Stripe, GitHub | Answers F6; it supplements the sidebar and does not replace it |
| **Phone: bottom tab bar** for the 4 most-used areas plus "More" | Jobber, Housecall Pro and Shopify mobile apps | Better than a `<select>` for Lauren on her iPhone |
| **Record URLs and side sheets.** A row opens a right-hand panel with its own URL. | Stripe, Linear, HubSpot | Answers F4. Ryan's alert can link straight to his lead. |
| **App shell separate from the marketing site** | Every product above | Answers F7 |
| **Density and data-table conventions:** sticky header, column sort, saved filters/views ("My leads", "Today", "Needs confirming") | Linear views, Shopify saved views, HubSpot | Pipeline already has "My leads" and can be generalised |

Cleaning-specific tools (ZenMaid, Launch27, BookingKoala) compete mainly on booking forms, automation and reporting, not on admin-shell design. Fresh Nest's sections already cover their feature lists. The gap is presentation and wayfinding, not missing features.

---

## 4. Recommendations

Ranked by value to Lauren and Ryan relative to effort.

### R0. Fix the counters now (S, bug)
Get Total, Pending and Confirmed from a Firestore `count()` aggregate query, or from the existing analytics callable, instead of `bookings.length`. This fixes F12 and is independent of any redesign.

### R1. Give the admin its own app shell (M)
- Move `/admin` out of the public `Layout` into an `AdminLayout` route with nested child routes:
  - `/admin` (Home);
  - `/admin/pipeline`, `/admin/pipeline/:leadId`;
  - `/admin/bookings/:bookingId`, and so on.
- Lazy-load each section (fixes F13). Only the Home queries run on first load (fixes F14).
- Drop the public Navbar, Footer, cookie banner and install prompt on all screen sizes. Keep the EN/FR toggle inside the admin top bar.
- Keep `?tab=` URLs working as redirects so existing bookmarks still open.

### R2. A grouped sidebar with work badges (M)
Suggested grouping, using shorter task-named labels (EN shown, FR keys added alongside):

| Group | Items | Badge |
|---|---|---|
| — | **Home** | — |
| Sales | Leads (Pipeline) · Agreements | new / overdue leads · awaiting signature |
| Work | Bookings · Dispatch | pending · unassigned today |
| Team | Staff · Pay rates · Checklists | onboarding / probation due |
| Website | Reviews · Gallery | awaiting approval |
| Insights | Reports (Analytics, Marketing / Operations) | — |
| Admin | Settings · Team & roles (Owner only) · Audit log | — |
| — | **Operations Hub ↗** (payroll, invoicing, live board) | — |

- **Desktop:** a fixed sidebar of about 240px.
- **Tablet:** the sidebar collapses to icons.
- **Phone:** a bottom bar with Home · Leads · Bookings · Dispatch · More, all at least 48px.
- The top bar holds a compact page title, search (R4), the language toggle and an account menu (avatar → name, email, Sign out). This replaces the large header (F8).

### R3. A real Home screen (M) — the "main page"
Replace the bookings-table landing with a "Today" screen made of:
1. **Needs attention:** a to-do list with counts. Each row opens the filtered list. It covers:
   - new leads not yet contacted and overdue leads (SLA is already computed in the Pipeline);
   - bookings awaiting confirmation;
   - jobs today or tomorrow with no cleaner;
   - agreements sent but not signed;
   - reviews awaiting approval;
   - staff with onboarding items, probation check-ins or earnings-cap alerts (P12 goals).
2. **My leads** for the signed-in person (P16 acceptance criterion: "his leads at a glance").
3. **Today's jobs:** a compact timeline from Dispatch data, with assigned cleaner and status.
4. **This month:** 3–4 accurate KPI tiles (bookings, quote conversion, revenue), linked to Reports.
5. **Quick actions:** New booking · New lead · New agreement · Register staff.

All of these figures come from data and hooks that already exist (`usePipeline`, `useBookings`, `useOperationsDashboard`, review and agreement queries). No new Firestore fields should be needed. Data_Steward confirms this in Phase A.

### R4. Command palette and global search (S–M)
Ctrl/⌘-K, plus a search box in the top bar, to:
- jump to any section;
- run the quick actions;
- find a client, booking, lead or staff member by name, phone or address.

Start with navigation and actions only. Record search may need a server-side search callable, which should be scoped in Phase A.

### R5. Visual refresh at "app density" (S–M, can be done alongside R1–R3)
- Keep the brand tokens and fonts. Set a smaller type scale for data screens, for example a `text-2xl` page title, with `font-display` used only for headings.
- Use white surface cards on `warm-white`, compact tables with a sticky header, and a consistent page header pattern (title · description · primary action on the right).
- Replace the per-tab exit/entrance animation with no transition, or a ≤150ms fade. Respect `prefers-reduced-motion`.
- Status chips with consistent colours across Bookings, Pipeline and Agreements.
- Keep Margaret's rules: 48px targets and 16px body text. Density comes from spacing, not smaller controls.

### R6. Agree the shared office navigation with the Ops Hub (S, planning)
Use the same group names and order in both apps now, so the Phase 3 merge (ADR-022) is a move rather than a redesign. The Ops Hub link in the sidebar should say what it is for.

### Libraries to consider (each needs an ADR under the stack rule)
- **`cmdk`:** an unstyled command-palette component that works with Tailwind v3.
- **Radix UI primitives** (Dialog, DropdownMenu, Tooltip, Tabs): accessible behaviour, styled with existing tokens. Note that current **shadcn/ui** targets Tailwind v4 by default. Any shadcn components would need the v3-compatible variant, and must never bring `@theme` or `@import "tailwindcss"` into `apps/customer`.
- **TanStack Table:** headless sorting, column visibility and density for the larger tables. It fits the existing TanStack Query setup.
- **Icons:** `lucide-react` (tree-shaken), for the sidebar and the icon-first approach that also serves P10 elsewhere.

None of these is required. R1–R3 can be built with what is already in the stack.

---

## 5. Suggested phasing

| Phase | Contents | Size |
|---|---|---|
| 0 | R0 counter fix; R1's lazy loading of sections and analytics `enabled` flag | S |
| 1 | R1 app shell + R2 sidebar, top bar and phone bottom bar; route-per-section with `?tab=` redirects | M |
| 2 | R3 Home "Today" screen + nav badges | M |
| 3 | R4 command palette (navigation + actions), then record search | S–M |
| 4 | R5 visual refresh across section headers and tables; R6 alignment with Ops Hub | M |

### Persona tests to write into the epic (Rule 2)
- **P12 Lauren, desktop:** from `/admin`, without opening any other screen, she can say how many leads are overdue, how many bookings await confirmation and how many of today's jobs have no cleaner. She can then confirm a pending booking in ≤ 3 clicks.
- **P12 Lauren, 390px phone:** she can reach any section in ≤ 2 taps. There is no horizontal page scroll at 360px and every control is at least 48px.
- **P16 Ryan:** the link in his assignment alert opens the assigned lead directly. "My leads" on Home shows only his leads, with new and overdue marked. Team & roles appears neither in his navigation nor in the command palette.
- **EN/FR:** every new label, badge and palette command appears in French when FR is selected.
- **Accuracy:** with 120 bookings in the emulator, the Total and Pending counts match the database.

---

## Sources
- Jobber Help: [Home in the Jobber app](https://help.getjobber.com/en/articles/home-in-the-jobber-app/), [What is the dashboard?](https://help.getjobber.com/es/articles/dashboard/), [Product updates](https://productupdates.getjobber.com/page/5)
- Navigation and command palette patterns: [SaaS navigation UX patterns](https://www.saasui.design/blog/saas-navigation-ux-patterns), [The rise of CMD+K](https://www.saasframe.io/blog/the-rise-of-cmd-k-why-every-saas-needs-a-search-modal-in-2026), [Admin dashboard design (2026)](https://adminlte.io/blog/admin-dashboard-design/)
- Cleaning software landscape: [G2 — BookingKoala vs ZenMaid](https://www.g2.com/compare/bookingkoala-vs-zenmaid-software), [G2 — Launch27 vs ZenMaid](https://www.g2.com/compare/launch27-vs-zenmaid-software)
- Most pattern sources are vendor or agency blogs. They were used for common conventions, not for metrics.
