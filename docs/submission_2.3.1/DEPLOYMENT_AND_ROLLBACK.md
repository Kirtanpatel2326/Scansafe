# Deployment & Rollback Guide — ScanSafe Guardian AI 2.3.1

- **Git Repository**: `https://github.com/Kirtanpatel2326/Scansafe` (`main`)
- **Pre-`2.3.1` Checkpoint Tag**: `pre-v231-checkpoint` (`aa27599`, `2.3.0`)
- **Prior Verified Rollback Deployment (`2.2.2`)**: `dpl_GoCMA4i388KHbrbBMCCWWB5eY4YF` (`4afabbb`)
- **Previous `2.3.0` Production Deployment**: `dpl_ECHxbNzDbEE1rwPjKpDs9GJ47KqW` (`aa27599`)

## Rollback Steps (Zero Data Loss)
1. Vercel Dashboard / CLI: promote `dpl_ECHxbNzDbEE1rwPjKpDs9GJ47KqW` (or `dpl_GoCMA4i388KHbrbBMCCWWB5eY4YF`) to production — instant atomic rollback with zero schema migrations required.
2. Git (non-destructive): `git revert <2.3.1-commit-sha> && git push origin main`.
3. Never force-push `main` or modify production Supabase tables during rollback.
