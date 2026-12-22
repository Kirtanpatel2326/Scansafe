# Judge Quick Start — ScanSafe Guardian AI 2.2.2

No login, payment, or API key is required to test `/championship`.

1. **Open `/championship`** (local: `http://localhost:3002/championship`; production target: `https://scansafe.co.in/championship` — verify live status in `DEPLOYMENT_GUIDE_2.2.2.md`).
2. **Click `Start Demo`** → jumps to **Scenario A (Dubai Chocolate Challenge)**:
   - Active rules: `Avoid eggs`, `Avoid peanuts`, currency `AED`.
   - `Up to AED 50`: Shortlist = **A** | Excluded = **B, C, D** | Needs Review = **E, F**.
   - `Up to AED 65`: Shortlist = **A, D**.
   - `Up to AED 19`: Shortlist = **None** (Approve disabled).
   - `Under AED 21` (`<`): Product A (`AED 21`) **Excluded**.
   - `Up to AED 21` (`≤`): Product A (`AED 21`) **Candidate**.
   - **Approval non-revival test:** Approve at `Up to AED 50` → change to `Up to AED 65` → `Up to AED 19` → back to `Up to AED 50`. Previous approval stays invalidated; fresh click required.
3. **Click `B — Smart Basket`** → test shared `SmartBasketPanel` (`EXACT_BOUNDED_SEARCH`):
   - `Up to AED 150`: **5 items, AED 108.00 spent (AED 42.00 remaining)**.
   - `Up to AED 60`: **3 items, AED 56.00 spent (AED 4.00 remaining)** (exact search improves over greedy 2-item/AED 44).
   - Adjust item quantities (`-`/`+`), toggle `Required`, switch `Family (4)` vs `Individual (1)`, or toggle `No Palm Oil`.
4. **Click `C — Missing Evidence`** → front-only photo returns `needs_review`; attach back panel + price to re-verify deterministically.
5. **Click `D — Replanning`** → click `Up to AED 80`:
   - Banner reads: **`4 eligible candidates found · 3 recommended · 1 additional alternative`**.
   - Four separated sections: Recommended (3), Additional Alternatives (1), Excluded, Needs More Evidence.
6. **Click `E — Real Product Scan`** → upload a label photo (signed-in OCR via `/api/analyze`) or paste real label text verbatim for instant deterministic evaluation.
7. **Toggle `العربية (RTL)`** → full RTL layout and Arabic localization across all 5 scenarios.
8. **Click `Present`** for screen-recording mode, or **`Reset Demo`** to clear approvals and restore initial state.
