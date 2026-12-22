# ScanSafe Guardian AI 2.2.1 — Changelog

## 2.2.1 (Championship Release Candidate — 2026-12-22)

### Fixed (P0)
- **Hardcoded Mobile Currency (`mobile-app/src/lib/api.ts`, `mobile-app/src/screens/GuardianScreen.tsx`):**
  - Removed hardcoded `currency: 'INR'` in `runGuardianQuery`; now parses `AED`, `USD`, `GBP`, `INR`, Arabic-Indic digits (`٠-٩`), and symbols (`د.إ`, `₹`, `$`, `£`, `dirhams`, `pounds`, `dollars`) and passes explicit `currency` into `/api/guardian/agent`.
- **Authenticated Manual Product Currency (`lib/guardian-agent/orchestrator/types.ts`, `app/guardian/agent/page.tsx`):**
  - Removed silent `.default('INR')` from `ProductEvidenceSchema.currency` so omitted currencies stay `undefined` and trigger `CURRENCY_UNVERIFIED` (`needs_review`).
  - Added an explicit per-product Currency selector (`AED | USD | GBP | INR | Unspecified`) to manual evidence items, initialized from the shopping currency without overwriting existing items.
  - Added explicit `currency: 'INR'` on `SAMPLE_EVIDENCE_PACK`.
- **Approval Snapshot Invalidation (`lib/guardian-agent/approval.ts`, `app/championship/page.tsx`):**
  - Bound approvals to immutable snapshots covering user identity, run ID, product IDs, restrictions, budget, currency, and shortlist.
  - Changing budget (e.g., `AED 50 → AED 19`), currency, or restrictions immediately invalidates previous approval; empty shortlists cannot be approved.
- **Post-Verification Autonomous Replanning (`lib/guardian-agent/orchestrator/engine.ts`):**
  - Replanning now evaluates **actual verified eligible candidate count** (`status === 'candidate'`), NOT raw gathered record count — so if 10 items are fetched and 9 fail verification, Guardian replans to the next permitted tool.
- **Global Fixed Checkout Pricing (`lib/plans.ts`, `app/api/checkout/route.ts`, `app/pricing/page.tsx`, `app/mvp/page.tsx`):**
  - Added `resolveCanonicalPackPrice(pack, currencyCode)` returning exact `FIXED_REGIONAL_PRICES` minor units for `USD`, `AED`, `INR`, and `GBP`.
- **Metadata & Blocked Script Cleanup (`app/layout.tsx`):**
  - Added `metadataBase: new URL("https://scansafe.co.in")`, canonical URL, Open Graph metadata, and removed the CSP-blocked external `translate.google.com/translate_a/element.js` script.

### Added
- **Shared Money & Currency Module (`packages/shared/money/currency.ts`):** Platform-independent parsing, Arabic-Indic digit normalization, `lt` vs `lte` operator handling, `per_item` vs `total_basket` scoping, and integer minor-unit comparison.
- **Championship Scenario D (`/championship`):** Interactive post-verification autonomous replanning showcase (`Pass 1 → shortfall detected → Pass 2 → verified candidates`).
- **Release Candidate Test Suite (`scripts/test-v221-release-candidate.ts`):** `119/119` assertions covering currency parsing, manual currency integrity, approval invalidation, orchestrator verified-count replanning, all 52 fixed SKUs, and seeded property-based tests.
- **Accurate Terminology & Mobile Header Fix:** Replaced `"Avoid halal"` with `"Requires halal verification"` and fixed sticky mobile header wrapping on `390px` viewports.
- **Version Bump (`2.2.1`):** Updated `package.json`, `mobile-app/package.json`, `mobile-app/app.json`, `lib/guardian.ts`, and `packages/shared/contracts/version.ts`.
