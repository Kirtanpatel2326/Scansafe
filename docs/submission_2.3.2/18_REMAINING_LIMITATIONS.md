# 18 — Remaining Limitations (`2.3.2`)

| Item | Status | Exact Reason |
| :--- | :---: | :--- |
| Live UAE grocer APIs (Carrefour, Lulu, Spinneys, Noon, Amazon UAE) | **BLOCKED** | Requires commercial partner credentials (`GUARDIAN_CATALOG_API_URL`). Outbound links honestly say `"Search <Retailer>"`. |
| Local Playwright test runner | **NOT TESTED** | `playwright` binary is not installed in this environment; browser E2E QA ran on live Chromium via built-in browser subagent. |
| Live FX exchange-rate conversion API | **NOT TESTED** | Cross-currency prices stay `CURRENCY_MISMATCH`; unit-price delta suppressed (`null`). |
| Real-world 20-photo / 50-record study & Dubai household pilot | **PENDING** | Templates ready in `docs/validation_2.3.0/`; zero fabricated results. |
| Live disposable Supabase staging RLS DB | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` unavailable; simulated RLS `13/13` passed. |
| Live Razorpay billing | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false`. |
| Signed Android APK/AAB & iOS IPA / physical devices | **NOT TESTED** | Requires signing credentials & hardware (`tsc` + `5/5` contracts + `109/109` parity pass). |
| PPTX→PDF conversion & founder video recording | **PENDING** | Editable 12-slide `2.3.2` PPTX & scripts ready; LibreOffice (`soffice`) not installed locally. |
