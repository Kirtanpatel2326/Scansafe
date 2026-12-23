# 14 — Remaining Limitations (`2.3.3`)

| Item | Status | Exact Reason |
| :--- | :---: | :--- |
| Commercial UAE grocer APIs (Carrefour, Lulu, Spinneys, Noon, Amazon UAE) | **BLOCKED** | Requires authorized partner API credentials (`GUARDIAN_CATALOG_API_URL`). Links remain labeled `"Search <Retailer>"`. |
| Live FX conversion API | **NOT TESTED** | Foreign observations stay clearly labeled in original currency; never silently converted. |
| 20-photo / 50-record human-reviewed ground-truth study & household pilot | **NOT TESTED** | Templates ready; zero fabricated results. |
| Live disposable Supabase staging RLS DB | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` unavailable; simulated RLS `13/13` passed. |
| Live Razorpay billing | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false`. |
| Signed native APK/AAB & iOS IPA / physical device QA | **NOT TESTED** | Requires signing credentials & hardware. |
| Local Playwright CLI / Firefox / WebKit | **NOT TESTED** | Playwright binary not installed locally; live E2E executed on Chromium via built-in browser subagent. |
| LibreOffice PPTX→PDF & founder video recordings | **PENDING** | Editable 12-slide `2.3.3` PPTX & scripts ready; `soffice` not installed locally. |
