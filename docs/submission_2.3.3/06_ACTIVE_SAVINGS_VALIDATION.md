# 06 — Active Savings Validation (`2.3.3`)

- `CURRENT_BASKET_SAVINGS` (`totals.verifiedSavings`) sums strictly over active replacement lines present in `session.basket`.
- `HISTORICAL_REPLACEMENT_ACTIVITY` (`totals.historicalSavingsTotal`) is tracked separately for audit and never shown as current savings.
- Root baseline (`rootOriginalUnitPrice`, `rootOriginalCurrency`, `originalBaselineQty`) prevents double-counting chained replacements (`AED 21 → AED 15 → AED 10` = `AED 11`, never `AED 17`) and prevents inventing fake savings for extra units bought beyond `originalBaselineQty`.
- Removing an item, undoing a swap, or clearing the basket always drops current savings accurately (`0.00` when empty).
