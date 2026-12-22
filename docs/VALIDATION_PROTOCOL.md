# ScanSafe Guardian AI 2.2.1 — Real-World Validation Protocol

> **Status: PENDING.** Zero fabricated participant results, testimonials, traction, or partnerships are reported.

## Target Cohort & Scope
- **Participants:** 20 genuine household shoppers (India & UAE/Dubai diaspora preferred)
- **Products:** 100 real packaged-food labels (including bilingual English/Arabic & FSSAI Indian labels)
- **UAE Market Subset:** 20 retail products sourced in Dubai with verified shelf prices in `AED`
- **Household Profiles:** Single-allergen, multi-allergen, Vegan/Vegetarian, Halal, Swaminarayan, and Strict Jain combinations

## Recorded Metrics (Anonymized CSV Export Schema)
`participant_id,task_id,mode,currency,manual_seconds,guardian_seconds,products_reviewed,restrictions_caught,false_positives,false_negatives,missing_evidence_flagged,comprehension_score_1_5,satisfaction_1_5,would_reuse,verified_savings_minor_units,notes`

## Procedure
1. Obtain informed consent (no personal health records or real names stored in exported CSV).
2. Compare **Manual Shopping** vs **Guardian-Assisted** on identical label sets (counterbalanced order).
3. Record exact time to decision, warning comprehension, missed conflicts, and missing-evidence recognition.
4. Keep synthetic benchmark results (`scripts/test-dubai-v22-championship.ts`, `scripts/test-v221-release-candidate.ts`) strictly separate from real participant CSV data.
