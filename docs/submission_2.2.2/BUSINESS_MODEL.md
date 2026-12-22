# Business Model & Fixed Global Pricing — ScanSafe Guardian AI 2.2.2

All pricing is enforced server-side in `lib/plans.ts` (`resolveCanonicalPackPrice`) across pricing UI, checkout, and Razorpay webhook verification. Live billing is currently disabled (`LIVE_PAYMENTS_ENABLED = false`).

## Subscription Tiers (Fixed Regional Pricing — No Exchange-Rate Drift)
| Plan | Billing | Allowance | Guardian Agent | USD | AED | GBP | INR |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Standard** | Monthly | 20 scans | No | \$10 | AED 30 | £8 | ₹49 |
| **Standard** | 6 Months | 120 scans | No | \$55 | AED 180 | £43 | ₹269 |
| **Standard** | Yearly | 240 scans | No | \$110 | AED 360 | £87 | ₹499 |
| **Pro** | Monthly | 40 scans | Included | \$25 | AED 80 | £20 | ₹149 |
| **Pro** | 6 Months | 240 scans | Included | \$140 | AED 460 | £111 | ₹799 |
| **Pro** | Yearly | 480 scans | Included | \$275 | AED 910 | £217 | ₹1,299 |
| **Super** | Monthly | Unlimited | Included | \$50 | AED 170 | £40 | ₹299 |
| **Super** | 6 Months | Unlimited | Included | \$265 | AED 880 | £209 | ₹1,499 |
| **Super** | Yearly | Unlimited | Included | \$500 | AED 1,650 | £395 | ₹2,499 |

## Non-Expiring Lifetime Scan Packs
| Pack | USD | AED | GBP | INR |
| :--- | :--- | :--- | :--- | :--- |
| 10 scans | \$1 | AED 3 | £1 | ₹10 |
| 100 scans | \$9 | AED 30 | £7 | ₹99 |
| 320 scans | \$29 | AED 100 | £23 | ₹299 |
| 1,200 scans | \$99 | AED 330 | £78 | ₹999 |

Public championship demo access (`/championship`) uses isolated synthetic data and never grants unrestricted premium API access.
