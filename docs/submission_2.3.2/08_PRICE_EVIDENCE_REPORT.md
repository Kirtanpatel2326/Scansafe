# 08 — Price Evidence Report

Canonical model (`lib/guardian-agent/price-evidence.ts`) distinguishes:
`RETAILER_VERIFIED`, `USER_CONFIRMED`, `OCR_EXTRACTED_UNCONFIRMED`, `HISTORICAL_PRICE`, `ESTIMATED_CONVERSION`, `PRICE_MISSING`, `PRICE_EXPIRED`, `CURRENCY_MISMATCH`.

- **Cross-currency bug fixed in `2.3.2`**: Savings and unit-price deltas are strictly `null` unless BOTH original and candidate explicitly declare the exact matching shopping currency.
- Compatible units only (`per 100g`/`kg`, `per 100ml`/`L`, `per unit`); blocks `g` vs `ml` comparisons.
- Arabic-Indic numerals (`١٢٫٥٠`) and Arabic units (`٢٠٠ غ`) parse accurately via Unicode-safe regex boundaries.
- Never treats missing prices as zero or silently relabels foreign currencies as `AED`.
