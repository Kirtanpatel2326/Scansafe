# 10 — Browser Regression Results (`2.3.2`)

Executed signed-out against live production **`https://scansafe.co.in`** via built-in Chromium subagent (`1440×900` & `390×844`) — **`0` Console / JS / CSP Errors**. *(Note: local Playwright CLI is not installed in this environment.)*

| Check | Status | Exact Verified Production Result |
| :--- | :---: | :--- |
| P0 Critical (`AED 12 + egg, peanut, milk` → *Biscuit lait chocolat* `AED 14`) | **PASS** | Budget stayed **`12`**, **`milk` stayed enabled**, *Audit chocolate biscuit* stayed original, *Biscuit lait chocolat* (`AED 14.00`) stayed in **`Excluded (10)`** (`milk: lait, milk: beurre`), `Approve & Update Basket` **disabled**, Scenario G **`Items: 0 · Remaining: AED 12.00`** |
| Guardian Rescue Mode (`LIVE MODE`) | **PASS** | Activated automatically (`passes [1, 2, 3, 5]`), `15` unique real products, `6` Open Prices matched, zero rules relaxed |
| Judge Structured Evidence Log | **PASS** | Real timings: `P1 EXACT_CATEGORY_SEARCH (671ms)`, `P2 RESCUE_ACTIVATED (0ms)`, `P2 SEMANTIC_SYNONYM_SEARCH (512ms)`, `P3 ALTERNATIVE_BRAND_SEARCH (1922ms)`, `P5 PRICE_LEDGER_ENRICHMENT (313ms)` |
| Cross-Currency Unit-Price Delta Fix (`3017620422003`) | **PASS** | *Nutella* `EUR 3.80 · 400 g e · CURRENCY_MISMATCH`, real `64×64` photo (`0` CSP errors), **`hasBogusDelta: false`** |
| Non-Default Decimal Budget (`AED 17.50`) & Reload | **PASS** | Persisted `Budget: AED 17.50 · Remaining: AED 17.50` across E → F → G and after `page.reload()` |
| Empty Restrictions | **PASS** | `Avoiding: None` persisted across E → F → G with zero silent default injection |
| Arabic RTL & `Reset Demo` | **PASS** | `dir="rtl"` preserved `17.50` & empty rules; `Reset Demo` restored `Avoiding: None · Budget: Unset · Rev #1` |
| Mobile `390×844` Layout | **PASS** | `wheelDeltaX: 0`, `overflows: []` |
| `/`, `/pricing`, `/pitch`, `/guardian/agent` | **PASS** | Black/emerald intact, INR `₹49 / ₹149 / ₹299`, 12 pitch slides, `v2.3.2` tabs, `0` JS/CSP errors |

Screenshot evidence: `browser_evidence/f3e8b47b-921d-4679-a382-2bc103116959/final_step_55.png`
