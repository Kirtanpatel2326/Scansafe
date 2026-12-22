# ScanSafe 2.1 — Installation, Build & Deployment Guide

**Version:** `2.1.0` | **Website:** https://scansafe.co.in

## 1. Prerequisites
- **Web & APIs**: Node.js >= 20, npm >= 10.
- **Database**: Supabase project (Postgres + Auth + RLS).
- **Android APK / AAB Builds**: Java JDK 17+, Android SDK + Gradle (or Expo EAS Cloud Build).
- **iOS IPA / Simulator Builds**: macOS with Xcode + CocoaPods (`pod`) (or Expo EAS Cloud Build).

## 2. Environment Setup (Web & Backend)
1. Copy the template environment file:
   ```bash
   cp .env.example .env.local
   ```
2. Populate required variables in `.env.local` (never commit real secrets):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GUARDIAN_ATTESTATION_SECRET`
   - Optional Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`). Leave `ENABLE_LIVE_PAYMENTS=false` outside authorized production billing environments.

## 3. Running Localhost Web & Verification Suites
```bash
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run test:parity
npm run test:guardian:benchmarks
npm run build
npm run start
```
- Website: `http://localhost:3000/`
- Five-screen Emerald Green App Preview: `http://localhost:3000/app`
- Guardian Autonomous Agent: `http://localhost:3000/guardian/agent`
- Investor Pitch: `http://localhost:3000/pitch`

## 4. Database Migrations & Rollback (Supabase)
Apply `schema_v4_scansafe2.sql` in Supabase SQL Editor (or `psql` against a disposable database):
- Adds multi-restriction columns to `family_members`
- Adds unique duplicate-prevention index on `saved_products`
- Creates `guardian_conversations`, `nutrition_logs`, `shopping_lists`, `reformulation_alerts`, and `ai_usage_logs` with strict RLS (`auth.uid() = user_id`).
- **Rollback**: Execute `schema_v4_scansafe2_rollback.sql` to reverse v2.x schema additions cleanly without touching existing accounts or history.

## 5. Native Mobile App (`mobile-app/`) Setup & Builds
```bash
cd mobile-app
cp .env.example .env
npm ci
npm run typecheck
npm run test:contracts
npx expo export --platform android --output-dir .expo-verify-android
npx expo export --platform ios --output-dir .expo-verify-ios
npx expo start
```

### Android Test APK Build
- **Local Gradle (requires JDK 17+ & Android SDK):**
  ```bash
  cd mobile-app
  npx expo prebuild --platform android
  cd android && ./gradlew assembleRelease
  ```
- **Cloud EAS Build (no local JDK required):**
  ```bash
  cd mobile-app
  npx eas build --platform android --profile preview-apk
  ```

### iOS Simulator / TestFlight Build
- **Local Xcode (requires macOS + CocoaPods):**
  ```bash
  cd mobile-app
  npx expo prebuild --platform ios
  cd ios && pod install
  npx expo run:ios
  ```
- **Cloud EAS Simulator / Preview Build:**
  ```bash
  cd mobile-app
  npx eas build --platform ios --profile ios-simulator
  ```
Note: App Store / Play Store distribution requires developer signing certificates and native StoreKit / Play Billing IAP configuration matching `lib/plans.ts`.
