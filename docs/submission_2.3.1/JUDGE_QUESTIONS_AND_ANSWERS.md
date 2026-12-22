# Judge Q&A — ScanSafe Guardian AI 2.3.1

**Q: Does ScanSafe fabricate live supermarket prices?**  
No. Live search queries **Open Food Facts** and the documented **Open Prices** ledger (`prices.openfoodfacts.org`). Historical observations are tagged `HISTORICAL_PRICE` with store and date; missing prices stay `PRICE_MISSING` until confirmed inline by the shopper.

**Q: How do you prevent an LLM from approving an allergenic product?**  
LLMs only assist extraction and planning. Final eligibility (`EXCLUDED`, `NEEDS_REVIEW`, `candidate`) is enforced by deterministic code checking English, French, and Arabic aliases, precautionary statements, negative marketing claims, currency, and minor-unit budgets.

**Q: What happens if a live provider fails or returns empty?**  
Zero synthetic data is ever substituted in `LIVE MODE`. Guardian degrades cleanly with transparent diagnostics; `GUIDED DEMO` and `OFFLINE DEMO` are strictly separated modes.

**Q: How do you prevent double-charging or duplicate basket swaps?**  
Approval snapshots bind to `evidenceVersions`, budget, operator, constraints, and shortlist; basket mutations require unique `opId`s guarded by `processedOpIds` so double-clicking Approve mutates strictly once.

**Q: What is the biggest real-world gap remaining?**  
Commercial real-time UAE retailer inventory/price feeds (requiring partner API keys) and a human-reviewed 50-product ground-truth photo study + Dubai household pilot. Both are honestly disclosed rather than simulated.
