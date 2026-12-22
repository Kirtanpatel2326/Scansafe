# Remaining Limitations & External Blockers — ScanSafe Guardian AI 2.2.2

| Item | Status | Exact Reason / Action Needed |
| :--- | :--- | :--- |
| Live production `/championship` (`https://scansafe.co.in/championship`) | **BLOCKED** | Currently HTTP `404` because `origin/main` is at `a14bbe1`. `gh` keyring token is invalid and `vercel` CLI is not installed. Owner must re-auth/push to `main` or run `vercel --prod`. |
| Live multi-user Supabase RLS staging DB tests | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` not configured (destructive tests are never run against production). |
| Live Razorpay billing & webhooks | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` pending live gateway credentials and sandbox verification. |
| Authorized UAE retailer live price/stock feeds | **BLOCKED** | Requires `GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`; UI honestly labels links as retailer search links. |
| Mobile Smart Basket custom items / cloud sync | **PARTIAL** | Mobile `GuardianScreen` uses shared `optimizeSmartBasket` over clearly labeled synthetic pantry fixtures; full live catalog sync is future work. |
| Signed Android APK/AAB & iOS IPA / physical device QA | **NOT TESTED** | Requires EAS/Xcode/Android Studio signing credentials and physical devices. |
| Multi-browser matrix (WebKit / Firefox) | **NOT TESTED** | Playwright browsers are not installed in this environment; browser QA ran on Chromium via built-in browser subagent. |
| 2-min demo video & 6-min founder pitch video | **BLOCKED** | Scripts and editable PPTX deck are ready; actual recording requires founder voice/screen capture. |
| Real-world customer pilot metrics | **PENDING** | Protocol prepared (`docs/VALIDATION_PROTOCOL.md`); zero metrics fabricated. |
