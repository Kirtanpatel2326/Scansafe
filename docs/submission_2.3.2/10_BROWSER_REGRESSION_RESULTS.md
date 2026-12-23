# 10 — Browser Regression Results

## Note on Tooling
Local Playwright binaries (`playwright`) are not installed in this environment; browser-level verification executes via the built-in **Chromium browser subagent** directly against live `https://scansafe.co.in` at `1440×900` and `390×844` (plus automated Node/TS regression suite `scripts/test-v232-championship.ts` covering all deterministic logic across `TEST 01–24`).

*Live `2.3.2` Chromium QA results will be appended immediately upon deployment completion — never pre-filled.*
