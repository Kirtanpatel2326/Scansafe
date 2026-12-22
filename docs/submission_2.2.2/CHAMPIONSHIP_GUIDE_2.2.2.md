# ScanSafe Guardian AI 2.2.2 — Dubai Championship Guide

- **Competition:** Create AI Agents Championship (Dubai Chamber of Digital Economy)
- **Official Portal:** https://www.dubaichamberdigital.com/en/create-ai-agents
- **Target Category:** Best Personal AI Agent
- **Release Version:** `2.2.2`
- **Founder:** Kirtan Patel
- **Website:** https://scansafe.co.in
- **Routes:** `/championship` (public judge sandbox, no login required), `/guardian/agent` (full cockpit + Smart Basket), `/api/version` (public health/version)

## 1. Problem
Packaged food shoppers balancing allergies, Halal, Swaminarayan, or Jain observances face multi-language labels, tiny ingredient lists, E/INS codes, cross-contact warnings, and currency confusion. General-purpose AI chatbots hallucinate missing ingredients, misclassify `"may contain"` statements as safe, ignore budget boundaries, and silently mix currencies.

## 2. Solution — Deterministic Fail-Closed AI Agent
ScanSafe Guardian AI separates **language understanding & planning** (LLM / structured parser) from **safety, currency, and optimization enforcement** (deterministic TypeScript engines using integer minor currency units):
- `packages/shared/contracts/version.ts` — Single canonical version (`2.2.2`).
- `packages/shared/money/currency.ts` — Shared AED/USD/INR/GBP parser supporting Arabic-Indic digits (`١٢٫٥٠`), strict `<` (`under`) vs inclusive `<=` (`up to`), and `per_item` vs `total_basket` scope.
- `lib/guardian-agent/orchestrator/verifier.ts` — Fail-closed deterministic verifier (15 allergens, Halal/Jain/Swaminarayan rules, cross-contact, ambiguous additives, integer minor-unit budget).
- `lib/guardian-agent/basket-optimizer.ts` — Exact bounded branch-and-bound optimizer (`EXACT_BOUNDED_SEARCH` for `<= 16` candidates) with multi-unit quantities and required-item coverage.
- `lib/guardian-agent/approval.ts` — Immutable snapshot-bound approvals with expiry, non-revival, and empty-shortlist rejection.

## 3. Official Prize & Eligibility Summary (from public Dubai Chambers coverage)
- Categories: Best Societal, Best Personal, Best Business, Best Youth (under 21).
- Category grants: USD 150,000 (~AED 550,000) each; overall grand title: +AED 1M.
- Registration window: Launched Oct 7, 2026; closes January 2027 (verify exact cutoff date on the official portal before submitting).
- Deliverables: Working AI-agent prototype, English pitch deck, working demo video, and team entry (up to 6 members).

## 4. Honest Status Note
- Synthetic demonstration fixtures are explicitly labeled `SYNTHETIC_FIXTURE`.
- Real-world customer pilot metrics, retailer live-inventory feeds, and live Razorpay billing remain **PENDING** / **DISABLED** (`LIVE_PAYMENTS_ENABLED = false`).
