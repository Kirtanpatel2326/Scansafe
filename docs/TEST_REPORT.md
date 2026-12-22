# ScanSafe 2.1 — Automated & Visual Test Report

**Version:** `2.1.0` | **Website:** https://scansafe.co.in | **Founder:** Kirtan Patel  
**Date Executed:** 2026-12-16

## 1. Executed Command Results Summary
Every check below was executed against the final ScanSafe 2.1.0 source tree:

| Suite / Command | Scope | Result | Notes / Exceptions |
| :--- | :--- | :--- | :--- |
| `npx tsc --noEmit` | Full Next.js 16 + React 19 + `@scansafe/shared` TypeScript check | **PASS (0 errors)** | Zero TypeScript errors across all routes and libs. |
| `npm run lint` | ESLint across Web & APIs | **PASS (0 errors)** | Pre-existing unused-var warnings only in untouched admin/legacy views. |
| `npm run test:parity` | Cross-platform Website == Android == iPhone parity (`scripts/test-web-mobile-parity.ts`) | **PASS (109/109 checks)** | Covers Quaker Rolled Oats, Lotte Choco Pie, Citrus Soda (`per_100ml`), high score + danger override, `insufficient_evidence` + `"rice"`, `moderate` + `54`, explicit `0g` vs `null`, Family Shield multi-restriction, and saved `result_json` unwrapping. |
| `npm test` | Regression, Phase 1 (`9/9`), Parity (`109/109`), ScanSafe 2 (`6/6`), All Gates (`32/32`), Simulator, Submission Flows (`5 passed, 1 blocked`), Trustworthy Assistant (`10/10`), Unbeatable Features (`30/30`) | **PASS (exit 0)** | Flow 6 live DB write cleanly skipped as `BLOCKED` without `TEST_SUPABASE_*`. |
| `npm run test:guardian` | Core Guardian prototype workflow & evidence tests | **PASS (18/18 checks)** | Zero errors. |
| `npm run test:guardian:agent` | Autonomous Guardian workflow, retries, no-fabrication, approval gate | **PASS** | Zero errors. |
| `npm run test:guardian:benchmarks` | Strict fail-non-zero 255-scenario Guardian suite | **PASS (255/255)** | 0 failed. |
| `npm run test:guardian:integration` | Connector safety, rate limiting, abort signals, HTTP 400/413/415 contracts | **PASS (26/26)** | 0 failed. |
| `npm run test:guardian:rls` | Multi-user RLS policy & concurrency checks | **PASS (13/13)** | Live staging DB step `BLOCKED` without `TEST_SUPABASE_*`. |
| `npm run test:postgres` | Live disposable Postgres/Supabase integration suite | **BLOCKED (exit 1)** | Honest block — requires `TEST_SUPABASE_URL` + `TEST_SUPABASE_SERVICE_KEY` or `TEST_DATABASE_URL`. |
| `npm run build` | Next.js production build (`.next`) | **PASS (57/57 static pages)** | Clean exit 0. |
| `NEXT_DIST_DIR=.next-3001 npm run build` | Dual preview production build (`.next-3001`) | **PASS (57/57 static pages)** | Clean exit 0. |
| `cd mobile-app && npm run typecheck` | React Native + Expo TypeScript check | **PASS (0 errors)** | Includes `@scansafe/shared` resolution. |
| `cd mobile-app && npm run test:contracts` | Mobile canonical mapper & Family Shield contracts | **PASS (5/5)** | Clean exit 0. |
| `cd mobile-app && npx expo export --platform android` | Expo Hermes bundle generation (Android) | **PASS (`3111` modules, `6.12 MB` `.hbc`)** | Clean JS bundle; native APK requires JDK/Gradle/EAS. |
| `cd mobile-app && npx expo export --platform ios` | Expo Hermes bundle generation (iOS) | **PASS (`3108` modules, `6.1 MB` `.hbc`)** | Clean JS bundle; native IPA/Simulator requires Xcode + CocoaPods/EAS. |
| `cd mobile-app && npx expo-doctor` | Expo configuration health checks | **PARTIAL (`17/18` passed)** | 1 remote SDK fetch check failed with offline `TypeError: fetch failed`. |

## 2. Quaker Rolled Oats Parity Verification Detail
Verified identically across Website (`mapApiAnalysisToAppProduct`), Canonical (`normalizeToCanonicalAnalysis`), and Android/iOS (`mapApiResponseToMobileProduct`):
- **Score**: `95` / `100`
- **Ingredients**: `1` item (`100% Whole Grain Rolled Oats`)
- **Allergen Precaution**: `"May contain trace wheat"` (`dietaryConflictStatus = 'needs_review'`)
- **Serving Energy**: `150 kcal` per `40g` serving (`375 kcal` per `100g`)
