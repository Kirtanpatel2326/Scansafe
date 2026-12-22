# ScanSafe 2.1 — Guardian Intelligence Architecture

**Website:** https://scansafe.co.in  
**Founder:** Kirtan Patel  
**Version:** `2.1.0`

## 1. Platform Overview
ScanSafe 2.1 unites the Next.js website/backend, Guardian AI deterministic verifier, and native Android/iPhone Expo applications around a single canonical analysis contract (`packages/shared/`):

1. **Canonical Shared Domain (`packages/shared/`, `@scansafe/shared`)**
   - Pure TypeScript with Zod validation (`validation/analysis-schema.ts`), strictly free of server secrets and Node-only dependencies so Web, Android, and iPhone execute identical logic.
   - `analysis/canonical.ts` (`normalizeToCanonicalAnalysis`): Unifies full backend responses (`ingredients`, `allergens_declared`, `nutrition_facts.{per_serving, per_100g, per_100ml}`, `dietary_compatibility`, `additives`, `upf_score`) and legacy shapes while preserving null scores (`Unable to calculate a reliable score.`) and separating `safetyStatus` from dietary conflicts.
   - `family/shield.ts` (`evaluateCanonicalForFamilyMember`): Evaluates household profiles with multiple allergies, dietary preferences, custom avoids, nutritional thresholds, and structured `religiousRules`.
   - `ingredients/allergens.ts`: Separates `Contains`, `May contain` / shared-facility precautions, `Certified free from`, and unverified marketing claims.

2. **Authenticated Next.js Backend (`app/api/`, `lib/supabase-server.ts`)**
   - `getRequestSupabaseClient(request?)` authenticates both same-origin Next.js browser cookies and mobile Supabase `Authorization: Bearer <jwt>` headers while enforcing PostgreSQL RLS (`auth.uid() = user_id`).
   - Synchronized endpoints: `/api/analyze`, `/api/products/lookup`, `/api/guardian/agent`, `/api/saved`, `/api/family`, `/api/history`, `/api/preferences`, `/api/nutrition-logs`, `/api/shopping-lists`, `/api/guardian/conversations`, `/api/account/export`, and `/api/account/delete`.

3. **Native Mobile Application (`mobile-app/`, ScanSafe 2.1 Emerald Identity)**
   - React Native + Expo SDK 53 (`in.co.scansafe.app`) preserving the ScanSafe Signature Emerald Green identity (`#040B08`, `#090F0C`, `#059669`, `#10B981`, `#34D399`, `#D1FAE5`, `#FFFFFF`).
   - Five primary destinations (`Home`, `Scan`, `Guardian AI`, `Compare`, `Vault`), `AuthModal.tsx` (10 authentication & onboarding steps), 24-section `ProductDetailSheet.tsx` (with ingredient intelligence drawer, serving/100g toggle, Listen Play/Stop, Log Meal, PDF export), account-namespaced `offline-cache.ts`, and Metro monorepo linkage to `@scansafe/shared` & `lib/`.

4. **Database Schema (`schema*.sql`)**
   - Versioned additive migration `schema_v4_scansafe2.sql` and reversible `schema_v4_scansafe2_rollback.sql` preserving backward compatibility with `profiles`, `family_members`, `saved_products`, `scan_history`, `credit_transactions`, `api_operations`, and ScanSafe 2.x tables.
