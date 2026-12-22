# Judges Q&A Preparation — ScanSafe Guardian AI 2.2.2

**Q: Why is Guardian an AI agent rather than a static filter or wrapper?**  
A: Guardian decomposes natural-language goals, selects authorized catalog adapters, evaluates retrieved evidence, detects post-verification shortfalls (`INSUFFICIENT_CANDIDATES`), triggers bounded replanning to secondary sources without relaxing rules, optimizes multi-member baskets, and gates persistence behind snapshot-bound human approval.

**Q: How do you prevent LLM hallucinations from causing an allergen mistake?**  
A: The LLM never makes final eligibility decisions. Deterministic code (`verifier.ts`) inspects ingredients, aliases, precautionary cross-contact warnings, incomplete labels, and minor-unit budgets. Missing evidence fails closed into `needs_review`.

**Q: Why did Smart Basket change from AED 44 to AED 56 at the AED 60 budget?**  
A: In v2.2.2, we replaced the greedy quantity-one selector with `EXACT_BOUNDED_SEARCH` (branch-and-bound for `<= 16` candidates). At AED 150, both choose the same 5 items totaling AED 108. At AED 60, greedy picked 2 items (`rice_cakes 16 + oats 28 = 44`), while exact search proves 3 distinct snacks fit (`rice_cakes 16 + makhana 22 + chickpeas 18 = 56`, AED 4 left).

**Q: Are the retailer links live inventory integrations?**  
A: No. Until authorized retailer API credentials are provided, ScanSafe labels links honestly as retailer search links (Carrefour UAE, Lulu UAE, Noon UAE, Amazon.ae) and never fabricates live stock or delivery estimates.

**Q: Do you claim medical safety or Halal certification?**  
A: Never. ScanSafe flags conflicts found in available label text, highlights uncertainty and missing panels, differentiates `"contains"` from `"may contain"`, and advises inspecting physical packaging. Religious dietary claims require authenticated evidence.

**Q: What happens if a user approves a shortlist and changes the budget back later?**  
A: Approvals bind to an immutable snapshot hash (`goal`, `budget`, `budgetOperator`, `budgetScope`, `currency`, `constraints`, `quantities`, `shortlist`, `totalMinor`, expiry). Any material change clears `activeApproval` immediately; returning to the old value (`50 → 65 → 19 → 50`) never revives it.

**Q: What is currently NOT finished for full commercial launch?**  
A: Real-world customer pilot metrics (protocol prepared, execution pending), live Razorpay payments (`LIVE_PAYMENTS_ENABLED = false`), live disposable Supabase staging DB tests, authorized UAE retailer feeds, and signed native App Store / Play Store binaries.
