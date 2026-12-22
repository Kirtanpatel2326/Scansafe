# Smart Swap 2.3.0 & Autonomous Alternative Discovery Report

## Overview
**Guardian Smart Swap 2.3.0** is the flagship personal AI shopping workflow added in this release. It sits directly inside both:
- `/championship` — **Scenario F (Smart Swap)** and **Scenario G (Dubai Family Mission)**
- `/guardian/agent` — **Smart Swap v2.3.0** mode tab

## Architecture
- **Deterministic Engine**: [`lib/guardian-agent/smart-swap-engine.ts`](../../lib/guardian-agent/smart-swap-engine.ts)
  - Pure, side-effect-free `runGuardianSmartSwap()`.
  - Deduplicates candidates by barcode and normalized `brand + name` (`deduplicateSwapProducts()`).
  - Computes unit price per 100g (`computeUnitPricePer100g()`) **only** when both price and weight exist in valid compatible units.
  - Computes savings **only** when both original and candidate prices are verified in the exact same currency.
  - Assigns explicit provenance tags:
    - `VERIFIED_CURRENT_PRICE`
    - `USER_CONFIRMED_PRICE`
    - `CATALOGUE_PRICE`
    - `PRICE_UNKNOWN`
    - `AVAILABILITY_UNKNOWN`
    - `REQUIRES_LABEL_VERIFICATION`
    - `SYNTHETIC_DEMONSTRATION_PRODUCT`
  - **Bounded Replanning**: When Pass 1 yields fewer than the requested quantity, Pass 2 evaluates additional sources without weakening dietary restrictions, allergen fail-closed checks, or budget ceilings.
  - **Four-Bucket Output**: Separates `recommended` (top N), `additionalAlternatives`, `researchLeads` (`needs_review` — missing price / currency mismatch / incomplete label), and `excluded` (hard allergen/diet/budget violations).
- **Synthetic Demo Fixtures**: [`data/dubai-smart-swap-fixtures.ts`](../../data/dubai-smart-swap-fixtures.ts)
  - Explicitly labeled `SYNTHETIC_DEMONSTRATION_PRODUCT`.
  - Original item: egg-containing chocolate biscuit (`AED 18 / 200g`).
  - Pass 1 intentionally includes a duplicate barcode, a cheap peanut biscuit (`AED 12`), an over-budget biscuit (`AED 38`), a missing-price lead, and an `INR 120` currency mismatch.
  - Pass 2 supplies 3 eggless candidates so Guardian demonstrates real shortfall replanning (`3 recommended + 1 additional alternative`).
- **Live Catalog Search API**: [`app/api/guardian/public-search/route.ts`](../../app/api/guardian/public-search/route.ts)
  - Queries the documented **Open Food Facts** public API.
  - Deduplicates by ID, barcode, and normalized `brand + name`.
  - Returns explicit `sourcesConsulted`, `duplicatesRemoved`, `retrievedAt`, and provenance tags (`PRICE_UNKNOWN`, `AVAILABILITY_UNKNOWN`, `REQUIRES_LABEL_VERIFICATION`).
  - **Zero silent synthetic fallback**: if Open Food Facts returns no results or fails, the API returns an honest empty/error response.
- **Retailer Links**: Search destinations (`Search Carrefour UAE`, `Search Lulu UAE`, `Search Noon UAE`, `Search Amazon UAE`) are explicitly labeled as search links — never presented as live inventory or price feeds.

## Automated Verification
Covered by [`scripts/test-v230-championship.ts`](../../scripts/test-v230-championship.ts) Cases C–J, M–N (`12/12` passing). Note: negative phrasing inside synthetic `allergenStatement` (e.g. `"No egg or peanuts declared"`) originally caused the conservative fail-closed verifier to exclude safe fixtures; the fixtures were cleaned to standard label wording (`"Contains: Wheat, Oats."`) rather than weakening the safety verifier. This genuine limitation is documented in [`VALIDATION_METRICS.md`](./VALIDATION_METRICS.md).
