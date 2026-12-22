# ScanSafe Guardian AI 2.2 — Verified Test Report

- **Version:** `2.2.0`
- **Build Date:** 2026-12-22
- **Local Verification Environment:** macOS, Node `v26.7.0`

| Suite | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| TypeScript (`scansafe`) | `npx tsc --noEmit` | 0 errors | **PASS** |
| Next.js Production Build | `npm run build` | 59/59 routes compiled (incl. `/championship`, `/guardian/agent`, `/mvp`) | **PASS** |
| Dubai v2.2 Championship Suite | `npm run test:dubai` | 213 / 213 assertions (0 failed) — includes mandatory 6-product AED 50/65/19/21/60 regression, 120 randomized order/rename/monotonicity property tests, 52 fixed regional pricing assertions, invalid prices, canonical merger guards, FSSAI/GCC ambiguous disclosures, staleness (>180d), UAE retailer links, and Smart Basket bounds | **PASS** |
| Guardian Benchmark Suite | `npm run test:guardian:benchmarks` | 255 / 255 passed (0 failed) | **PASS** |
| Guardian Integration & Resilience | `npm run test:guardian:integration` | 26 / 26 passed (0 failed) | **PASS** |
| Guardian RLS & Concurrency | `npm run test:guardian:rls` | 13 / 13 passed (0 failed) | **PASS** |
| Guardian Prototype Checks | `npm run test:guardian` | 18 / 18 passed | **PASS** |
| Guardian Agent Workflow | `npm run test:guardian:agent` | All workflow, retry, approval-gate & recovery checks passed | **PASS** |
| Security Findings Suite | `npm run test:security` | 11 / 11 test groups (13/13 findings covered) | **PASS** |
| Security Static Audit | `npm run security-audit` | 0 Critical, 5 Warnings (reduced from 7; Guardian routes rate-limited) | **PASS** |
| Phase 1 Critical Fixes | `npm run test:phase1` | 9 / 9 passed | **PASS** |
| Web == Mobile Parity | `npm run test:parity` | 109 / 109 passed | **PASS** |
| ScanSafe 2.0 E2E Suite | `npm run test:scansafe2` | All 6 scenario groups passed | **PASS** |
| Mobile TypeScript | `cd mobile-app && npm run typecheck` | 0 errors | **PASS** |
| Mobile Contract Tests | `cd mobile-app && npm run test:contracts` | 5 / 5 passed | **PASS** |
| Live DB Destructive Tests | Production Supabase | Intentionally skipped to protect user data | **BLOCKED** |
| Signed Android APK / iOS IPA | Native toolchains & signing keys | Not compiled in this environment | **UNVERIFIED** |
| Live Payments (Razorpay / Store) | `LIVE_PAYMENTS_ENABLED = false` | Disabled pending credentials & sandbox testing | **BLOCKED** |
| Partner Retailer Feed | `GUARDIAN_CATALOG_API_URL` unset | Optional adapter skipped cleanly | **BLOCKED** |
