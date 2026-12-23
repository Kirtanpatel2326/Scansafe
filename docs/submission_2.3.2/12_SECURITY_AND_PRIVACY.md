# 12 — Security & Privacy (`2.3.2`)

- **Authorization & RLS**: Supabase Auth + Postgres RLS across 10 tables; simulated RLS suite `13/13` passed. Live disposable staging DB RLS test remains `BLOCKED` (no `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY`).
- **Guest Session Isolation**: Stored solely in browser `localStorage` (`scansafe_shopping_session_v232`) — zero unauthenticated writes to Supabase.
- **Final Approval Safety Gate**: Blocks `DUPLICATE_ACTION`, `SESSION_REVISION_CHANGED`, `STALE_APPROVAL`, `ALLERGEN_CONFLICT`, `PRECAUTIONARY_ALLERGEN_REVIEW`, `OVER_ITEM_BUDGET`, `OVER_BASKET_BUDGET`, `PRICE_MISSING`, `PRICE_EXPIRED`, `CURRENCY_MISMATCH`, `INSUFFICIENT_LABEL_EVIDENCE`, `INVALID_QUANTITY`.
- **Rate Limits & CSP**: `/api/guardian/public-search` rate-limited (`30 req`). CSP strictly allows only ScanSafe, Supabase, Razorpay, Google OAuth, and Open Food Facts/Open Prices domains.
- **Automated Audit**: `npm run security-audit` (`0 Critical / 5 Warnings`). Secret scan clean across all commits & ZIPs.
