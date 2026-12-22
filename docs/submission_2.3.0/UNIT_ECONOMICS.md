# Transparent Unit Economics Model (Illustrative Assumptions) — ScanSafe Guardian AI 2.3.0

> **Disclosure:** All revenue, conversion, and gross-margin figures below are **editable hypothetical assumptions**, NOT measured actuals. Live payments are disabled (`LIVE_PAYMENTS_ENABLED = false`).

## Approved Fixed Regional Monthly Pricing (`lib/plans.ts`)
- **Standard:** AED 30 / \$10 / £8 / ₹49 (20 scans/mo, no Guardian Agent)
- **Pro:** AED 80 / \$25 / £20 / ₹149 (40 scans/mo, Guardian Agent included)
- **Super:** AED 170 / \$50 / £40 / ₹299 (Unlimited scans & Guardian Agent)

## Editable Cost Assumptions (Per Scan / Per Active User)
| Assumption | Conservative Estimate | Note |
| :--- | :--- | :--- |
| Cloud OCR / Vision LLM per image scan | ~\$0.002–\$0.015 (unmeasured in prod) | Varies by image size & Gemini model tier |
| Open Food Facts lookup | \$0.00 (rate-limited public API) | Requires attribution & fair use |
| Hosting / DB (Supabase + Vercel baseline) | Fixed tier until scale | Scales with MAU |
| Illustrative Pro AED 80 margin (40 scans × \$0.015) | ~\$21.20 before payment fees & infra | **Hypothetical only** — validate via pilot |

## Voluntary Pricing Research Questions (for Household Pilot)
1. Would you prefer a free capped scanner (e.g., 5 scans/mo) or a low introductory pack (AED 3 / 10 scans)?
2. At what monthly AED price would your household subscribe to Guardian Family Smart Basket + Smart Swap?
3. What single feature matters most: allergen safety, religious rules, Arabic OCR, or budget optimization?
