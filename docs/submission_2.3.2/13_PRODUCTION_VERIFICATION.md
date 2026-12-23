# 13 — Production Verification (`ScanSafe Guardian AI 2.3.2`)

- **Production Domain**: `https://scansafe.co.in`
- **Production Deployment ID**: `dpl_3n9oYvzvbFKCX9G51gjhXecTXC3h`
- **Deployment URL**: `https://scansafe-o31d-ooydbragw-kirtanpatel2326s-projects.vercel.app`
- **Status**: `● Ready` (Production)
- **Git Commit**: `d91105035e22ac041823900836dc293206e4e697` (`main`, rebased cleanly onto `7aee506`)
- **Rollback Targets**: `dpl_DCan1Qs9RpUFVeN1XNe3XwCyHNZ2` (`2.3.1`), `dpl_ECHxbNzDbEE1rwPjKpDs9GJ47KqW` (`2.3.0`), `dpl_GoCMA4i388KHbrbBMCCWWB5eY4YF` (`2.2.2`)

## Live HTTP Verification (`curl`)
| Endpoint | HTTP | Result |
| :--- | :---: | :--- |
| `https://scansafe.co.in` | `200` | Black/emerald homepage preserved |
| `https://scansafe.co.in/championship` | `200` | Public signed-out Championship Proof (`v2.3.2`) |
| `https://scansafe.co.in/guardian` | `200` | Guardian Evidence Auditor |
| `https://scansafe.co.in/guardian/agent` | `200` | Autonomous Agent + Smart Basket + Smart Swap `v2.3.2` |
| `https://scansafe.co.in/pitch` | `200` | 12-slide interactive pitch |
| `https://scansafe.co.in/api/version` | `200` | `{"app":"ScanSafe Guardian AI","version":"2.3.2","releaseName":"ScanSafe Guardian AI 2.3.2 — Dubai Championship Final Edition","releaseDate":"2026-12-23","status":"ok",...}` |
| `/api/guardian/public-search?q=chocolate+biscuit&currency=AED&constraints=egg,peanut,milk&maxBudget=12&rescue=1` | `200` | `rescueActivated: true`, `passes: [1, 2, 3, 5]`, `totalRaw: 25`, `openPricesMatched: 6/15`, `events: 5`, `Budget cap: AED 12` |

## Independent Browser QA Summary
See [10_BROWSER_REGRESSION_RESULTS.md](./10_BROWSER_REGRESSION_RESULTS.md) — **100% PASS** (`0` console/JS/CSP errors).
