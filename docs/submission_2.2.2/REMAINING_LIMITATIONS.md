# Remaining Limitations & External Dependencies — ScanSafe Guardian AI 2.2.2

| Item | Status | Exact Reason / Action Needed |
| :--- | :--- | :--- |
| Live production `/championship` & `/api/version` | **RESOLVED / PASS** | Deployed live (`dpl_c3q8EuWgiREgbW3fkBzDgznMtdYx`, commit `6e2bb68519c37e61d4d88fe490ab14bd669ff59b`); HTTP `200` and signed-out browser QA passed (`0` JS errors). |
| Live multi-user Supabase RLS staging DB tests | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` not configured (destructive tests are never run against production). Simulated RLS `13/13` passed. |
| Live Razorpay billing & webhooks | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` pending live gateway credentials and sandbox verification. |
| Authorized UAE retailer live price/stock feeds | **BLOCKED** | Requires `GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`; UI honestly labels links as retailer search links. |
| Mobile Smart Basket custom items / cloud sync | **PARTIAL** | Mobile `GuardianScreen` uses shared `optimizeSmartBasket` over clearly labeled synthetic pantry fixtures; full live catalog sync is future work. |
| Signed Android APK/AAB & iOS IPA / physical device QA | **NOT TESTED** | Requires EAS/Xcode/Android Studio signing credentials and physical devices. |
| Multi-browser matrix (WebKit / Firefox) | **NOT TESTED** | Playwright browsers are not installed locally; live QA ran on Chromium via built-in browser subagent. |
| 2-min demo video & 6-min founder pitch video | **BLOCKED** | Scripts and 12-slide editable PPTX deck are ready; actual recording requires founder voice/screen capture. |
| Real-world customer pilot metrics | **PENDING** | Protocol prepared (`docs/VALIDATION_PROTOCOL.md`); zero metrics fabricated. |
