# ScanSafe Guardian AI 2.2.1 — Judge Q&A

**Q: Why not just ask ChatGPT/Gemini whether a chocolate bar is safe for my family?**  
A: General LLMs hallucinate ingredients, confuse `"may contain peanuts"` with safe, guess nutrition from front-only photos, and silently mix INR/AED prices. ScanSafe uses bounded LLM planning only for query decomposition and relies on **deterministic, fail-closed code** for allergens, ambiguous FSSAI/GCC additives (`INS 631`, `Spices & Condiments`, `INS 471`), integer minor-unit budgets, and currency verification.

**Q: What happens when a price is missing or in the wrong currency?**  
A: It is NEVER shortlisted under a budget constraint and NEVER silently converted or relabeled. Missing price returns `PRICE_MISSING` (`needs_review`); missing currency returns `CURRENCY_UNVERIFIED` (`needs_review`); `INR 10` under an `AED 50` request returns `CURRENCY_MISMATCH` (`needs_review`).

**Q: How does autonomous replanning work without relaxing safety?**  
A: After every tool execution, Guardian verifies candidates **first** and counts actual eligible `candidate` items (not raw fetched records). If verified count falls short of the target quantity (e.g., 1/3 chocolates), it queries remaining authorized sources without ever weakening dietary restrictions or raising the budget.

**Q: Can an approval for AED 50 accidentally save an empty shortlist at AED 19?**  
A: No. `lib/guardian-agent/approval.ts` binds every approval to an immutable snapshot hash (`userId`, `runId`, `productIds`, `constraints`, `budget`, `currency`, `shortlist`). Any change invalidates prior approval immediately, and empty shortlists cannot be approved.

**Q: Are the Dubai demo products real retailer listings?**  
A: No. `/championship` clearly labels synthetic fixtures as `SYNTHETIC_FIXTURE` running through the live deterministic engine. Live Open Food Facts lookups and retailer search links are explicitly labeled as crowdsourced/search-only — never fake partnerships or live stock guarantees.

**Q: How are user privacy and subscription pricing protected?**  
A: All private records are isolated by Supabase Row Level Security (`13/13` simulated RLS & concurrency checks), sensitive credentials stay server-side, and checkout resolves exact server-authoritative `FIXED_REGIONAL_PRICES` (`USD`, `AED`, `INR`, `GBP`) in integer minor units.
