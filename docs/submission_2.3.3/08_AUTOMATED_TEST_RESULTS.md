# 08 — Automated Test Results (`ScanSafe Guardian AI 2.3.3`)

Executed locally on `2026-12-23`.

| Suite | Result | Exact Evidence |
| :--- | :---: | :--- |
| `mobile-app` `typecheck` | **PASS** | `0` errors |
| `mobile-app` `test:contracts` | **PASS** | `5/5` passed |
| `npm run test:v233` | **PASS** | **`16/16` assertions** (`0` failed) — FIX 1 (`AED 12/20/19.99/17.50` qty bypass + lowered budget), FIX 2 (`EUR 2.67` Sherpa France never `AED`, unknown currency, empty local editor, retained foreign ref), FIX 3 (remove/clear/undo `0` savings, chained `21→15→10=11`, extra-unit baseline), FIX 4 (canonical 8-bucket classifier), legacy `v2.3.2` migration |
| `npm run test:v232` | **PASS** | `18/18` assertions (`0` failed) |
| `npm run test:v231` | **PASS** | `18/18` assertions (`0` failed) |
| `npm run test:v230` | **PASS** | `12/12` assertions (`0` failed) |
| `npm run test:v222` | **PASS** | `17/17` assertions (`0` failed) |
| `npm run test:v221` | **PASS** | `126/126` assertions (`0` failed) |
| `npm run test:dubai` | **PASS** | `213/213` assertions (`0` failed) |
| `npm run test:guardian:benchmarks` | **PASS** | `255/255` scenarios (`0` failed) |
| `npm run test:guardian:integration` | **PASS** | `26/26` passed (`0` failed) |
| `npm run test:guardian:rls` | **PASS** | `13/13` passed (`0` failed, simulated multi-user RLS) |
| `npm run test:guardian` | **PASS** | `18` checks passed |
| `npm run test:guardian:agent` | **PASS** | Retries, evidence handling, no-fabrication, approval gate, failed-connector recovery |
| `npm run test:security` | **PASS** | `11/11` groups (`13/13` findings) |
| `npm run test:phase1` | **PASS** | `9/9` critical tests (`0` failures) |
| `npm run test:parity` | **PASS** | `109/109` web/mobile parity checks |
| `npm run test:scansafe2` | **PASS** | `6/6` E2E & regression scenario groups |
| `npm run security-audit` | **PASS** | `0 Critical Issues`, `5 Warnings` |
| Live disposable Supabase staging RLS | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` not configured |
| Live Razorpay payments | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` |
| Signed native Android/iOS binaries | **NOT TESTED** | Signing credentials & hardware unavailable |
| Local Playwright CLI / Firefox / WebKit | **NOT TESTED** | `playwright` binary not installed locally |
