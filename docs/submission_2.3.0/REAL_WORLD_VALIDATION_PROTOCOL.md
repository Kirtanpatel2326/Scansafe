# Real-World Validation Protocol — ScanSafe Guardian AI 2.3.0

**Status:** `PLANNED — NOT YET EXECUTED` (zero pilot data fabricated).

## Targets
- **100** real packaged food products (photographed front + back + shelf price tag)
- **20** participating households (Dubai & India mix)
- **>= 20** UAE supermarket SKUs (Carrefour UAE, Lulu UAE, Noon UAE)
- **>= 20** Arabic or bilingual (English + Arabic) labels
- Incomplete-label, cross-contact (`"may contain"`), and multi-currency (`AED` vs `INR`) test cases

## Procedure
1. Record ground-truth ingredients, allergen declarations, cross-contact warnings, shelf price, and currency into `docs/validation_2.3.0/PRODUCT_GROUND_TRUTH_TEMPLATE.csv`.
2. Scan the physical package in ScanSafe (`Scenario E` / `/scan` / mobile app) — record raw OCR output, normalized fields, budget verdict, and end-to-end latency.
3. Have each household run the Dubai Family Mission (`3 chocolate biscuits, avoid egg & peanut, <= AED 100`) and log completion, time saved, friction, and willingness-to-pay into `docs/validation_2.3.0/HOUSEHOLD_PILOT_TEMPLATE.csv`.
4. Populate `VALIDATION_RESULTS.json` with **measured** results only. Keep synthetic automated benchmarks strictly separate from real-world human pilot metrics.

## Key Metrics Measured
- Ingredient extraction precision/recall, allergen recall (zero silent false negatives target), false-positive rate, missing-evidence detection rate, price/currency exact match rate, average / p50 / p95 latency, basket constraint violation count (target: `0`), task completion rate, and voluntary pricing-tier demand.
