# 17 — Judge Questions & Answers (`2.3.2`)

**Q: How did you permanently fix the `2.3.1` budget/milk reset bug?**  
We eliminated all independent defaults from Scenario E, Smart Swap (Scenario F), and Basket (Scenario G). All three bind to one canonical `UnifiedShoppingSession` (`version: '2.3.2'`), and every basket write runs through `validateFinalApprovalGate()` which re-checks raw allergen evidence, budget, item cap, currency, expiry, revision, and idempotency immediately before mutating state.

**Q: What makes Guardian Rescue Mode genuinely autonomous?**  
It triggers automatically on **post-verification eligible candidate shortfall** (not raw result count), executing bounded semantic/synonym, alternative-brand, and Open Prices enrichment passes with structured `GuardianEventRecord` logs — while never relaxing a restriction or budget.

**Q: Can a user bypass the milk rejection by editing a price or clicking twice?**  
No. Assigning `AED 14` to *Biscuit lait chocolat* triggers **both** `ALLERGEN_CONFLICT` (`milk`) AND `OVER_BASKET_BUDGET` (`AED 14 > AED 12`). Even double-clicking a valid approval triggers `DUPLICATE_ACTION` via `processedOpIds`.

**Q: Are any prices fabricated?**  
Never. Open Prices observations are tagged `HISTORICAL_PRICE` / `CURRENCY_MISMATCH` with store, date & original currency; missing prices remain `PRICE_MISSING`. Cross-currency unit-price deltas are strictly `null`.
