# 07 — Live Alternative Verification

- Live search (`chocolate biscuit`, `replan=1`) consults `internal_reviewed_catalog`, `open_food_facts_public`, and `open_prices_public`.
- Deduplicates by ID, barcode, and normalized `brand + name + quantity`.
- Strictly evaluates every retrieved item against the caller's exact `constraints` and `maxBudget`.
- Zero synthetic products ever appear in `LIVE MODE`.
- Outbound retailer destinations remain transparently labeled `"Search Carrefour UAE"`, `"Search Lulu UAE"`, `"Search Noon UAE"` (not live inventory APIs).
