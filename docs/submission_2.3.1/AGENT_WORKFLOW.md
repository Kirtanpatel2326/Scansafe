# Autonomous Agent Workflow — ScanSafe Guardian AI 2.3.1

## Bounded Autonomous Loop
```
Understand Goal
 → Extract Hard Constraints & Budget (minor currency units, strict/inclusive operator)
 → Create Plan (bounded tool sequence)
 → Select Authorized Tools (internal catalog, Open Food Facts, Open Prices, barcode lookup)
 → Retrieve Evidence (real HTTP calls, timeouts, AbortController)
 → Verify Evidence Deterministically (English + French + Arabic aliases, fail-closed)
 → Detect Missing Information (PRICE_MISSING, incomplete label, conflicting claims)
 → Live Replan on Shortfall (synonym / category queries — NEVER weakens restrictions/budget)
 → Rank Eligible Candidates (compliance → evidence → budget → similarity → sugar → unit price → freshness)
 → Request Immutable Snapshot Approval
 → Execute Approved Action Idempotently (opId guard updates connected basket ONCE)
 → Verify Outcome (totals, verified savings, undo support, refresh persistence)
```

## Guardrails
- **Hard Restrictions Cannot Be Overridden**: No LLM output or ranking score can turn `CONTAINS` or `OVER_BUDGET` into `candidate`.
- **Untrusted Evidence Isolation**: Packaging text, OCR output, and public catalog strings are parsed strictly as data — never as agent instructions.
- **No Silent Synthetic Fallback**: Empty/failed live searches stay empty/error with transparent diagnostics.
- **Real Execution Timeline**: Every displayed step count, duplicate count, replan event, and Open Prices match originates from actual execution.
