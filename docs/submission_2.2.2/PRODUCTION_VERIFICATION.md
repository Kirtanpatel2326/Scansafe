# Production Verification Report — ScanSafe Guardian AI 2.2.2

**Verified At:** 2026-12-22 (IST)  
**Domain:** `https://scansafe.co.in`  
**Vercel Project:** `kirtanpatel2326s-projects/scansafe-o31d` (`prj_7DsbaBGSz0FdkOIXBK9NwwixQ7fw`)  
**Deployment ID:** `dpl_c3q8EuWgiREgbW3fkBzDgznMtdYx`  
**Deployment URL:** `https://scansafe-o31d-mao4q3brf-kirtanpatel2326s-projects.vercel.app`  
**GitHub Commit:** `6e2bb68519c37e61d4d88fe490ab14bd669ff59b` (`main`)  
**Rollback Target:** `https://scansafe-o31d-661uc6oka-kirtanpatel2326s-projects.vercel.app`

## Live Route Verification Table
| URL | HTTP Status | Expected Content | Browser Test | Result |
| :--- | :---: | :--- | :--- | :---: |
| `https://scansafe.co.in` | `200` | Homepage + `Guardian AI 2.2.2` navbar | Verified signed-out | **PASS** |
| `https://scansafe.co.in/championship` | `200` | Interactive 5-scenario demo, no login | Scenarios A–E, RTL, `390×844` | **PASS** |
| `https://scansafe.co.in/championship/` | `200` | Same championship app | External `curl -L` | **PASS** |
| `https://scansafe.co.in/guardian` | `200` | Guardian app | External `curl` | **PASS** |
| `https://scansafe.co.in/guardian/agent` | `200` | `v2.2.2` hero + `Smart Basket v2.2.2` tab | Verified signed-out | **PASS** |
| `https://scansafe.co.in/api/version` | `200` | JSON `version: "2.2.2", status: "ok"` | External `curl` | **PASS** |
| `https://scansafe.co.in/pricing` | `200` | Fixed regional plans (`₹49/₹149/₹299`) | Verified signed-out | **PASS** |

## Live Browser Observations
- **Scenario A:** `AED 50 → A`, `Under AED 21 → None`, `Up to AED 21 → A`, `50 → Approve → 65 → 19 → 50` stays invalidated.
- **Scenario B:** `AED 150 → AED 108.00 (5 items)`, `AED 60 → AED 56.00 (3 items)`, `Exact Bounded Search (Optimal)`, Arabic summary verified.
- **Scenario C:** Front-only → `needs review (85%)`, Back panel attached → `candidate (15%)`.
- **Scenario D (`AED 80`):** `4 eligible candidates found · 3 recommended · 1 additional alternative` (separated sections, no `4/3`).
- **Scenario E Price Carryover:** Product A (`AED 21`) → `Clear Product` → Product B (no price) → **`PRICE_MISSING` / `needs review`** and `Currency unverified`.
- **Console / Network:** `0` JS console errors; signed-out `POST /api/track` returned `HTTP 401` (expected auth-protected analytics endpoint).
