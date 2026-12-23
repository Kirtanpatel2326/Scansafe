# 04 — Basket Budget Validation (`2.3.3`)

- Shared validator: `validateBasketQuantityMutation()` in `packages/shared/analysis/shopping-session.ts`.
- Uses integer minor currency units (`toMinorCurrencyUnits`) for exact arithmetic (`AED 17.50 = 2 × AED 8.75`, `AED 19.99 < 2 × AED 10.00`, `AED 20.00 = 2 × AED 10.00`).
- Rejects negative, fractional, invalid, and `>20` quantities.
- Preserves unset (`null`) budgets without inventing artificial defaults.
- When user deliberately reduces budget below an existing basket, never deletes items silently — surfaces exact `overBudgetBy` warning banner (`remainingBudget` stays negative honestly rather than clamping to zero).
