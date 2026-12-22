# Release Notes — ScanSafe Guardian AI 2.2.2

**Release Date:** 2026-12-22  
**Target:** Dubai Create AI Agents Championship — Final Submission Edition

## Highlights
- **Single Canonical Release Version (`2.2.2`)** in `packages/shared/contracts/version.ts`, synced across `package.json`, `package-lock.json`, `mobile-app/package.json`, `mobile-app/package-lock.json`, `mobile-app/app.json` (`android.versionCode: 222`, `ios.buildNumber: "222"`), UI headers/footers, PDF export, and a new safe public endpoint `GET /api/version`.
- **Snapshot-Bound Approval 2.2.2** (`lib/guardian-agent/approval.ts`): binds `goal`, `budgetOperator`, `budgetScope`, `quantities`, `totalMinor`, `evidenceVersions`, and `expiresAt` (30-min default TTL); adds `validateApprovalForPersistence`; clears active approval on any edit with zero revival on revert (`50 → 65 → 19 → 50`).
- **Smart Basket 2.2.2 (`EXACT_BOUNDED_SEARCH`)**:
  - Replaced greedy quantity-one selection with bounded exact branch-and-bound (`<= 16` candidates) + deterministic greedy fallback (`> 16`).
  - Added multi-unit quantities (`itemQuantities`), required items (`requiredProductIds`), optional per-item budget caps, strict `<` vs inclusive `<=`, custom avoided ingredients, and Lulu UAE retailer search link.
  - **Regression note (documented mathematically):** At `AED 150`, selects the exact same **5 items / AED 108.00 spent**. At `AED 60`, exact search **deliberately improves** over greedy (`2 items / AED 44`) by finding **3 distinct compliant snacks (`rice_cakes 16 + makhana 22 + chickpeas 18 = AED 56.00`, AED 4 left)**.
  - Shared `components/SmartBasketPanel.tsx` mounted directly in `/guardian/agent`, `/championship`, and mobile `GuardianScreen`.
- **Championship UX 2.2.2 (`/championship`)**:
  - 5 scenarios (A–E), including **Scenario D** 4-section separation (`4 eligible candidates found · 3 recommended · 1 additional alternative`, never `4/3`) and **Scenario E** real product label check (`/api/analyze` upload or manual text).
  - `Under AED 21` (`<`) vs `Up to AED 21` (`≤`) quick toggles in Scenario A.
  - `Start Demo`, `Reset Demo`, `Present` mode, and expanded Arabic RTL localization.
- **Submission Package:** 14 structured docs + editable PPTX pitch deck (`docs/submission_2.2.2/`).
