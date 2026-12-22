# Security Review — ScanSafe Guardian AI 2.2.2

- **Automated Hardening Audit (`npm run security-audit`):** `0` Critical Issues, `5` Warnings (all in non-secret console guidance logs / marketing helper scripts).
- **Security Findings Regression Suite (`npm run test:security`):** `11/11` groups passed (covering all 13/13 prior findings).
- **Public `/api/version` Health Endpoint:** Exposes only `app`, `version`, `releaseName`, `releaseDate`, `status`, and public route paths — verified free of `secret`, `key`, `token`, `password`, or `supabase` substrings.
- **Trust Boundary Enforcement:** Client-supplied products on `POST /api/guardian/agent` are forced to `USER_UPLOADED_LABEL` / `MANUALLY_PROVIDED` and stripped of unverified server attestation tokens.
- **Approval & Empty-Shortlist Gate:** Empty shortlists rejected before calling `saveShortlist`; expired or mismatched approval snapshots rejected by `validateApprovalForPersistence`.
- **Pricing Authority:** Server-authoritative fixed regional pricing (`resolveCanonicalPackPrice`) used across checkout and Razorpay webhooks.
- **Archive Hygiene:** Release ZIP excludes `.env*`, `.git`, `.vercel`, `node_modules`, `.next*`, `marketing_engine/output/*`, `marketing_engine/assets/*`, `out_ads/*`, and nested `.zip` archives.
- **Remaining External Security Verification:** Live disposable Supabase multi-user RLS test requires `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY` (never run destructive tests on production).
