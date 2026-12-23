# 07 — Budget-Aware Guardian Rescue Validation (`2.3.3`)

- Canonical 8-bucket classifier `classifyCanonicalEligibility()` exported from `app/api/guardian/public-search/route.ts`:
  `ELIGIBLE`, `NEEDS_PRICE`, `NEEDS_LABEL_VERIFICATION`, `CURRENCY_MISMATCH`, `OVER_BUDGET`, `ALLERGEN_CONFLICT`, `UNAVAILABLE`, `INSUFFICIENT_EVIDENCE`.
- Pass 1 is enriched with **Open Prices** (deduped cache, cap increased to `15` barcodes) **before** evaluating Rescue.
- Rescue triggers automatically whenever `fullyEligibleCount < targetCount` (including price-only, foreign-currency-only, and `AED 1` budget-only missions) and stops early once satisfied.
- Never relaxes restrictions, budgets, or evidence thresholds.
- Computes exact `eligibilityBreakdown` and human-readable `honestSummary` from real execution counts.
