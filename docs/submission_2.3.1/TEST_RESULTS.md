# Automated Test Results — ScanSafe Guardian AI 2.3.1

Executed directly against the `2.3.1` codebase on `2026-12-22`.

| Suite | Result | Exact Evidence |
| :--- | :---: | :--- |
| `mobile-app` `npm run typecheck` | **PASS** | `0` TypeScript errors |
| `mobile-app` `npm run test:contracts` | **PASS** | `5/5` mobile contract parity tests |
| `npm run test:v231` | **PASS** | **`18/18` assertions** (`0` failed) — Mandatory Cases **A–Q**, French `Peut contenir des œufs`, Arabic `بيض` & `٢٠٠ غ`, Open Prices / missing price inline re-eval, live replanning, double-click idempotency, mode switch clearing, image quality |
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
| Live Razorpay billing | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` |
| Signed native Android/iOS binaries | **NOT TESTED** | Requires EAS/Xcode/Android Studio signing & physical hardware |
| Multi-browser matrix (Firefox/WebKit) | **NOT TESTED** | Playwright browsers unavailable locally |

## Bugs Caught & Fixed During `2.3.1` Testing
1. **French precautionary classification (`verifier.ts`)**: `Peut contenir du soja, des œufs` inside `ingredients` was classified as `CONTAINS` instead of `MAY_CONTAIN`. Separated precautionary clauses from direct ingredient scan so classification is exact (`EXCLUDED` + `MAY_CONTAIN`).
2. **Arabic unit regex (`price-evidence.ts`)**: JS `\b` failed after non-ASCII Arabic unit words (`٢٠٠ غ`). Switched to Unicode-safe trailing boundary `(?=$|[\s,.;)×/])`.
3. **TypeScript relative import & narrowing**: Fixed `price-evidence.ts` import path (`./orchestrator/types`) and `image-quality.ts` `severity` narrowing.
