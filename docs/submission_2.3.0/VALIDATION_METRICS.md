# Validation Metrics & Error Analysis Framework — ScanSafe Guardian AI 2.3.0

## Metrics Status
All real-world metrics are currently **`null` (unmeasured)** — see `docs/validation_2.3.0/VALIDATION_RESULTS.json`.

## Error Taxonomy (`error_category` in CSV)
- `OCR_TRUNCATED` — Ingredients cut off or blurred; verify ScanSafe returns `needs_review`.
- `OCR_ARABIC_MISS` — Arabic or bilingual line skipped or garbled.
- `ALLERGEN_FN` — Confirmed allergen missed (highest severity — P0 blocker).
- `ALLERGEN_FP` — Safe negative wording falsely flagged as conflict (note: during `2.3.0` testing, conservative verifier flagged `"No egg or peanuts declared."` inside `allergenStatement` — tracked honestly as conservative FP!).
- `PRICE_CARRYOVER` — Prior product price leaked to next scan (covered by 7 automated regressions).
- `CURRENCY_DRIFT` — Foreign currency silently relabeled or converted.
- `BUDGET_BOUNDARY` — Strict `<` vs inclusive `<=` mismatch.
- `SWAP_UNAVAILABLE` — Live Open Food Facts query lacked ingredients or price (expected honest uncertainty).
