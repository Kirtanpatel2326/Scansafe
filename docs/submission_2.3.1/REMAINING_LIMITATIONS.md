# Remaining Limitations & External Dependencies — ScanSafe Guardian AI 2.3.1

| Item | Status | Honest Disclosure |
| :--- | :---: | :--- |
| Live UAE retailer stock & checkout price APIs (`Carrefour`, `Lulu`, `Spinneys`, `Noon`, `Amazon UAE`) | **BLOCKED** | Requires commercial API agreements (`GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`). Outbound links are honestly labeled `"Search <Retailer>"`. |
| Open Prices historical coverage | **PARTIAL** | Real UAE AED records exist (e.g., Carrefour Express, Barakat), but coverage varies by barcode and dates may be historical (`HISTORICAL_PRICE` / `PRICE_EXPIRED`). |
| Live FX exchange-rate conversion API | **NOT TESTED / NOT CONFIGURED** | Cross-currency prices remain `CURRENCY_MISMATCH` until confirmed in matching currency. |
| Real-world 50-product ground-truth photo study & household pilot | **PENDING** | Templates ready in [`docs/validation_2.3.0/`](../validation_2.3.0/); zero fabricated pilot results. |
| Live disposable Supabase staging RLS test | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` unavailable; simulated RLS `13/13` passed. |
| Live Razorpay billing | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` in prototype mode. |
| Signed native Android APK/AAB & iOS IPA / physical device testing | **NOT TESTED** | Requires EAS/Xcode/Android Studio signing credentials & hardware (`tsc` + `5/5` mobile contract tests pass). |
| Multi-browser matrix (Firefox / WebKit) | **NOT TESTED** | Playwright browsers unavailable locally; live QA executed on Chromium. |
| Founder 2-min & 6-min video recordings + PPTX → PDF export | **PENDING** | Editable 12-slide `2.3.1` PPTX & scripts ready; LibreOffice (`soffice`) not installed locally. |
