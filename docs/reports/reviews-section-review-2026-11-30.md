# Customer Reviews Section & Review Sourcing — Review — 2026-11-30

**Scope:** the hidden reviews feature in `apps/customer` (home section, `/reviews`, `/leave-review`, trust bar rating, rating JSON-LD), the post-job review email in `functions/`, the `reviews` rules/indexes, and options for bringing in Google and other third-party reviews.
**Branch reviewed:** `main` @ `bb54c00`.
**Mode:** read-only. No code, rules, schema, ADRs or secrets were changed.
**Personas served:** P1 Diane and P5 Sophie (French reviews, trust), P3 Margaret (accessible display), P2 Travis (social proof before a quote request).

---

## 1. Summary

**Do not flip `SHOW_REVIEWS` to `true` in its current state.** The section shows invented testimonials and rating claims, and the leave-review flow cannot work for a signed-out client under the current rules. The post-job review email is already being sent, so clients are probably landing on an error page today. Most of the building blocks (moderation tab, schema, email, bilingual strings) exist, and real Google reviews are within reach.

---

## 2. What exists today

`SHOW_REVIEWS = false` (`apps/customer/src/lib/config.ts:23`) hides:

- the home `Reviews` section (`components/home/Reviews.tsx`)
- the `/reviews` route (redirects to `/` while off) — `pages/ReviewsPage.tsx`
- the footer `/reviews` link
- the trust bar "4.9 / 5 Google Rating" item
- the `aggregateRating` / `review` JSON-LD in `lib/utils/seo.ts`

`/leave-review` is **not** behind the flag.

**Flow as designed (P2-E2):** a job's status changes to `completed` → `onJobStatusCompleted` sets `reviewRequestScheduledFor` (+24h) → the hourly `onReviewEmailScheduler` emails `/leave-review?jobId=…` in the client's language → the client submits a rating and comment (saved as `approved: false`) → 4–5★ reviewers get a prompt to paste the review on Google → the office approves or rejects it in `ReviewsModerationTab` → approved reviews show on `/reviews`.

---

## 3. Findings

### Must fix before turning the section on

| # | Finding | Where |
|---|---|---|
| 1 | **Invented testimonials.** Five made-up reviews ("Linda M.", "Dean G.", "Marie-Claire B.", "Émilie T.", "James A.") feed the home section, `/reviews` (dated June 2025) and the JSON-LD. Publishing them would be misleading advertising under Canada's Competition Act. "Worth every cent" also brushes against the P3-E29 no-pricing rule. | `lib/data/reviewsData.ts` |
| 2 | **Rating claims that contradict each other and aren't backed by real data:** "5.0 · Based on 80+ reviews" (`reviews.*`), "4.9 / 5 Google Rating" (`trustBar.rating`), and JSON-LD `ratingValue: 4.9` with `reviewCount: 5` and `publisher: Google`. | `en.json` / `fr.json`, `seo.ts:19-35, 77-86` |
| 3 | **The leave-review page fails for every client.** A signed-out client can't read `jobs` (`firestore.rules:240`: only the assigned cleaner or the office) or `bookings` (`:158`), and can't update `jobs.reviewSubmitted`. The page always shows "job not found". **This email is already being sent:** `onReviewEmailScheduler` is exported in `functions/src/index.ts:47` and runs after every completed job. | `LeaveReviewPage.tsx`, `firestore.ts:505-571` |
| 4 | **The database lookups have no index.** `approved == true` + `orderBy(createdAt)` and `approved == false, rejected == false` + `orderBy(createdAt)` both need composite indexes, and `firestore.indexes.json` has none for `reviews`. In production, `/reviews` would spin forever (`onSnapshot` has no error callback, so `loading` never clears) and the admin pending queue would stay empty. | `firestore.ts:522-547` |
| 5 | **Review gating.** Only 4–5★ reviewers are sent to Google. Google's policy forbids asking only happy customers for reviews, and the Business Profile can be penalized for it. Every reviewer should see the Google link. | `LeaveReviewPage.tsx:135` |
| 6 | **The Google link is a placeholder.** `GOOGLE_BUSINESS_PROFILE_URL = 'https://g.page/r/freshnest-review/review'` isn't a real link. The real one comes from the Business Profile's "Ask for reviews" button. | `config.ts:8` |

### Should fix

| # | Finding | Where |
|---|---|---|
| 7 | **Anyone can submit a review.** The `create` rule checks the fields but not that `jobId` is a real completed job without a review, so pending reviews can be spammed. Better: a callable function with a signed, single-use token, the same pattern as the private agreement links in ADR-021. | `firestore.rules:202-208` |
| 8 | **The email link goes to the old address.** It falls back to `https://lilypad-freshnest.web.app` instead of the canonical `https://www.freshnestco.ca`. | `functions/src/scheduled/reviews.ts:62` |
| 9 | **The home section and `/reviews` disagree.** Home shows only the placeholder reviews and puts the visitor's language first. `/reviews` mixes in approved reviews and drops every review that doesn't match the exact `i18n.language` value (an `en-CA` value would show nothing). | `Reviews.tsx`, `ReviewsPage.tsx:36` |
| 10 | **Text isn't translated.** Location labels ("Cornwall, ON", "Snye, QC"…) and the `'Client'` fallback name are written in the component in English, and the address-to-location logic is duplicated. | `LeaveReviewPage.tsx:100-118, 270-276` |
| 11 | **Off-brand colours.** `amber-500`, `slate-100`, `slate-200`, `slate-300`, `red-*` and `green-*` aren't design-system tokens, and the home stars use `sand-dark` while the page stars use `amber-500`. | `ReviewsPage.tsx`, `LeaveReviewPage.tsx` |
| 12 | **Accessibility (P3 Margaret).** Reviewer name, location and date use `text-sm` (14px), below the 16px minimum. The star SVGs on `/reviews` aren't `aria-hidden`, and the wrapper has `aria-label` without `role="img"`. | `ReviewsPage.tsx`, `Reviews.tsx` |

### Search markup

Since 2019, Google doesn't show review stars in search results for `LocalBusiness`/`Organization` reviews that a business publishes about itself. Its guidelines also forbid marking up reviews copied from other sites (for example, Google reviews). The rating markup adds risk without a payoff. **Recommendation:** remove `aggregateRating` and `review` from the JSON-LD permanently, not just while the flag is off.

---

## 4. Ways to bring in Google and other reviews

| Option | What you get | Trade-offs |
|---|---|---|
| **A. Google Business Profile API** *(recommended)* | Every review on your own profile (rating, text, date, reviewer name), with pagination, plus the ability to reply | You have to apply to Google for API access (days to weeks) and sign in as the profile owner. A scheduled function in `functions/` would copy reviews into Firestore, and the office picks which to show. Business-owner terms allow storing your own reviews. |
| **B. Google Places API (Place Details)** | Up to 5 "most relevant" reviews, plus the overall rating and count | Quick to set up, but you can't pick which reviews show. Google's terms largely forbid storing anything except the place ID, so content has to be fetched live with Google attribution. Each request is billed (check current SKU pricing). |
| **C. Third-party widget** (Elfsight, Trustindex, EmbedSocial) | Easiest, combines several sources | Adds outside JavaScript and cookies (privacy review under `COMPLIANCE.md`), French support varies, costs a monthly fee, and doesn't match the brand. |
| **D. Manual entry** | The office enters selected reviews with the reviewer's consent and a link back to the original | No API work, but it doesn't stay up to date on its own. A good stopgap while access for A is pending. |

**Other sources**

- **HomeStars** — the main Canadian home-services review site. No public API, but it offers badges and widgets. Worth having a profile.
- **Facebook** page recommendations — available through the Graph API with a page access token.
- **Yelp** — the API returns only 3 short excerpts and Yelp has little local presence. Not worth it.

---

## 5. Recommended path

1. **Now:** fix or pause the review-request email so clients stop landing on the broken page (finding 3), and replace the placeholder Google link (finding 6).
2. **Before launch:** delete `STATIC_REVIEWS` and the hard-coded rating strings. Show the **real** Google rating and count (from A or B) with a link to the Google profile, and show only real reviews: approved first-party reviews plus synced Google reviews.
3. **Rebuild the leave-review flow** around a server callable with a signed token. Show the Google link to every reviewer. Add the missing indexes and error handling.
4. **Clean up:** combine the home section and `/reviews` into one data path, fix the language filter, move location labels into i18n, and fix the brand and accessibility issues (findings 9–12).
5. **Remove** the review JSON-LD.

**Needs human sign-off**

- Adding a `source` field (`'site' | 'google' | …`), an external review ID and a link to the original to the `reviews` collection is a schema change (`docs/firestore-schema.md` §2).
- Any `firestore.rules` change. Moving access onto a server function avoids most of it.

**Next step:** if approved, run this as an epic through Phase A with a three-strategy plan in `docs/plans/`.
