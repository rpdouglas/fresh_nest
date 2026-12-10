# ADR-025 — Internal VitePress Documentation Site at `ops.freshnestco.ca/docs/` (Resolves D9)

**Date:** 2026-12-10
**Status:** Accepted (2026-12-10)
**Epic:** [P3-E24](../projects/P3-E24.md)
**Supersedes:** Open Decision `D9` in [ACTIVE_CYCLE.md](../ACTIVE_CYCLE.md)

---

## Context

Fresh Nest Co.'s operational user guides (`user-guide/admin-guide.md` at >43 KB and `user-guide/staff-guide.md`) currently exist only as flat Markdown files in GitHub. Office users (**P12** Lauren, **P16** Ryan) and staff/contractors (**P7–P15**, including French-primary **P11** Brenda and **P14** Sylvie) cannot browse or search documentation from `ops.freshnestco.ca` on their phones or desktops without opening GitHub.

Open Decision `D9` in `ACTIVE_CYCLE.md` required an ADR before implementing `P3-E24` (VitePress Documentation Site) to settle scope, access model, hosting, bilingual strategy, and monorepo isolation.

## Decision

1. **Scope (`D9` — Internal Team First):**
   - Launch with **Admin/Ops** guides (`P12`, `P16`) and **Staff Workspace** guides (`P7–P15`).
   - Defer a public customer help centre (`P1–P6`) to a later phase (`user-guide/booking-guide.md` stays in `user-guide/` until then).
2. **Hosting & URL (`ops.freshnestco.ca/docs/`):**
   - Host the compiled VitePress site at the subpath **`https://ops.freshnestco.ca/docs/`** by copying its static build output into `apps/ops/dist/docs/` during the Ops build/deploy pipeline (`deploy-ops.yml` and `firebase-preview.yml`).
   - Avoid provisioning a new Firebase Hosting target or DNS subdomain (`docs.freshnestco.ca`) in Phase 1; this automatically inherits `freshnest-ops`'s `X-Robots-Tag: noindex` and security headers.
   - Update `apps/ops/src/lib/serviceWorker.ts` to bypass `/docs` and `/docs/` so the shell-only PWA service worker never intercepts documentation navigations.
3. **Access Control & Security Boundary:**
   - Serve `/docs/` as an **unlisted static site (`X-Robots-Tag: noindex`)** with zero login friction on mobile.
   - **Hard content boundary:** Only end-user operational guides may be published to `apps/docs/`. **Never** publish PII, secrets, private client rates, or technical/infrastructure runbooks (`docs/runbooks/*`, Firestore database IDs, GCS bucket names, CLI deploy commands) to `apps/docs/` — those remain exclusively in GitHub `docs/`.
4. **Bilingual Strategy (EN/FR Only):**
   - Use VitePress native `locales` (`root` = EN, `fr` = FR; strictly EN/FR only, no Arabic per permanent release decision).
   - Ship **EN + FR** for the Staff Guide (`P11` Brenda, `P14` Sylvie) at launch; keep the Admin/Ops Guide **EN-only** at launch (consistent with the ADR-024 Phase 1 exception), with FR Admin pages able to drop in later without re-architecting.
5. **Single Source of Truth & Monorepo Isolation:**
   - `apps/docs/` becomes the single source of truth for Admin/Ops and Staff guides (replacing `user-guide/admin-guide.md` and `user-guide/staff-guide.md` with a pointer `user-guide/README.md`).
   - Keep `apps/docs/` **isolated outside root npm workspaces** with its own `package-lock.json` (matching `functions/`, `functions-ops/`, and `apps/ops/e2e/` per ADR-022) so VitePress's Vite/Vue dependency tree cannot collide with root Vite 8, React 19, or `apps/customer` Tailwind v3 / `apps/ops` Tailwind v4 hoisting.
6. **Design System Compliance:**
   - Light-only theme (`appearance: false`) mapped to `docs/design-system.md` tokens (`slate-brand`, `cream`, `warm-white`, `sand`, `charcoal`), `16px` body text floor, and `48px` mobile touch targets.

## Consequences

- **Positive:** Zero DNS or Firebase Console setup; automatic PR preview & production deployment alongside `apps/ops`; mobile-friendly navigation & offline-capable local search; French staff documentation live before Wave B cleaner onboarding; zero dependency risk to `apps/customer` or `apps/ops`.
- **Negative / Trade-offs:** Anyone who discovers an exact `ops.freshnestco.ca/docs/...` URL can read the static guide without signing in (mitigated by `noindex` + strict zero-PII/zero-infra-details content policy). Adding a public customer help centre later may warrant moving to `docs.freshnestco.ca` or splitting public vs internal builds.
- **Reversibility:** High — `apps/docs/` is self-contained and can be pointed at a standalone Firebase Hosting target (`freshnest-docs` / `docs.freshnestco.ca`) later by changing `base` from `'/docs/'` to `'/'` and adding a hosting target in `firebase.json`.
