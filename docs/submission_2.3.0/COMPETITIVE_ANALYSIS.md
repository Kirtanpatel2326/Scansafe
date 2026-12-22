# Competitive Analysis — ScanSafe Guardian AI 2.3.0

**Compiled:** 2026-12-22 (based on publicly documented product pages & listings as of Dec 2026; unconfirmed capabilities marked `Unverified`).

| Capability | ScanSafe Guardian AI 2.3.0 | Yuka | Fig (Food Is Good) | Spoonful | Open Food Facts |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Primary focus | Autonomous safety, budget & swap agent | General health & additive score (0–100) | Custom diets & multi-allergen profiles | IBS / Low FODMAP & core allergens | Open-source food transparency DB |
| Barcode / ingredient analysis | Yes (OCR + manual + OFF lookup) | Yes | Yes | Yes | Yes (crowdsourced) |
| Personal / household multi-member profiles | Yes (Family Guardian) | Limited (basic premium filters) | Yes (Multiple Figs) | Unverified | No |
| Cultural / religious rules (Jain / Swaminarayan / Halal verification) | Yes (configurable, fail-closed) | Unverified | Unverified | Unverified | Limited tags (crowdsourced) |
| Strict minor-unit budget & currency rules (AED/USD/INR/GBP) | Yes (`<` vs `≤`, Arabic `١٢٫٥٠`) | No | No | No | No |
| Autonomous shortfall replanning (`Pass 1 → Pass 2`) | Yes | No | No | No | No |
| Multi-quantity exact bounded Smart Basket | Yes (`EXACT_BOUNDED_SEARCH`) | No | No | No | No |
| Scan-to-Smart-Swap with price/unit deltas | Yes (`SmartSwapPanel`) | Basic healthier swaps | Unverified | Unverified | No |
| Snapshot-bound approval gate | Yes (expiring, non-reviving) | No | No | No | No |
| Arabic RTL + bilingual UI | Yes (English + Arabic RTL) | Unverified | Unverified | Unverified | Partial community data |
| Pricing (public) | Free demo; plans AED 30/80/170 | Free; ~$10–$20/yr | Free (5 scans/mo); ~$5.99/mo or ~$40–$50/yr | Free (5 scans/mo); $4.99/mo or $29.99/yr | Free (donation-backed) |

## Sources (accessed 2026-12-22)
- Yuka: https://yuka.io/en/
- Fig: Google Play / Fig+ public listings (`Food Is Good`)
- Spoonful: https://spoonfulapp.com/
- Open Food Facts: https://world.openfoodfacts.org/

## Honest Positioning
ScanSafe does **not** compete with Yuka on brand reach or with Fig on its 2,800+ clinical diet catalog (nor with Open Food Facts' 4M+ crowdsourced records — in fact ScanSafe uses Open Food Facts as an authorized public source!). ScanSafe differentiates on combining **deterministic allergen/religious fail-closed verification + autonomous replanning + strict minor-unit multi-currency budgets + exact household basket optimization + Arabic RTL**.
