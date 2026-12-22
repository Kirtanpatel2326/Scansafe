# ScanSafe Guardian AI 2.2.1 — Dubai Championship Guide

- **Target Event:** Create AI Agents Championship (Dubai)
- **Recommended Category:** Best Personal AI Agent
- **Product Version:** `2.2.1`
- **Website:** https://scansafe.co.in
- **Demo Route (Local):** `/championship` (synthetic data explicitly labeled) and `/guardian/agent` (note: live deployment of `/championship` requires explicit owner approval)

## 1. Problem Statement
Packaged food labels routinely hide allergens, religious dietary conflicts (Halal, Swaminarayan, Strict Jain), cross-contact risks, and misleading front-of-pack claims behind tiny fonts, E/INS additive codes, and multi-language packaging. General-purpose LLM shopping assistants hallucinate ingredients, confuse prices or currencies, and cannot be trusted with strict household dietary restrictions.

## 2. Unique Value Proposition — Zero-Trust Food Safety Architecture
ScanSafe Guardian AI separates **probabilistic planning** from **deterministic safety verification**:
- An LLM (`planner.ts`, Gemini structured JSON with strict Zod tool allowlists) decomposes goals and proposes safe search strategies.
- **Deterministic code** (`verifier.ts`, `goal-verifier.ts`, `combineSafetyAndGoalStatus`) makes EVERY final decision on allergens (15 classes + Halal/Jain/Swaminarayan), precautionary cross-contact, ambiguous FSSAI/GCC additives (`INS 631`, `INS 627`, `INS 635`, `INS 471`, `Spices & Condiments`, `Natural Flavours`), integer minor-unit budgets, and currency mismatches.
- **Zero silent relabeling, zero fabricated prices, zero fake products:** Failed live lookups return an honest unavailable state instead of silently injecting sample products.

## 3. Core Autonomy & Tool Usage
1. Goal Decomposition → Category, dietary restrictions, budget & currency extraction
2. Bounded Tool Dispatch → Internal reviewed catalog, partner HTTPS catalog (when configured), Open Food Facts dual-host mirror
3. Dynamic Replanning → Handles `EMPTY_RESULTS`, `TOOL_FAILURE`, and `INSUFFICIENT_CANDIDATES` without weakening restrictions or exceeding budget
4. Independent Verification → Allergen + goal relevance + staleness (`>180d`) + cross-source conflict screening + cryptographic certification trust boundaries
5. Smart Basket Optimization → Multi-member household constraints + integer minor-unit total budget cap (currently demonstrated inside `/championship` using synthetic fixtures; not yet wired into regular web/mobile chat)
6. Affirmative Approval Gate → Saving to Supabase vault requires explicit user consent, non-empty shortlist, and RLS isolation (empty shortlists are rejected before calling `saveShortlist`)

## 4. Dubai & Global Readiness
- English and **Arabic RTL** (`dir="rtl"`) toggle in `/championship`
- Region-aware retailer search links (`AED` → Noon UAE, Carrefour UAE, Amazon.ae, Talabat; `GBP` → Tesco, Sainsbury’s, Amazon.co.uk; `USD` → Amazon.com, Whole Foods, Target; `INR` → Blinkit, Zepto, BigBasket, Amazon.in)
- Exact fixed regional pricing table (`USD`, `AED`, `INR`, `GBP`) in `lib/plans.ts` (`FIXED_REGIONAL_PRICES`) — no approximate exchange-rate drift

## 5. Honest Data & Validation Status
- **Budget operator semantics:** `"under"` / `"below"` / `"less than"` enforce strict `<` limits; `"up to"` / `"within"` / `"maximum"` / `"budget of"` enforce inclusive `<=` limits in integer minor units.
- **Customer validation protocol prepared** (targeting 20 participants, 100 real labels, 20 UAE products); real-world pilot metrics remain **PENDING** and are never fabricated.
- **Live payments** remain disabled (`LIVE_PAYMENTS_ENABLED = false`) pending production billing credentials and testing.
- **Partner retailer feeds** require authorized `GUARDIAN_CATALOG_API_URL` / `GUARDIAN_CATALOG_API_KEY`; synthetic demonstration records are strictly labeled `SYNTHETIC_FIXTURE`.
