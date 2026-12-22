# ScanSafe 2.1 — Changelog & v2.0 vs v2.1 Upgrade Summary

## ScanSafe 2.1 — Guardian Intelligence (Current Release)
**Release Version:** `2.1.0` | **Official Domain:** https://scansafe.co.in | **Founder:** Kirtan Patel

### Key Upgrades in v2.1 (v2.0 → v2.1)
| Area | ScanSafe v2.0 | ScanSafe v2.1 — Guardian Intelligence |
| :--- | :--- | :--- |
| **Web == Mobile Parity Contract** | Mobile `contracts.ts` expected flat/legacy fields (`ingredients_text`, `allergens_detected`) and lost data from full backend responses (e.g. Quaker Oats ingredients/wheat precaution/kcal). | Created single pure-TS `@scansafe/shared` package (`packages/shared/`) powering Web (`lib/app-preview-data.ts`), Android, and iPhone identically with Zod validation & schema mismatch reporting. |
| **Quaker Rolled Oats Parity** | Mobile dropped ingredients (`0`), lost `"May contain trace wheat"`, and dropped serving kcal (`150 kcal` / `40g`). | Retains `95/100`, `1` ingredient, `"May contain trace wheat"` (`needs_review`), `150 kcal` per `40g` serving, and `375 kcal` per `100g` identically across Web, Android, and iOS. |
| **Brand Preservation** | Mobile theme contained leftover cobalt/blue variable names (`cobaltBlue`, `electricBlue`, `bgMidnight`). | Replaced variable names with emerald tokens (`bgForest: #040B08`, `bgSurfaceDark: #090F0C`, `emeraldPrimary: #059669`, `emeraldBright: #10B981`, `mintAccent: #34D399`, `softMint: #D1FAE5`). |
| **Native Authentication Flow** | "Sign In" button navigated to Vault with minimal email form only. | Added multi-flow `AuthModal.tsx` (Welcome, Email Sign-In/Sign-Up, Google/Apple OAuth, Forgot/Reset Password, Email Verification, Profile Setup, Dietary Onboarding) + shared Supabase project. |
| **Bearer Token + Cookie Auth** | `/api/saved` & sync endpoints only read browser cookies; mobile sent `analysis_data` while API expected `result_json`. | Unified `getRequestSupabaseClient(request)` supporting BOTH browser cookies and RLS-scoped Bearer JWTs; `/api/saved` accepts `result_json` & `analysis_data`; added `/api/family`, `/api/history`, `/api/preferences`. |
| **Strict Account Isolation** | Mobile `offline-cache.ts` used shared un-scoped AsyncStorage keys across users. | Strictly namespaced keys (`scansafe21_${userId}_*`) with `guest` scope separation, `AbortController` request cancellation on sign-out, and zero state leakage on User A → User B switch. |
| **Parity Verification** | 5 basic mobile contract tests. | Added 109-check cross-platform Website == Android == iPhone parity test suite (`npm run test:parity`) + verified Expo Android & iOS production JS bundles. |
