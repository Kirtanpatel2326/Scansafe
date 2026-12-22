# Smart Swap 2.0 Validation — ScanSafe Guardian AI 2.3.1

## Fixes Over `2.3.0`
1. **Removed Hardcoded Synthetic Original Product**: In `LIVE MODE`, `SmartSwapPanel` uses the actual scanned product from Scenario E or live barcode lookup (`lookupOpenFoodFactsByBarcode`), never `SYNTHETIC_SWAP_ORIGINAL_BISCUIT`.
2. **Enabled Live Replanning Across All Modes**: Removed `enableReplanning: mode === 'GUIDED_DEMO'`. `/api/guardian/public-search?replan=1` now triggers real synonym backup queries when Pass 1 returns fewer than 4 complete-label records.
3. **Inline Shelf-Price Confirmation**: Any `PRICE_MISSING`, `HISTORICAL_PRICE`, `PRICE_EXPIRED`, or `CURRENCY_MISMATCH` item has an inline `Add Shelf Price` / `Verify Price` button that immediately re-evaluates eligibility, unit price, savings, and ranking without restarting the session.
4. **Compatible Unit-Price Comparisons**: Computes `per 100g` / `per kg`, `per 100ml` / `per L`, or `per unit` — refuses incompatible comparisons (e.g., `g` vs `ml`).
5. **Connected Real Basket Execution**: Approving a swap calls `applyApprovedSwapToBasket()` with double-click idempotency (`opId`), Undo Swap, replacement history, and `localStorage` persistence across refresh.
6. **Three Explicit Modes**: `LIVE MODE`, `GUIDED DEMO`, and `OFFLINE DEMO`. Switching modes clears incompatible products and basket entries.

Verified by `scripts/test-v231-championship.ts` (**`18/18` passing** covering mandatory cases A–Q).
