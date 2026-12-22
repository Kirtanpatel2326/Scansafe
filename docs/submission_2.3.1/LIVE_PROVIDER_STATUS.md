# Live Provider Status — ScanSafe Guardian AI 2.3.1

| Provider / Integration | Type | Current Status | Provenance Tag | Notes |
| :--- | :--- | :---: | :--- | :--- |
| **Open Food Facts API** (`world.openfoodfacts.org`) | Public Product Catalog | **LIVE (HTTP 200)** | `OPEN_FOOD_FACTS_CROWDSOURCED` | Real barcode & keyword search, ingredients, allergen tags, images, net quantities, modification timestamps. |
| **Open Prices API** (`prices.openfoodfacts.org`) | Public Price Ledger | **LIVE (HTTP 200)** | `HISTORICAL_PRICE` / `PRICE_EXPIRED` / `CURRENCY_MISMATCH` | Barcode-linked real community price observations (verified live AED Carrefour Express & Barakat entries in UAE!). Always tagged historical, never presented as live checkout price. |
| **ScanSafe Internal Reviewed Catalog** (`products_cache`) | Supabase Table | **LIVE (Env Dependent)** | `INTERNAL_VERIFIED_CATALOG` / `INTERNAL_CACHE_OCR` | Returns real records when present in Supabase. |
| **Gemini Vision OCR** (`/api/analyze`) | Authenticated Cloud AI | **AUTH-REQUIRED** | `USER_UPLOADED_LABEL` | Protected behind auth + credits + rate limit; never exposed publicly. |
| **Carrefour UAE / Lulu / Spinneys / Noon / Amazon UAE** | Commercial Retailer APIs | **BLOCKED (No API Keys)** | `RETAILER_SEARCH_LINK` | No unauthorized scraping! Displayed honestly as `"Search <Retailer>"` outbound links. Ready to connect via `GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`. |
| **Live Exchange Rate FX API** | Currency Conversion | **NOT CONFIGURED** | `CURRENCY_MISMATCH` | Cross-currency products are explicitly flagged `CURRENCY_MISMATCH` rather than silently converted. |
| **Razorpay Live Payments** | Billing | **DISABLED (`LIVE_PAYMENTS_ENABLED = false`)** | N/A | Prototype demonstration mode; no real charges occur. |
