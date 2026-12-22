# ScanSafe Guardian AI 2.2 — Changelog

## 2.2.0 (Dubai Championship Edition — 2026-12-22)

### Fixed (P0 Critical)
- **Budget, Price & Currency Regression (`engine.ts`, `verifier.ts`, `lib/guardian.ts`):**
  - Replaced `engine.ts` status overwrite logic with canonical `combineSafetyAndGoalStatus(...)` so verifier rejections (`OVER_BUDGET`, `PRICE_INVALID`, `CONTAINS`, specific `MAY_CONTAIN`) and unresolved states (`PRICE_MISSING`, `CURRENCY_MISMATCH`, `CURRENCY_UNVERIFIED`) can never be overwritten as `candidate`.
  - Added integer minor-unit comparisons (`toMinorCurrencyUnits`) so exact budget equality passes cleanly with zero floating-point drift.
  - Preserved actual stored `currency` in `searchInternalReviewedCatalog` so mismatches explicitly trigger `CURRENCY_MISMATCH` (`NEEDS_REVIEW`) instead of masking prices.
  - Separated **specific restricted cross-contact** (`excluded`) from **unspecified shared-equipment warnings** (`needs_review`).
- **Staleness Guard (`tools.ts`):** Preserved real `updated_at` / `last_modified_t` timestamps instead of stamping `new Date().toISOString()` on every fetch.
- **Indian / GCC Ambiguous Disclosures (`verifier.ts`):** Added `INS/E 631, 627, 635`, `Spices & Condiments`, `Natural Flavours`, and `INS/E 471` ambiguity checks (`needs_review`).
- **Goal Category Decomposition (`goal-verifier.ts`):** Added explicit `chocolate` and `snack` categories (including `rice cake` / `makhana` / `khakhra` / `wafers`).
- **Silent Demo Substitution Removed (`app/guardian/agent/page.tsx`):** Failed live lookups now report `NO_EVIDENCE_AVAILABLE` instead of silently substituting `SAMPLE_EVIDENCE_PACK`.
- **Rate Limiting (`app/api/guardian/conversations/route.ts`, `app/api/guardian/public-search/route.ts`):** Reduced static security audit warnings from 7 → 5 (0 Critical).

### Added
- **Smart Basket Optimizer (`lib/guardian-agent/basket-optimizer.ts`):** Constrained household optimization honoring mandatory family restrictions, integer minor-unit budgets, category variety, low-sugar ranking, and custom exclusions (`No Palm Oil`).
- **Fixed Global Regional Pricing (`lib/plans.ts`):** Exact `FIXED_REGIONAL_PRICES` table across `USD`, `AED`, `INR`, and `GBP` for all 9 subscriptions and 4 lifetime scan packs (zero approximate FX drift).
- **Championship Demo Route (`/championship`):** Interactive live Scenarios A (Dubai Chocolate Challenge), B (Family Smart Basket AED), and C (Missing Evidence Recovery) with native **English / Arabic RTL** toggle.
- **Localized Retailer Links:** Region-aware links (`AED` → Noon UAE, Carrefour UAE, Amazon.ae, Talabat; `GBP` → Tesco, Sainsbury’s, Amazon.co.uk; `USD` → Amazon.com, Whole Foods, Target; `INR` → Blinkit, Zepto, BigBasket, Amazon.in).
- **Dubai v2.2 Automated Test Suite (`scripts/test-dubai-v22-championship.ts`):** 213 new assertions (468+ combined Guardian assertions; 700+ total passing checks).
- **Championship Documentation:** `docs/CHAMPIONSHIP_GUIDE.md`, `docs/DEMO_SCRIPT.md`, `docs/PITCH_SCRIPT.md`, `docs/TEST_REPORT_V22.md`, `docs/KNOWN_LIMITATIONS.md`.
