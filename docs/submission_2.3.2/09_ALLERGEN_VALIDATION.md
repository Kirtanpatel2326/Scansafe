# 09 — Allergen Validation

Deterministic verifier (`lib/guardian-agent/orchestrator/verifier.ts`):
- 15 standard allergen classes + `jain`, `swaminarayan`, `halal`.
- English, French (`œufs`, `lait`, `lactosérum`, `arachides`, `Peut contenir`), and Arabic (`بيض`, `فول سوداني`, `حليب`, `جلوتين`, `صويا`, `سمسم`, `لوز`, `مكسرات`) Unicode-aware aliases.
- Precautionary clauses separated from direct ingredient scans (`MAY_CONTAIN` vs `CONTAINS`).
- Negative marketing claims (`eggless`, `no added egg`, `egg-free`, `free from X`) remain `CONFLICTING` / `needs_review` — never silently approved as allergen-free.
- `validateFinalApprovalGate()` re-runs deterministic allergen checks immediately before every basket mutation.
