# Agent Architecture — ScanSafe Guardian AI 2.2.2

```text
User Goal (English / Arabic / Arabic-Indic digits)
  │
  ▼
Shared Money & Intent Parser (packages/shared/money/currency.ts)
  ├── Strict `<` ("under") vs Inclusive `<=` ("up to")
  ├── Scope: per_item | total_basket
  └── Explicit AED | USD | INR | GBP (ambiguous -> clarify)
  │
  ▼
Bounded Execution Planner (lib/guardian-agent/orchestrator/planner.ts)
  ├── Tool allowlist & bounded step budget
  └── Post-verification replanning on EMPTY_RESULTS / TOOL_FAILURE / INSUFFICIENT_CANDIDATES
  │
  ▼
Authorized Evidence Adapters (never fabricate products)
  ├── User-supplied label / OCR evidence (/api/analyze)
  ├── Internal reviewed catalog
  ├── Open Food Facts public mirror
  └── Optional authorized partner HTTPS feed (env-gated)
  │
  ▼
Deterministic Verifier (lib/guardian-agent/orchestrator/verifier.ts)
  ├── 15 allergen classes + Halal / Jain / Swaminarayan rules
  ├── Precautionary vs confirmed separation
  ├── Missing/incomplete label fail-closed -> needs_review
  └── Integer minor-unit budget & currency verification
  │
  ▼
Ranking & Exact Smart Basket Optimizer (lib/guardian-agent/basket-optimizer.ts)
  ├── Top-N shortlist explicitly separated from additional alternatives
  └── EXACT_BOUNDED_SEARCH (<= 16 candidates) / GREEDY_FALLBACK (> 16)
  │
  ▼
Immutable Snapshot-Bound Approval Gate (lib/guardian-agent/approval.ts)
  ├── Blocks empty shortlists, expired records, mismatched hashes
  └── Persists to Supabase RLS only after affirmative approval
```

## Shared Cross-Platform Modules
- `packages/shared/contracts/version.ts` — Canonical release version (`2.2.2`).
- `packages/shared/money/currency.ts` — Web, API, mobile, and championship parser & comparator.
- `packages/shared/analysis/canonical.ts` & `packages/shared/family/shield.ts` — Web == mobile parity.
- `lib/guardian-agent/basket-optimizer.ts` & `components/SmartBasketPanel.tsx` — Reused directly in `/guardian/agent`, `/championship`, and mobile `GuardianScreen`.
