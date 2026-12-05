# Ops Hub Launch & Migration Runbook (`P3-E41` / `ADR-022`)

**Status:** ✅ **Phase 1 Complete (2026-12-05)** — `https://ops.freshnestco.ca` is live with unified Fresh Nest auth and live Camelo data; `lilypad-strategy-design`'s `scheduleApi` is deleted and `fnc-reports.web.app` Hosting is disabled (`HTTP/2 404`); `deploy-ops.yml` is transitioned to path-filtered auto-deploy on `main`. See [`../reports/P3-E41-close-2026-12-05.md`](../reports/P3-E41-close-2026-12-05.md). Only 1-click GitHub archival of `rpdouglas/blurb` and future cleaner pilot (§6) remain.
**Scope:** Launch FNC Landing (`rpdouglas/blurb`, `lilypad-strategy-design`, `fnc-reports.web.app`) inside `rpdouglas/fresh_nest` (`freshnest-aa51e`, `ops.freshnestco.ca`) as the single operational hub.
**Strategy:** Strategy 2 — lift & shift + unified Fresh Nest office auth (`owner`/`manager` via Firebase Auth + live `admins/{email}` check); Camelo & payroll/invoicing logic untouched.
**Launch Plan Update (2026-12-03):** `fnc-reports.web.app` is **not used in production today** — the team is starting live operational use directly on `ops.freshnestco.ca`. As a result, the Switch Friday read-only freeze, 2-week parallel run against `fnc-reports.web.app`, and 8-week service-worker redirect stub are **not needed**. Launch is office-only first (`SCHEDULE_STAFF=off`), copies only worthwhile seed/config collections, verifies 1 recent pay period against Camelo / QuickBooks, and then immediately retires `fnc-reports.web.app` and archives `rpdouglas/blurb`. (Accepted [ADR-022](../decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) remains untouched as historical record.)
**Snapshot SHA:** `f185bc49cd553392c0ed780078b5c11d6fb51d72` (`rpdouglas/blurb` `live` tag synced 2026-11-30; initial import `f881f49a5f6e41617054e48502b94f4d56c9afda`). Before deploying, check if any newer commits landed on `blurb`'s `live` tag (per FNC [decision 0048](../decisions/fnc/0048-keep-developing-here-until-fresh-nest-is-ready.md)); do one final sync if so, then freeze/archive `blurb` and do all future ops work inside `fresh_nest`.

> [!IMPORTANT]
> Agent sessions have no production credentials (`docs/HANDOFF.md`). Every command below touching `freshnest-aa51e` or `lilypad-strategy-design` is executed by a human operator with authenticated `gcloud` / `firebase` CLI access.

---

## 0. Final `rpdouglas/blurb` Sync (if needed)

Before launching `ops.freshnestco.ca`:
1. Check whether `rpdouglas/blurb`'s `live` tag has moved past `f185bc49cd553392c0ed780078b5c11d6fb51d72`.
2. If newer commits landed on `live`, run one final snapshot sync into `apps/ops`, `functions-ops`, and `apps/ops/e2e` and merge to `main`.
3. From that point on, treat `rpdouglas/fresh_nest` as the single source of truth for ops code.

---

## 1. One-Time Console & IAM Setup (`freshnest-aa51e`)

### 1.1 Hosting site & custom domain
1. In Firebase Console (`freshnest-aa51e`) → **Hosting** → **Add another site**: create site ID **`freshnest-ops`**.
2. Once created, set GitHub repository variable **`OPS_HOSTING_READY=true`** (*Settings → Secrets and variables → Actions → Variables*) so PR previews in `firebase-preview.yml` deploy to `freshnest-ops`.
3. Add custom domain **`ops.freshnestco.ca`** to site `freshnest-ops` and add the DNS records at Canspace.
4. In Firebase Console (`freshnest-aa51e`) → **Authentication → Settings → Authorized domains**: add **`ops.freshnestco.ca`** (Google Sign-In provider is already enabled for the admin portal).

### 1.2 Office access (Strategy 2)
1. Confirm Lauren (`freshnestcompany2023@gmail.com`) is listed as **Owner** in Admin → Team & Roles.
2. Grant Ryan (**Manager**) in Admin → Team & Roles so he can sign in to `ops.freshnestco.ca` on day one.
3. Tidy any legacy UID-keyed entry in `admins/` via Team & Roles (`docs/HANDOFF.md` §1).

### 1.3 Secret Manager (`freshnest-aa51e`)
Set the two secrets required by `functions-ops` (`SCHEDULE_EDITORS` is retired):

```bash
# Powers both functions-ops (Ops Hub) and functions/ (P3-E42 Won Lead -> Camelo bridge).
firebase functions:secrets:set CAMELO_TOKEN --project freshnest-aa51e

# Launch office-only first ("off"); cleaners stay in Camelo until pilot.
# Later, set to a comma-separated list of 1–2 pilot cleaner emails, then "*" when ready.
firebase functions:secrets:set SCHEDULE_STAFF --project freshnest-aa51e
```

### 1.4 Private visit-photo GCS bucket + 1-year lifecycle rule
Create the empty bucket now so it is ready when cleaner photo pilot begins (no old test photos need to be copied from `lilypad-strategy-design`):

```bash
gcloud storage buckets create gs://freshnest-aa51e-schedule-photos \
  --project=freshnest-aa51e \
  --location=us-central1 \
  --uniform-bucket-level-access \
  --public-access-prevention

cat <<'EOF' > /tmp/ops-photo-lifecycle.json
{"rule":[{"action":{"type":"Delete"},"condition":{"age":365}}]}
EOF

gcloud storage buckets update gs://freshnest-aa51e-schedule-photos \
  --lifecycle-file=/tmp/ops-photo-lifecycle.json
rm -f /tmp/ops-photo-lifecycle.json
```

### 1.5 Firestore TTL policies (3 collection groups)
Enable automatic deletion on `expireAt` in `freshnest-aa51e` `(default)`:

```bash
gcloud firestore fields ttls update expireAt \
  --collection-group=scheduleChangeLog --enable-ttl --project=freshnest-aa51e
gcloud firestore fields ttls update expireAt \
  --collection-group=scheduleVisitPhotos --enable-ttl --project=freshnest-aa51e
gcloud firestore fields ttls update expireAt \
  --collection-group=scheduleCleanerTokens --enable-ttl --project=freshnest-aa51e
```

---

## 2. Seed / Config Data Copy (Selective — Skip Test Data)

Authenticate Application Default Credentials with read access to `lilypad-strategy-design` and write access to `freshnest-aa51e`:

```bash
gcloud auth application-default login
npm --prefix functions-ops ci

# 1. Inspect counts across all 11 collections first (reads only — writes nothing)
node scripts/ops-migration/copy-schedule-collections.cjs --dry-run

# 2. Copy only worthwhile config/seed collections into freshnest-dev (dry-run check), then prod (default)
# Add scheduleSoloOk to --collections if any solo-ok client flags were configured during testing.
# Skip test logs, test invoices, test photos, feedback, and cleaner tokens.
node scripts/ops-migration/copy-schedule-collections.cjs --apply \
  --target-db=freshnest-dev \
  --collections=scheduleClientRates,scheduleSettings,schedulePlaces

node scripts/ops-migration/copy-schedule-collections.cjs --apply \
  --target-db='(default)' \
  --collections=scheduleClientRates,scheduleSettings,schedulePlaces
```

Confirm every copied collection reports `OK` (exit code `0`).

---

## 3. Manual Initial Production Deploy & Security Matrix

1. In GitHub → **Actions → Deploy Ops (Manual — Phase 1)** → **Run workflow**:
   - `target`: **`both`**
   - `health_url`: **`https://ops.freshnestco.ca/api/health`** (or `https://freshnest-ops.web.app/api/health` if DNS isn't cut over yet)
2. The workflow automatically verifies `/api/health` returns `200`, `"ok":true`, and the exact deployed commit SHA.
3. Verify the live **401 / 403 matrix**:
   - Unauthenticated `POST https://ops.freshnestco.ca/api/shifts` → **`401`**
   - Non-office account (`customer` / `staff` / `supervisor`) → **`403`**
   - Lauren (`owner`) & Ryan (`manager`) → **`200`** on every hub (`Home`, `Schedule`, `Hours & pay`, `Billing`, `Clients`).

---

## 4. Go-Live Spot-Check (Lauren & Ryan)

Because `fnc-reports.web.app` has no live production traffic, there is no parallel run between sites. Instead:

1. Lauren (`owner`) and Ryan (`manager`) sign in to `https://ops.freshnestco.ca` and confirm every hub loads live Camelo data cleanly.
2. Spot-check copied client rates in **Clients** (`scheduleClientRates`) and settings (`scheduleSettings`) to confirm they look right.
3. Lauren spot-checks **1 recent pay period** on `ops.freshnestco.ca` (**Hours & pay** and **Billing**) directly against **Camelo / QuickBooks** figures.
4. Once Lauren confirms the figures match, Phase 1 (`P3-E41`) go-live gate is **passed** — write the close report (`docs/reports/P3-E41-close-YYYY-MM-DD.md`).

*(Note: `scripts/ops-migration/compare-pay-period.cjs` remains available in the repo if you ever want an automated CSV/JSON diff between two exported periods.)*

---

## 5. Immediate Retirement of `fnc-reports.web.app` & `rpdouglas/blurb` (Executed 2026-12-05)

1. ✅ **Deleted `blurb`'s backend in `lilypad-strategy-design`:** `firebase functions:delete scheduleApi --region us-central1 --project lilypad-strategy-design` succeeded (`2026-12-05`).
2. ✅ **Disabled the `fnc-reports` Hosting site** in `lilypad-strategy-design`: `firebase hosting:disable --site fnc-reports --project lilypad-strategy-design` succeeded; verified `https://fnc-reports.web.app/` returns `HTTP/2 404`.
3. ⬜ **Archive `rpdouglas/blurb`** on GitHub as read-only history (1-click in GitHub Console: `https://github.com/rpdouglas/blurb/settings` → **Danger Zone** → **Archive this repository**).
4. ✅ **Enabled path-filtered auto-deploy on merge to `main`** in `.github/workflows/deploy-ops.yml` for `apps/ops` and `functions-ops` (retaining manual `workflow_dispatch` and the post-deploy `/api/health` SHA smoke check).

---

## 6. Post-Launch Cleaner Rollout (When Ready)

Once the office is comfortable running weekly schedule, payroll, and billing on `ops.freshnestco.ca`:

1. **Pilot (1–2 cleaners):** Update `SCHEDULE_STAFF` in `freshnest-aa51e` Secret Manager to a comma-separated list of pilot cleaner emails (matching their active Camelo emails), then redeploy `functions:ops` so the secret picks up.
2. Verify a pilot cleaner signs in at `https://ops.freshnestco.ca` with their 6-digit Camelo code, clocks in with a door photo, adds a before/after photo, and the office sees the photos.
3. **Full cleaner rollout (or wait for Phase 2 `apps/fsm`):** Set `SCHEDULE_STAFF="*"` when ready to open *My week* to all active Camelo cleaners.
