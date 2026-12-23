# 02 — Complete Changelog (`2.3.1` → `2.3.2`)

- **P0 Fix — Single Canonical Shopping Session**: Replaced disconnected `scanBudget`/`scanConstraints`/`scanShoppingCurrency`, `SmartSwapPanel` `useState(25)`/`useState(['egg', 'peanut'])`, and `AED 100` basket default with one shared `UnifiedShoppingSession` (`version: '2.3.2'`).
- **P0 Fix — Final Approval Safety Gate**: Added `lib/guardian-agent/approval-gate.ts` (`validateFinalApprovalGate`) enforcing 12 machine-readable rejection codes immediately before every basket write.
- **P0 Fix — Cross-Currency Unit-Price Delta Bug**: `buildSwapCandidate()` now requires explicit `original.currency === currency && product.currency === currency` before calculating any savings or unit-price delta (fixing the `+AED 5.14 / 100g` display against unverified `EUR` Nutella).
- **New — Guardian Rescue Mode**: Added `lib/guardian-agent/rescue-engine.ts` and upgraded `/api/guardian/public-search` to trigger bounded multi-pass recovery based on **post-verification eligible candidate count** (never raw result count) with structured `GuardianEventRecord[]` logs.
- **New — Persistent Compact Mission Summary Bar**: Live display of active restrictions, exact budget, remaining allowance, mode, revision, and basket count/flagged count across `/championship`.
- **New — Safe `2.3.1` → `2.3.2` Session Migration**: `migrateLegacySession()` preserves existing user budgets, constraints, and baskets while flagging incompatible items for review.
- **New — Mandatory P0 Regression Suite**: Added `scripts/test-v232-championship.ts` covering the exact `AED 12 + egg/peanut/milk` reproduction plus 24 regression checks.
- **Canonical Version `2.3.2`**: Updated root, lockfiles, `mobile-app`, `app.json` (`android.versionCode: 232`, `ios.buildNumber: "232"`), `version.ts`, `/api/version`, UI badges, and docs.
