# Production Verification Report — ScanSafe Guardian AI 2.3.0

- **Live Domain**: `https://scansafe.co.in`
- **Production Deployment ID**: `dpl_ECHxbNzDbEE1rwPjKpDs9GJ47KqW`
- **Deployment URL**: `https://scansafe-o31d-98kbw6wsv-kirtanpatel2326s-projects.vercel.app`
- **Status**: `● Ready` (Production, build duration `1m 8s`, created `2026-12-22 18:47:59 IST`)
- **Source Commit**: `aa27599f3aa71bad3c478a97bae6ae9aff796303` (`main`)
- **Rollback Target**: `dpl_GoCMA4i388KHbrbBMCCWWB5eY4YF` (`4afabbb`, live `2.2.2` restored black/emerald design)

## Live HTTP Verification (`curl`)
| Endpoint | HTTP | Verified Body / Notes |
| :--- | :---: | :--- |
| `https://scansafe.co.in` | `200` | Restored black/emerald homepage |
| `https://scansafe.co.in/championship` | `200` | Public signed-out Championship Proof (`2.3.0`) |
| `https://scansafe.co.in/championship/` | `200` | Trailing slash route resolves cleanly |
| `https://scansafe.co.in/guardian` | `200` | Guardian Evidence Auditor |
| `https://scansafe.co.in/guardian/agent` | `200` | Autonomous Agent + Smart Basket + Smart Swap |
| `https://scansafe.co.in/api/version` | `200` | `{"app":"ScanSafe Guardian AI","version":"2.3.0","releaseName":"ScanSafe Guardian AI 2.3.0 — Dubai Championship Edition","releaseDate":"2026-12-22","status":"ok","routes":{"championship":"/championship","guardian":"/guardian","guardianAgent":"/guardian/agent"}}` |
| `https://scansafe.co.in/api/guardian/public-search?q=chocolate+biscuit&currency=AED` | `200` | `ok: true`, `totalRaw: 5`, `duplicatesRemoved: 0`, `sourcesConsulted: ["internal_reviewed_catalog", "open_food_facts_public"]`, real Open Food Facts data (e.g., `off_3229820100234`, `Bjorg Fourrés Chocolat Noir`), zero synthetic fallback |

## Independent Signed-Out Browser QA (Chromium, `1440×900` & `390×844`)
- **Console / JS Errors**: `0` across `/`, `/pricing`, `/championship`, `/guardian/agent`.
- **Homepage `/` & `/pricing`**: **PASS** — Black/emerald design preserved, `/logo_icon.jpg` loaded (`28×28`), fixed INR plans `₹49 / ₹149 / ₹299` displayed cleanly (`POST /api/track -> HTTP 401` twice when signed out, expected unauthenticated response).
- **Championship `/championship`**: **PASS**
  - Exact version text `SCANSAFE v2.3.0`, `v2.3.0 RELEASE` badge, footer `ScanSafe Guardian AI 2.3.0`.
  - Real `QRCodeSVG` (`56×56`) rendered in `JUDGE QR` block.
  - **Scenario A**: `Up to AED 50` → Shortlist `A`, Excluded `B, C, D`, Needs Review `E, F`; strict `< AED 21` excludes `A`, inclusive `<= AED 21` keeps `A`, `<= AED 65` removes `OVER_BUDGET` on `D`.
  - **Scenario B (`Smart Basket 2.3.0`)**: `Up to AED 150` → `5` items totaling `AED 108.00` (`AED 42.00` left).
  - **Scenario C (`Missing Evidence`)**: `UNKNOWN` allergen, `PRICE_MISSING`, `85%` uncertainty.
  - **Scenario D (`Replanning`)**: `Up to AED 50` → `3/3`; `Up to AED 80` → `4` eligible, `3` recommended + `1` additional alternative (`S1-4 AED 75`).
  - **Scenario E (Price Isolation)**: `Product A AED 21` → `WITHIN_BUDGET` (no misleading `PRICE_MISSING` banner) → `Clear Product` → `Product B` with no price → `PRICE_MISSING` (no carryover).
  - **Scenario F (`Smart Swap 2.3.0`)**: Guided Demo clearly marked `SYNTHETIC_DEMONSTRATION_PRODUCT` (`3` recommended + `1` alternative + retailer search links). Live Catalog Search returned 5 real Open Food Facts records (`4` Research Leads `PRICE_MISSING`, `1` excluded for `egg: eggs`, `0` recommended swaps — zero synthetic fallback).
  - **Scenario G (`Dubai Family Mission`)**: `Final Basket: 3 / 3` (`AED 14 + 16 + 19 = AED 49.00 <= AED 100`).
  - **Arabic RTL & Reset Demo**: `dir="rtl"` toggled cleanly with Arabic copy; reset restored Scenario A.
- **Mobile `390×844` Overflow Check**: **PASS** — `html/body/main` width `390px`, `minLeft=0`, `maxRight=390`, `overflowOffenders=[]`, horizontal scroll delta `0`.
- **Guardian Agent `/guardian/agent`**: **PASS** — `ScanSafe Guardian AI · v2.3.0` badge, tabs `Autonomous Agent`, `Smart Basket v2.3.0`, `Smart Swap v2.3.0`; `Smart Swap v2.3.0` renders cleanly with `0` console errors.
- **Screenshot Evidence**: Saved under artifacts `browser_evidence/391e2fdd-172c-4bb8-b0a8-9171b8755220/final_step_26.png`.

## Note Observed During Live Search
On crowdsourced Open Food Facts item `off_3229820100234` (`Fourrés Chocolat Noir`), the French ingredient list includes `Peut contenir ... des œufs` while the structured English allergen tags omitted `eggs` — reinforcing why ScanSafe tags public records `REQUIRES_LABEL_VERIFICATION` and advises checking physical packaging.
