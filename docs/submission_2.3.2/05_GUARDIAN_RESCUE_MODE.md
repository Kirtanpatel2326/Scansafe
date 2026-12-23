# 05 — Guardian Rescue Mode

Implemented in `lib/guardian-agent/rescue-engine.ts` and `app/api/guardian/public-search/route.ts`.

## Trigger
Activates automatically when **post-verification eligible candidate count** (checked against caller's exact `constraints`!) falls below `3`, or manually via the **Guardian Rescue** button (`?rescue=1`).

## Bounded 8-Pass Recovery Strategies
1. **Exact Category Search** (internal catalog + Open Food Facts)
2. **Semantic & Synonym Search** (`oat biscuit`, `digestive biscuit`, etc.)
3. **Alternative Brands / Formulations** (`plain cocoa cookie`, `wholegrain biscuit`)
4. **Alternative Package Sizes** (normalized unit-price comparison)
5. **Additional Authorized Providers** (Open Prices public ledger barcode enrichment)
6. **Evidence Recovery Request** (inline shelf-price confirmation / back-panel label request)
7. **Basket Optimization** (strictly inside remaining budget)
8. **Final Decision** (returns verified candidates or honest explanation — zero weakened rules, zero fake items)

Every step emits a structured `GuardianEventRecord` viewable in the collapsible **Judge Evidence Log**.
