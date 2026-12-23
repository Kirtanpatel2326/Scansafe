# 05 — Currency Provenance (`2.3.3`)

- Single shared formatter: `formatPriceEvidenceDisplay()` in `lib/guardian-agent/price-evidence.ts`.
- Strictly separates `originalAmount` / `originalCurrency` from `shoppingCurrency` and confirmed local `amount` / `currency`.
- Foreign observations (`EUR`, `INR`, `USD`) display their true source currency, store, city/country, and date (`Local AED price unverified`).
- Unknown currencies display `"Price currency unavailable — verification required."`
- Missing prices display `"Price unavailable — add shelf price."`
- Confirming a local `AED` price starts the input **empty** (never prefilling a foreign number) and preserves the original foreign observation as an audit reference.
