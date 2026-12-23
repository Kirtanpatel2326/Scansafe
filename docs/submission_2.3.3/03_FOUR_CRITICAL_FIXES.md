# 03 — Four Critical Fixes (Before vs After)

| Defect | `2.3.2` Before | `2.3.3` After |
| :--- | :--- | :--- |
| **1. Quantity Budget Bypass** | `AED 12` budget, `AED 10` item, press `+` → `qty: 2`, `total: AED 20`, `remaining: AED -8` | `validateBasketQuantityMutation()` rejects increment; `qty: 1`, `total: AED 10`, `remaining: AED 2.00`; `+` disabled with inline explanation: *"Adding another unit would exceed your AED 12.00 budget by AED 8.00. You have AED 2.00 remaining."* |
| **2. Foreign Currency Mislabeling** | Open Prices `EUR 2.67` (*Sherpa, France*) displayed as `AED 2.67` on Excluded cards & prefilled into AED editor | Canonical `formatPriceEvidenceDisplay()` renders **`EUR 2.67`** · *Observed in Chamonix-Mont-Blanc, France · Sherpa · Local AED price unverified*; editor opens **empty** and preserves `EUR 2.67` reference after confirming local `AED` |
| **3. Stale Savings After Removal** | Remove `AED 10` replacement (orig `AED 21`) → `Items: 0`, `Total: AED 0`, `Savings: AED 11` | `CURRENT_BASKET_SAVINGS` computes ONLY from active basket lines → **`Items: 0`, `Total: AED 0.00`, `Current Verified Savings: AED 0.00`**; audit history shown separately as inactive; chained `21 → 15 → 10` equals **`AED 11`** (no double-count) |
| **4. Blind Rescue Activation** | `chocolate biscuit` at `AED 1` (0 restrictions): `5` foreign `EUR` items, `0` local `AED` prices → `rescueActivated: false` | Open Prices runs BEFORE Rescue decision; `classifyCanonicalEligibility()` flags `0/3` `ELIGIBLE` → **`rescueActivated: true`** automatically with honest computed summary |
