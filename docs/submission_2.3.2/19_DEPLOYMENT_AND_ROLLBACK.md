# 19 — Deployment & Rollback (`2.3.2`)

- **Pre-`2.3.2` Checkpoint Tag**: `pre-v232-checkpoint` (`ebcb4cb`, `2.3.1`)
- **Rollback Deployments**:
  - `2.3.1`: `dpl_DCan1Qs9RpUFVeN1XNe3XwCyHNZ2` (`ebcb4cb`)
  - `2.3.0`: `dpl_ECHxbNzDbEE1rwPjKpDs9GJ47KqW` (`aa27599`)
  - `2.2.2`: `dpl_GoCMA4i388KHbrbBMCCWWB5eY4YF` (`4afabbb`)
- **Rollback Procedure**: Promote any prior Vercel deployment atomically (zero destructive DB migrations in `2.3.2`).
