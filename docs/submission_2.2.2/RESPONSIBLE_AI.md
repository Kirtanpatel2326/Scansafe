# Responsible AI Policy — ScanSafe Guardian AI 2.2.2

1. **Deterministic Safety Authority:** AI language models interpret natural-language goals and summarize results; deterministic code alone makes hard restriction, currency, budget, and approval decisions.
2. **Fail-Closed Uncertainty:** Missing ingredients, blurry/front-only labels, unknown prices, unverified currencies, or mismatched currencies always return `needs_review` — never silently defaulted to safe or INR.
3. **Allergen Statement Fidelity:** `"Contains"` (confirmed conflict), `"May contain"` (precautionary cross-contact), and `"No conflict found in available text"` are kept strictly separate.
4. **No Medical or Certification Guarantees:** ScanSafe never diagnoses conditions, guarantees allergen-free status, or asserts Halal/vegan/Jain certification without authenticated supporting evidence.
5. **Prompt-Injection Defense:** Scanned label text, OCR output, and external catalog fields are treated strictly as untrusted data, never executable agent instructions.
6. **Human-in-the-Loop Persistence:** Saving shortlists/baskets requires affirmative, snapshot-bound, expiring approval. Empty shortlists cannot be approved or persisted.
7. **Transparent Data Provenance:** Every record displays its source type (`USER_UPLOADED_LABEL`, `OPEN_FOOD_FACTS_PUBLIC`, `SYNTHETIC_BENCHMARK_FIXTURE`, etc.), never presenting synthetic demos as real products.
8. **User Privacy & Isolation:** Supabase Row-Level Security isolates authenticated users; mobile offline storage namespaces per account ID; guest mode never accesses authenticated data.
