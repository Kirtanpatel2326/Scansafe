# Security & Privacy Review — ScanSafe Guardian AI 2.3.0

## Automated Security Audit Summary
- `npm run security-audit`: **0 Critical Issues Found, 5 Warnings** (informational `console.log` references in CLI helper scripts and `lib/notifier.ts` / `lib/video-renderer.ts`; zero hardcoded secrets).
- **RLS Coverage**: Verified statically on `profiles`, `pending_payments`, `family_members`, `scans`, `meal_compositions`, `favorites`, `blacklist`, `products_cache`, `guardian_saved_tasks`, `guardian_certification_evidence`. Simulated multi-user RLS test (`test:guardian:rls`): **13/13 passed**.
- **Public Search Hardening**: `/api/guardian/public-search` queries only the documented Open Food Facts API with bounded input, explicit provenance tags, and zero synthetic substitution.
- **Payment & Pricing Safety**: `LIVE_PAYMENTS_ENABLED = false`; regional pricing (`AED 30/80/170`, `USD 10/25/50`, `INR 49/149/299`, `GBP 8/20/40`) enforced server-side.
- **Untrusted Evidence Handling**: Product labels, OCR text, and catalog strings are treated as untrusted data — never executable instructions.
- **Consent & Vault Persistence**: Unauthenticated championship runs never write to Supabase. Vault saves require explicit affirmative consent bound to the immutable run snapshot.
- **CSP Safety**: `app/layout.tsx` omits blocked third-party translation script hosts (`translate.google.com`).

## Known Security Verification Gap
- **Live Disposable Supabase Staging RLS Test**: `BLOCKED` (no `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` provided; destructive tests are intentionally never executed against production).
