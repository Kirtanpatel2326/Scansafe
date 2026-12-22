# Remaining Limitations & External Dependencies — ScanSafe Guardian AI 2.3.0

| Item | Status | Honest Disclosure & Action Needed |
| :--- | :--- | :--- |
| Real-world household pilot & ground-truth OCR dataset | **PENDING (Templates Ready)** | Empty templates provided in [`docs/validation_2.3.0/`](../validation_2.3.0/) with `null` values. Zero pilot metrics fabricated. |
| Authorized UAE retailer live price/stock APIs | **BLOCKED** | Requires commercial partnerships (`GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`). Retailer links are labeled `"Search retailer"` and never represented as verified stock or prices. |
| Live multi-user Supabase staging RLS tests | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` not configured. Simulated RLS `13/13` passed; no destructive tests run on production. |
| Live Razorpay billing & webhook verification | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` pending live gateway activation and sandbox tests. |
| Signed Android APK/AAB & iOS IPA / device testing | **NOT TESTED** | Requires EAS/Xcode/Android Studio signing credentials and physical hardware. TypeScript + `5/5` mobile contract tests pass. |
| PPTX → PDF slide export | **BLOCKED (Local Tooling)** | LibreOffice (`soffice`) is not installed locally; export `ScanSafe_2.3.0_Dubai_Championship_Deck.pptx` via PowerPoint/Keynote before portal upload. |
| Multi-browser matrix (Firefox / WebKit) | **NOT TESTED** | Playwright browsers are not installed locally; live QA executed on Chromium via built-in browser subagent. |
| 2-min demo & 6-min founder pitch videos | **PENDING** | Editable 12-slide deck and scripts are ready in [`DEMO_AND_PITCH_2.3.0.md`](./DEMO_AND_PITCH_2.3.0.md); recording requires founder voice and screen capture. |
| Negative-phrasing allergen statement false positives | **KNOWN LIMITATION** | Conservative fail-closed verifier flags phrasing like `"No egg declared"` as containing `"egg"` (`ALLERGEN_FP`). Logged transparently in [`VALIDATION_METRICS.md`](./VALIDATION_METRICS.md); verifier deliberately kept fail-closed rather than weakened. |
| Championship readiness score | **84.0 / 100 (Internal Estimate)** | Honest delta of `+2.0` over the `82/100` baseline. Real-world validation and live retailer feeds are the primary levers to push past 90. |
