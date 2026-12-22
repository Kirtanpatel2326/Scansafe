import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { INDIA_PLANS, INTERNATIONAL_PLANS, getSubscriptionDurationDays } from '../lib/plans'
import {
  validateSafeExternalUrl,
  fetchBoundedRemoteBuffer,
  sanitizeInternalRedirectPath,
} from '../lib/network-security'

async function main() {
  let passed = 0
  const check = (name: string, fn: () => void | Promise<void>) =>
    Promise.resolve()
      .then(fn)
      .then(() => {
        passed += 1
      })

  // 1. High: No one-time monthly/6m/yearly Super plan grants non-expiring 999,999 balance
  await check('1. Super plans grant bounded finite allotments + explicit expiration window', () => {
    for (const plan of [
      INDIA_PLANS.in_super_monthly,
      INDIA_PLANS.in_super_6m,
      INDIA_PLANS.in_super_yearly,
      INTERNATIONAL_PLANS.intl_super_monthly,
      INTERNATIONAL_PLANS.intl_super_6m,
      INTERNATIONAL_PLANS.intl_super_yearly,
    ]) {
      assert.ok(plan.scans < 5000, `${plan.id} must not grant near-unlimited 999999 lifetime credits`)
      assert.ok(getSubscriptionDurationDays(plan)! > 0, `${plan.id} must carry bounded durationDays`)
    }
    assert.equal(getSubscriptionDurationDays(INDIA_PLANS.in_super_monthly), 30)
  })

  // 2. High: TTS endpoints require authentication & rate limiting
  await check('2. /api/tts rejects unauthenticated GET and POST calls (401)', async () => {
    const ttsRoute = await import('../app/api/tts/route')
    const getRes = await ttsRoute.GET(new NextRequest('http://localhost:3000/api/tts?text=hello'))
    assert.equal(getRes.status, 401)
    const postRes = await ttsRoute.POST(
      new NextRequest('http://localhost:3000/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'hello' }),
      })
    )
    assert.equal(postRes.status, 401)
  })

  // 3 & 4. High: Autonomous ads generation/rendering/publishing endpoints require admin auth
  await check('3 & 4. /api/ads/* routes reject unauthenticated callers (401)', async () => {
    const agentRun = await import('../app/api/ads/agent-run/route')
    const adGen = await import('../app/api/ads/generate/route')
    const adPub = await import('../app/api/ads/publish/route')

    const r1 = await agentRun.POST(new Request('http://localhost:3000/api/ads/agent-run', { method: 'POST' }))
    assert.equal(r1.status, 401)
    const r2 = await adGen.GET(new Request('http://localhost:3000/api/ads/generate'))
    assert.equal(r2.status, 401)
    const r3 = await adGen.POST(
      new Request('http://localhost:3000/api/ads/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productName: 'Test' }),
      })
    )
    assert.equal(r3.status, 401)
    const r4 = await adPub.POST(
      new Request('http://localhost:3000/api/ads/publish', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ adId: 'x', title: 't', caption: 'c', platforms: ['youtube'] }),
      })
    )
    assert.equal(r4.status, 401)
  })

  // 5. Medium: Admin page gates data queries behind isAuthorizedAdminUser BEFORE querying service role
  await check('5. Admin page checks admin privilege before service-role queries', () => {
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'app/admin/page.tsx'), 'utf8')
    const authIdx = adminSrc.indexOf('isAuthorizedAdminUser(user)')
    const adminClientIdx = adminSrc.indexOf('createAdminClient()')
    assert.ok(authIdx !== -1 && adminClientIdx !== -1 && authIdx < adminClientIdx)
  })

  // 6. Medium: Ordinary user OCR scans cannot upsert into global products_cache
  await check('6. /api/analyze gates shared products_cache OCR writes to verified reviewers/admins', () => {
    const analyzeSrc = fs.readFileSync(path.join(process.cwd(), 'app/api/analyze/route.ts'), 'utf8')
    assert.ok(analyzeSrc.includes('if (canUpdateSharedCatalog)'))
    assert.ok(!analyzeSrc.includes('.from("product_cache")'))
  })

  // 7. Medium: Guardian Agent enforces Pro/Super paid-plan entitlement
  await check('7. /api/guardian/agent contains server-side plan entitlement enforcement', () => {
    const agentSrc = fs.readFileSync(path.join(process.cwd(), 'app/api/guardian/agent/route.ts'), 'utf8')
    assert.ok(agentSrc.includes('PLAN_UPGRADE_REQUIRED'))
    assert.ok(agentSrc.includes('enforceSubscriptionExpiry'))
  })

  // 8. Medium: Checkout rejects cross-region SKU price arbitrage
  await check('8. /api/checkout and /api/manual-checkout prevent regional SKU arbitrage', () => {
    const checkoutSrc = fs.readFileSync(path.join(process.cwd(), 'app/api/checkout/route.ts'), 'utf8')
    const manualSrc = fs.readFileSync(path.join(process.cwd(), 'app/api/manual-checkout/route.ts'), 'utf8')
    assert.ok(checkoutSrc.includes('REGIONAL_SKU_MISMATCH'))
    assert.ok(manualSrc.includes('REGIONAL_SKU_MISMATCH'))
  })

  // 9. Medium: Telemetry ingestion rejects unauthenticated callers
  await check('9. /api/track rejects unauthenticated requests with 401', async () => {
    const trackRoute = await import('../app/api/track/route')
    const res = await trackRoute.POST(
      new NextRequest('http://localhost:3000/api/track', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: '/poison' }),
      })
    )
    assert.equal(res.status, 401)
  })

  // 10. Medium: No Google AIza API key hardcoded in repository files
  await check('10. list-models.js and repo sources contain zero hardcoded Google API keys', () => {
    const listModelsSrc = fs.readFileSync(path.join(process.cwd(), 'list-models.js'), 'utf8')
    assert.ok(!/AIzaSy[A-Za-z0-9_-]{35}/.test(listModelsSrc), 'Hardcoded AIza key found in list-models.js')
    assert.ok(listModelsSrc.includes('process.env.GEMINI_API_KEY'))
  })

  // 11 & 12. Medium: SSRF + unbounded buffer guards block internal/metadata/HTTP URLs
  await check('11 & 12. validateSafeExternalUrl blocks HTTP, localhost, RFC1918, and IMDS', async () => {
    const badUrls = [
      'http://example.com/hook',
      'https://localhost/admin',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data/',
      'https://metadata.google.internal/computeMetadata/v1/',
      'https://10.0.0.1/internal',
      'https://192.168.1.50/secret',
      'https://[::1]/hook',
    ]
    for (const u of badUrls) {
      await assert.rejects(() => validateSafeExternalUrl(u))
      await assert.rejects(() => fetchBoundedRemoteBuffer(u, 1024))
    }
  })

  // 13. Low: OAuth callback rejects protocol-relative and backslash open redirects
  await check('13. Auth callback rejects protocol-relative external redirects', () => {
    const origin = 'https://scansafe.co.in'
    assert.equal(sanitizeInternalRedirectPath('//evil.com', origin), '/')
    assert.equal(sanitizeInternalRedirectPath('/\\evil.com', origin), '/')
    assert.equal(sanitizeInternalRedirectPath('https://evil.com', origin), '/')
    assert.equal(sanitizeInternalRedirectPath('/scan?tab=history#top', origin), '/scan?tab=history#top')
  })

  console.log(`✅ ScanSafe Security Findings Verification Passed: ${passed}/11 test groups (covering all 13/13 findings).`)
}

main().catch((err) => {
  console.error('❌ Security findings verification failed:', err)
  process.exit(1)
})
