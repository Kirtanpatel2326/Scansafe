# Automated Test & Build Report — ScanSafe Guardian AI 2.3.0

Executed locally on `2026-12-22` directly against the committed `2.3.0` codebase (`aa27599f3aa71bad3c478a97bae6ae9aff796303`).

| Suite / Command | Result | Exact Output / Notes |
| :--- | :---: | :--- |
| `npm run test:v230` | **PASS** | `12/12` assertions (`0` failed) — Smart Swap, deduplication, Pass 1→2 replanning, empty live pool, `evidenceVersions` invalidation, basket `150→108` & `60→56`, Arabic `١٢٫٥٠`, synthetic tags, price isolation |
| `npm run test:v222` | **PASS** | `17/17` assertions (`0` failed) |
| `npm run test:v221` | **PASS** | `126/126` assertions (`0` failed) |
| `npm run test:dubai` | **PASS** | `213/213` assertions (`0` failed) |
| `npm run test:guardian:benchmarks` | **PASS** | `255/255` scenarios (`0` failed) |
| `npm run test:guardian:integration` | **PASS** | `26/26` passed (`0` failed) |
| `npm run test:guardian:rls` | **PASS** | `13/13` passed (`0` failed, simulated multi-user RLS) |
| `npm run test:guardian` | **PASS** | `18` Guardian evidence & workflow checks |
| `npm run test:guardian:agent` | **PASS** | Retries, evidence handling, no-fabrication, approval gate, failed-connector recovery |
| `npm run test:security` | **PASS** | `11/11` test groups (`13/13` findings) |
| `npm run test:phase1` | **PASS** | `9/9` critical tests (`0` failures) |
| `npm run test:parity` | **PASS** | `109/109` web/mobile parity checks |
| `npm run test:scansafe2` | **PASS** | `6/6` E2E & regression scenario groups |
| `mobile-app` `typecheck` & `test:contracts` | **PASS** | `0` TS errors, `5/5` contract tests |
| `npm run security-audit` | **PASS** | `0` Critical Issues, `5` Warnings |
| `npx tsc --noEmit` | **PASS** | `0` errors |
| `npm run build` (`next build --webpack`) | **PASS** | Compiled cleanly, **`59/59` static pages** including `/championship` and `/api/version` |
| Live disposable Supabase staging RLS | **BLOCKED** | `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` not configured |
| Live Razorpay payments | **NOT TESTED** | `LIVE_PAYMENTS_ENABLED = false` |
| Signed Android/iOS binaries | **NOT TESTED** | Signing credentials & physical hardware required |
| Multi-browser matrix (Firefox/WebKit) | **NOT TESTED** | Playwright browsers not installed locally |

## Note on First `test:v230` Run
First execution returned `2` recommended swaps instead of `3` because two synthetic fixtures contained negative wording (`"No egg or peanuts declared."`) inside `allergenStatement`, which triggered the conservative fail-closed verifier. The fixture strings were updated to standard label statements (`"Contains: Wheat, Oats."` / `"Contains: Wheat, Milk."`) without weakening the verifier; the suite subsequently passed `12/12`.
