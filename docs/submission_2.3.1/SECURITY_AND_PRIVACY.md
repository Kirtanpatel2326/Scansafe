# Security & Privacy — ScanSafe Guardian AI 2.3.1

- **Authentication & RLS**: Supabase Auth + Postgres Row Level Security verified statically across 10 tables and simulated (`13/13` passing). Live disposable staging DB RLS test remains `BLOCKED` (no `TEST_SUPABASE_URL` / `TEST_SUPABASE_SERVICE_KEY`).
- **API Protections**: `/api/guardian/public-search` is read-only & rate-limited (`25 req`). `/api/analyze` & `/api/guardian/agent` enforce auth + credits + rate limits.
- **Data Minimization & Guest Isolation**: Championship guest sessions store state only in browser `localStorage` (`scansafe_shopping_session_v231`) — zero unauthenticated writes to Supabase.
- **Idempotency & Integrity**: Double-clicking Approve reuses/tracks `opId` (`processedOpIds`) so basket mutations happen strictly once.
- **Secret Hygiene**: Pre-commit Python secret scan + `npm run security-audit` (`0 Critical / 5 Warnings`). Zero `.env` secrets committed or packaged.
