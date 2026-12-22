# System Architecture — ScanSafe Guardian AI 2.3.1

## Core Stack
- **Web**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Framer Motion, Zod.
- **Mobile**: Expo / React Native (`mobile-app/`), sharing contracts and parity verification with web.
- **AI / Vision**: Gemini API via authenticated server route `/api/analyze` (rate-limited, subscription/credit-enforced).
- **Database / Auth**: Supabase Auth + Postgres with Row Level Security (RLS) across user profiles, family members, scans, favorites, shopping lists, and Guardian saved tasks.
- **Payments**: Razorpay (disabled in prototype via `LIVE_PAYMENTS_ENABLED = false`; regional prices enforced server-side).

## Shared Platform-Independent Core (`packages/shared/` & `lib/guardian-agent/`)
- `packages/shared/contracts/version.ts`: Single canonical version (`2.3.1`).
- `packages/shared/analysis/scan-session.ts`: Isolated per-scan state & `AbortController` / `requestId` race guard.
- `packages/shared/analysis/image-quality.ts`: Client-side resolution, luminance, glare, and Laplacian blur check.
- `packages/shared/analysis/shopping-session.ts`: Connected `E → F → G` basket state, idempotency (`processedOpIds`), undo history, and mode-switch clearing.
- `lib/guardian-agent/orchestrator/verifier.ts`: Fail-closed deterministic verifier (15 allergen classes + Jain / Swaminarayan / Halal + Arabic/French/English aliases + minor-unit budget/currency checks).
- `lib/guardian-agent/price-evidence.ts`: Typed price evidence, age classification, compatible unit-price math (`mass_g` / `volume_ml` / `count_unit`), and live Open Prices API adapter.
- `lib/guardian-agent/smart-swap-engine.ts`: Deduplication, live replanning, 7-factor deterministic ranking, four-bucket output (`recommended`, `additionalAlternatives`, `researchLeads`, `excluded`).
- `lib/guardian-agent/basket-optimizer.ts`: `EXACT_BOUNDED_SEARCH` multi-quantity household basket optimizer.
- `lib/guardian-agent/approval.ts`: Immutable snapshot-bound approvals (`evidenceVersions`, budget, operator, constraints, shortlist, expiry).

## Key API Routes
- `GET /api/version`: Safe public release metadata (`2.3.1`).
- `GET /api/guardian/public-search`: Read-only proxy combining internal reviewed catalog, Open Food Facts, Open Prices (`prices.openfoodfacts.org`), barcode lookup, deduplication, and live synonym replanning.
- `POST /api/analyze`: Authenticated Vision OCR & nutritional/label extraction.
- `POST /api/guardian/agent`: Authenticated server-side autonomous agent orchestration & vault persistence.
- `GET/POST /api/shopping-lists`: Authenticated persistent shopping list sync.
