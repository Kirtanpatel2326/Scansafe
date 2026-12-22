# Deployment Guide — ScanSafe Guardian AI 2.2.2

## Root Cause of Production `https://scansafe.co.in/championship` HTTP 404
Inspection confirmed:
1. Local `.next` build **includes** `/championship` (`.next/server/app/championship.html`), and `http://localhost:3002/championship` serves HTTP `200` with zero auth redirects in `proxy.ts` or `next.config.ts`.
2. GitHub `origin/main` is still at commit **`a14bbe1`** (`Improve Guardian catalog search, price handling, and query cleanup`), which **predates** `app/championship/page.tsx` and the entire v2.2 / v2.2.1 / v2.2.2 upgrade.
3. Because Vercel (`prj_7DsbaBGSz0FdkOIXBK9NwwixQ7fw` / `scansafe-o31d`) deploys from `origin/main`, live `https://scansafe.co.in/championship` returns HTTP `404` while `/` and `/guardian/agent` return HTTP `200`.

## Exact Steps to Deploy Live (Owner Action Required)
In the current agent session, `gh auth status` reports the GitHub keyring token is **invalid**, and `vercel` CLI is **not installed globally**.

1. **Authenticate & Push from your terminal (preferred Vercel Git deployment):**
   ```bash
   cd /Users/kirtanpatel/scansafe
   git status
   git add -A
   git commit -m "Release ScanSafe Guardian AI 2.2.2 (Dubai Championship Final)"
   git push origin main   # or push feat/scansafe-2.1 and merge PR into main
   ```
   *(If prompted for GitHub auth, run `gh auth login -h github.com` first.)*
2. **Or deploy directly via Vercel CLI:**
   ```bash
   npm i -g vercel
   vercel login
   cd /Users/kirtanpatel/scansafe
   vercel --prod
   ```
3. **Verify live URLs immediately after deploy:**
   ```bash
   curl -s https://scansafe.co.in/api/version
   curl -s -o /dev/null -w "%{http_code}\n" https://scansafe.co.in/championship
   curl -s -o /dev/null -w "%{http_code}\n" https://scansafe.co.in/championship/
   curl -s -o /dev/null -w "%{http_code}\n" https://scansafe.co.in/guardian/agent
   ```
   Confirm `/api/version` reports `"version":"2.2.2"` and `/championship` renders the interactive 5-scenario demo without login.
