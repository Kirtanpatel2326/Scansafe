# ScanSafe Guardian AI 2.2 — Known Limitations & External Dependencies

1. **Partner Retailer Feed (`GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`):** Not configured locally; `/api/guardian/agent` skips partner lookup cleanly without fabricating products.
2. **Authoritative Production DB Verification:** RLS & concurrency suites pass against the behavioral test harness (`13/13`). Live multi-user destructive tests were intentionally **not** run against production Supabase.
3. **Mobile Native Compilation (APK / IPA / Signing):** Expo TypeScript & JS bundling infrastructure exist in `mobile-app/`. Actual signed Play Store APK/AAB and App Store IPA/TestFlight builds require native Android SDK / Xcode signing credentials and physical devices (**UNVERIFIED**).
4. **Live Payments (`LIVE_PAYMENTS_ENABLED = false`):** Fixed global pricing is implemented and tested; real Razorpay/App Store/Google Play charges remain disabled pending credentials and sandbox verification.
5. **Arabic Translation Dropdown on Legacy Pages:** The legacy `translate.google.com/translate_a/element.js` script in `app/layout.tsx` is blocked by the strict CSP on localhost/prod; `/championship` includes native React **English / Arabic RTL** switching.
6. **Real Customer Validation:** The 20-participant / 100-label / 20-UAE-product validation protocol is documented, and zero fabricated customer traction or testimonials are claimed.
7. **Live Cloud Gemini Run Verification:** Requires verified production Vercel env vars (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GUARDIAN_ATTESTATION_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
