# 04 — Unified Session Architecture

`packages/shared/analysis/shopping-session.ts` defines `UnifiedShoppingSession` (`version: '2.3.2'`):
- Identity & control: `sessionId`, `revision`, `mode` (`LIVE_MODE | GUIDED_DEMO | OFFLINE_DEMO`), `activeProfileName`, `region`.
- Constraints & money: `currency` (`AED | USD | GBP | INR`), `maxBudget: number | null`, `itemBudgetCap: number | null`, `constraints: Constraint[]` (empty stays empty!).
- Active state: `activeScannedProduct`, `basket: BasketEntry[]`, `replacementHistory: ReplacementRecord[]`, `processedOpIds: string[]`, `agentEvents: GuardianEventRecord[]`.
- Safe migration: `migrateLegacySession()` upgrades `v2.3.1` sessions and re-validates every item against current constraints, adding `flaggedForReviewReasons` without ever silently deleting user-owned basket items.
- Mode switch invariant: `switchSessionMode()` clears incompatible mode items/products while **preserving** the user's exact `maxBudget`, `currency`, and `constraints`.
