# 03 — Critical Failure Fixes (`2.3.1` P0 Audit)

## Confirmed `2.3.1` Failure
1. User set `Audit chocolate biscuit` (`AED 21`), budget **`AED 12`**, restrictions **`egg, peanut, milk`** in Scenario E.
2. Navigating to Scenario F reset budget to `AED 25` and silently dropped **`milk`**.
3. Assigning `AED 14` to *Biscuit lait chocolat* (contains milk!) allowed approval.
4. Scenario G showed independent `AED 100` budget (`AED 86` remaining).

## Root Cause Found in Source
- `app/championship/page.tsx:307–309`: independent `scanBudget='30'`, `scanShoppingCurrency`, `scanConstraints=['egg','peanut']`.
- `app/championship/page.tsx:318`: independent `createInitialShoppingSession('LIVE_MODE', 'AED', 100, ['egg', 'peanut'])`.
- `components/SmartSwapPanel.tsx:105–106`: independent `useState<number>(25)` and `useState<Constraint[]>(['egg', 'peanut'])`.
- `lib/guardian-agent/smart-swap-engine.ts:284`: unit-price delta checked `originalEval.currency === currency` (which defaulted to `AED` even when `original.currency` was `undefined`).

## Structural Fix (`2.3.2`)
- Eliminated independent conflicting defaults in controlled mode (`controlledMode`, `controlledCurrency`, `controlledMaxBudget`, `controlledConstraints`).
- All three scenarios (E, F, G) read and mutate the single canonical `shoppingSession` (`version: '2.3.2'`).
- Every basket write passes through `validateFinalApprovalGate()` blocking `ALLERGEN_CONFLICT` (`milk`) AND `OVER_BASKET_BUDGET` (`AED 14 > AED 12`).
- Verified in `scripts/test-v232-championship.ts` (`TEST 01` & `TEST 02`) AND live signed-out browser QA.
