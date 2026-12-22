# ScanSafe 2.1 — Production Readiness Checklist & Known Limitations

**Project:** ScanSafe 2.1 — Guardian Intelligence (`https://scansafe.co.in`)  
**Version:** `2.1.0` | **Founder:** Kirtan Patel

## 1. Remaining External Configuration Requirements
The following actions depend on external cloud accounts, secrets, or native signing credentials outside this source repository:

1. **Supabase Schema Deployment (`schema_v4_scansafe2.sql`)**
   - Execute `schema_v4_scansafe2.sql` in the target Supabase SQL Editor to create/update `guardian_conversations`, `nutrition_logs`, `shopping_lists`, `reformulation_alerts`, `ai_usage_logs`, unique `saved_products` index, and extended `family_members` columns.
2. **Disposable Test Supabase / Postgres Credentials**
   - `npm run test:postgres` checks `TEST_SUPABASE_URL` / `TEST_DATABASE_URL` and safely exits non-zero (`BLOCKED`, exit `1`) without accessing production when unset. Supply disposable test credentials to run live transactional/RLS Postgres integration checks.
3. **Production Server Environment Variables**
   - Configure active `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GUARDIAN_ATTESTATION_SECRET`, and (if enabling live web billing) `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `ENABLE_LIVE_PAYMENTS=true` in production deployment settings.
4. **Native Binary Compilation & Store Billing Signing**
   - Generating compiled `.apk` / `.aab` Android binaries requires Java JDK 17+, Android SDK, and Gradle (or Expo EAS Cloud Build).
   - Generating iOS `.ipa` / Simulator `.app` archives requires macOS Xcode + CocoaPods (`pod`) (or Expo EAS Cloud Build) plus Apple Developer provisioning, StoreKit IAP, and Google Play Billing product IDs matching `lib/plans.ts`.

## 2. Known Limitations (Verified Honestly)
- **Local Host Binary Toolchain**: This workstation has Node.js v26.7.0, Google Chrome, and Expo CLI installed and exported both Android (`6.12 MB` Hermes bytecode bundle, `3111` modules) and iOS (`6.1 MB` Hermes bytecode bundle, `3108` modules) bundles successfully, while `expo-doctor` reported `17/18` checks passed (`1` remote SDK version check failed with `TypeError: fetch failed`). Java JDK/Gradle and CocoaPods (`pod`) are **not** installed locally, so a compiled `ScanSafe_2.1_Android_Test.apk` or signed `.ipa` could **not** be generated locally and is NOT fabricated or stubbed.
- **Medical & Accuracy Scope**: ScanSafe 2.1 relies on extracted packaging text and catalog records; deterministic allergen evaluation warns clearly whenever labels are incomplete or unreadable and never claims 100% medical, nutritional, or OCR accuracy.
- **Website Visual Scope**: Per owner instruction (`"Preserve my existing website design"`), the core emerald-green marketing website routes remain visually preserved while Guardian AI, canonical result parity, backend auth/sync APIs, `/app`, and the native `mobile-app/` project received full v2.1 upgrades.

## 3. Release Verification Sign-off
- [x] `@scansafe/shared` canonical contract unifying Website (`lib/app-preview-data.ts`), Android, and iPhone
- [x] Quaker Oats parity regression verified (`95/100`, 1 ingredient, `"May contain trace wheat"`, `150 kcal` / `40g` serving, `375 kcal` / `100g`)
- [x] Shared cookie + Mobile Bearer JWT auth helper (`lib/supabase-server.ts`) & `/api/saved`, `/api/family`, `/api/history`, `/api/preferences`
- [x] Strict account-scoped offline cache (`scansafe21_${scope}_*`) & `AbortController` session isolation
- [x] Website `tsc --noEmit`, `eslint` (0 errors), `npm test`, `npm run test:parity` (`109/109`), Guardian (`255/255` benchmarks), and dual production builds (`.next` + `.next-3001`, `57/57` static pages)
- [x] Mobile `tsc --noEmit`, `verify-mobile-contracts.ts` (`5/5`), and Expo Hermes JS bundle exports (`android` & `ios`)
- [ ] Apply `schema_v4_scansafe2.sql` in production Supabase dashboard (owner action)
- [ ] Run live `test:postgres` against disposable Supabase instance (requires `TEST_SUPABASE_*`)
- [ ] Compile signed Android `.apk` / iOS `.ipa` via EAS Cloud Build or local JDK/Gradle + Xcode/CocoaPods (owner action)
