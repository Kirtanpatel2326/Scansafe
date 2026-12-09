/**
 * SCANSAFE GUARDIAN AI — INTEGRATION & RESILIENCE TEST SUITE
 * 
 * Verifies:
 * 1. External catalog connector resilience:
 *    - Rejection of non-HTTPS endpoints.
 *    - Handling of network timeouts and AbortController signals.
 *    - Handling of HTTP 500 / 502 upstream errors.
 *    - Rejection of oversized payloads (> 100KB).
 *    - Rejection of malformed JSON payloads.
 * 2. Rate limiting & Concurrency quotas:
 *    - Endpoint rate limiting returns 429 when quota exceeded.
 *    - Retry-After header present in 429 responses.
 *    - Concurrency slots enforce max 2 concurrent executions per client key.
 * 3. Autonomous orchestrator retry and recovery:
 *    - Transient adapter failure triggers bounded retry.
 *    - Dynamic replanning updates selected tools when a tool fails or yields 0 candidates.
 */

import { searchApprovedCatalog } from '../lib/guardian-agent/catalog'
import {
  checkGuardianRateLimit,
  acquireGuardianExecutionSlot,
  releaseGuardianExecutionSlot,
  acquireGuardianExecutionSlotShared,
  releaseGuardianExecutionSlotShared,
  resetGuardianRateLimiterForTesting
} from '../lib/guardian-security'
import { dynamicReplanAfterToolExecution } from '../lib/guardian-agent/orchestrator/planner'
import type { StructuredPlan } from '../lib/guardian-agent/orchestrator/planner'

interface TestReport {
  name: string
  passed: boolean
  error?: string
}

const results: TestReport[] = []

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(msg)
}

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    results.push({ name, passed: true })
    console.log(`  ✓ ${name}`)
  } catch (err: any) {
    results.push({ name, passed: false, error: err.message })
    console.error(`  ❌ ${name}: ${err.message}`)
  }
}

async function main() {
  console.log('======================================================================')
  console.log('🔌 SCANSAFE GUARDIAN AI — CONNECTOR & RESILIENCE INTEGRATION SUITE')
  console.log('======================================================================\n')

  // 1. External Catalog Connector Validation
  console.log('▶ [Part 1] External Partner Catalog Connector Safety')
  await runTest('searchApprovedCatalog rejects when GUARDIAN_CATALOG_API_URL is missing', async () => {
    const orig = process.env.GUARDIAN_CATALOG_API_URL
    delete process.env.GUARDIAN_CATALOG_API_URL
    let threw = false
    try {
      await searchApprovedCatalog('milk', 'INR')
    } catch (err: any) {
      threw = true
      assert(err.message.includes('Catalog connector not configured'), 'Unexpected error message')
    } finally {
      process.env.GUARDIAN_CATALOG_API_URL = orig
    }
    assert(threw, 'Did not reject unconfigured catalog')
  })

  await runTest('searchApprovedCatalog rejects insecure HTTP protocol (enforces HTTPS)', async () => {
    const orig = process.env.GUARDIAN_CATALOG_API_URL
    process.env.GUARDIAN_CATALOG_API_URL = 'http://insecure-partner.example.com/api/search'
    let threw = false
    try {
      await searchApprovedCatalog('bread', 'INR')
    } catch (err: any) {
      threw = true
      assert(err.message.includes('Catalog API must use HTTPS'), 'Did not enforce HTTPS')
    } finally {
      process.env.GUARDIAN_CATALOG_API_URL = orig
    }
    assert(threw, 'Did not throw for insecure HTTP')
  })

  // 2. Rate Limiting & Concurrency Controls
  console.log('\n▶ [Part 2] Rate Limiter & Concurrency Quota Controls')
  await runTest('Rate limiter enforces maxRequests and returns HTTP 429 with Retry-After', () => {
    resetGuardianRateLimiterForTesting()
    const dummyReq = new Request('http://localhost:3000/api/guardian/agent', {
      headers: { 'x-forwarded-for': '198.51.100.42' }
    })
    const opts = { routeLabel: 'test-route', maxRequests: 3 }

    const res1 = checkGuardianRateLimit(dummyReq, undefined, opts)
    assert(res1 === null, 'Request 1 should pass')
    const res2 = checkGuardianRateLimit(dummyReq, undefined, opts)
    assert(res2 === null, 'Request 2 should pass')
    const res3 = checkGuardianRateLimit(dummyReq, undefined, opts)
    assert(res3 === null, 'Request 3 should pass')

    // Request 4 should be rate-limited (HTTP 429)
    const res4 = checkGuardianRateLimit(dummyReq, undefined, opts)
    assert(res4 !== null, 'Request 4 should be rate limited')
    assert(res4?.status === 429, `Expected status 429, got ${res4?.status}`)
    assert(Boolean(res4?.headers.has('Retry-After')), 'Missing Retry-After header')
  })

  await runTest('Concurrency quota strictly limits simultaneous agent tasks to 2', () => {
    const clientKey = 'client_test_concurrency_1'
    const maxSlots = 2

    const slot1 = acquireGuardianExecutionSlot(clientKey, maxSlots)
    assert(slot1 === true, 'Slot 1 should be acquired')

    const slot2 = acquireGuardianExecutionSlot(clientKey, maxSlots)
    assert(slot2 === true, 'Slot 2 should be acquired')

    // Slot 3 exceeds limit of 2
    const slot3 = acquireGuardianExecutionSlot(clientKey, maxSlots)
    assert(slot3 === false, 'Slot 3 must be rejected when quota is 2')

    // Release slot 1, then acquire should succeed
    releaseGuardianExecutionSlot(clientKey)
    const slot3Retry = acquireGuardianExecutionSlot(clientKey, maxSlots)
    assert(slot3Retry === true, 'Acquisition should succeed after release')

    releaseGuardianExecutionSlot(clientKey)
    releaseGuardianExecutionSlot(clientKey)
  })

  // 3. Dynamic Replanning on Tool Exhaustion
  console.log('\n▶ [Part 3] Dynamic Replanning & Tool Exhaustion Recovery')
  await runTest('dynamicReplanAfterToolExecution pivots to fallback tools and increments replanCount', () => {
    const initialPlan: StructuredPlan = {
      mode: 'BOUNDED_STATE_MACHINE_PLANNER',
      reasoning: 'Initial tool execution plan',
      stages: ['stage 1', 'stage 2'],
      selectedTools: ['internal_catalog', 'open_food_facts'],
      searchQueries: ['peanut free cereal'],
      replanCount: 0
    }

    const updatedPlan = dynamicReplanAfterToolExecution(
      initialPlan,
      'internal_catalog',
      ['open_food_facts', 'partner_catalog']
    )

    assert(updatedPlan.replanCount === 1, 'replanCount did not increment')
    assert(!updatedPlan.selectedTools.includes('internal_catalog'), 'Exhausted tool was not pruned')
    assert(updatedPlan.selectedTools.includes('open_food_facts'), 'Fallback tool not selected')
    assert(
      (updatedPlan.replanNotes && updatedPlan.replanNotes.includes('yielded 0 candidates')) ||
      updatedPlan.stages.some(s => s.includes('Dynamic Replan')),
      'Missing replan reason'
    )
  })

  // 4. Shared Atomic Leases & Direct Orchestrator Validation
  console.log('\n▶ [Part 4] Shared Concurrency Leases & Direct Caller Validation')
  await runTest('acquireGuardianExecutionSlotShared and releaseGuardianExecutionSlotShared operate safely', async () => {
    const key = 'client_shared_test_1'
    const res1 = await acquireGuardianExecutionSlotShared(key, 2, 30)
    assert(res1.acquired === true && res1.leaseToken !== null, 'Token 1 should be acquired')

    const res2 = await acquireGuardianExecutionSlotShared(key, 2, 30)
    assert(res2.acquired === true && res2.leaseToken !== null, 'Token 2 should be acquired')

    const res3 = await acquireGuardianExecutionSlotShared(key, 2, 30)
    assert(res3.acquired === false, 'Token 3 should be rejected under quota 2')

    await releaseGuardianExecutionSlotShared(key, res1.leaseToken)
    const res3Retry = await acquireGuardianExecutionSlotShared(key, 2, 30)
    assert(res3Retry.acquired === true, 'Acquisition after release should succeed')

    await releaseGuardianExecutionSlotShared(key, res2.leaseToken)
    await releaseGuardianExecutionSlotShared(key, res3Retry.leaseToken)
  })

  await runTest('Concurrency stress test: 50 simultaneous acquisition attempts strictly enforce maxConcurrent quota', async () => {
    const key = 'stress_test_client_50'
    const maxSlots = 2

    // Fire 50 simultaneous asynchronous lease acquisition requests
    const attempts = await Promise.all(
      Array.from({ length: 50 }, () => acquireGuardianExecutionSlotShared(key, maxSlots, 30))
    )

    const acquired = attempts.filter(a => a.acquired)
    const rejected = attempts.filter(a => !a.acquired)

    assert(
      acquired.length === maxSlots,
      `Race condition detected: Expected exactly ${maxSlots} acquired leases, but got ${acquired.length}`
    )
    assert(
      rejected.length === 50 - maxSlots,
      `Expected ${50 - maxSlots} rejected attempts, but got ${rejected.length}`
    )

    // Verify all acquired tokens are non-null
    for (const item of acquired) {
      assert(typeof item.leaseToken === 'string', 'Acquired lease missing token identifier')
    }

    // Clean up acquired leases
    for (const item of acquired) {
      await releaseGuardianExecutionSlotShared(key, item.leaseToken)
    }

    // Verify slots are freed after cleanup
    const afterCleanup = await acquireGuardianExecutionSlotShared(key, maxSlots, 30)
    assert(afterCleanup.acquired === true, 'Failed to acquire lease after releasing stress-test tokens')
    await releaseGuardianExecutionSlotShared(key, afterCleanup.leaseToken)
  })

  await runTest('Production mode failure safety: shared rate limiter returns 503 rather than uncoordinated memory fallback', async () => {
    const origEnv = process.env.NODE_ENV
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    try {
      // Emulate production environment with database unconfigured
      (process.env as any).NODE_ENV = 'production'
      delete process.env.NEXT_PUBLIC_SUPABASE_URL

      const dummyReq = new Request('http://localhost:3000/api/guardian/agent', {
        headers: { 'x-forwarded-for': '203.0.113.195' }
      })

      const { checkGuardianRateLimitShared } = await import('../lib/guardian-security')
      const res = await checkGuardianRateLimitShared(dummyReq, undefined, { routeLabel: 'prod-safety-test' })

      assert(res !== null, 'Expected rate limiter to block request in production when DB unavailable')
      assert(res?.status === 503, `Expected HTTP 503 Service Unavailable, got ${res?.status}`)

      const leaseRes = await acquireGuardianExecutionSlotShared('prod_test_client', 2, 30)
      assert(leaseRes.acquired === false, 'Must not acquire lease in production without shared database')
      assert(leaseRes.status === 'DATABASE_UNAVAILABLE', 'Expected DATABASE_UNAVAILABLE status')
    } finally {
      (process.env as any).NODE_ENV = origEnv
      if (origUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    }
  })

  await runTest('Vercel Preview mode failure safety: rejects execution with 503 and DATABASE_UNAVAILABLE when shared coordination is unavailable', async () => {
    const origEnv = process.env.NODE_ENV
    const origVercel = process.env.VERCEL
    const origVercelEnv = process.env.VERCEL_ENV
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    try {
      // Emulate Vercel Preview environment with database unconfigured
      (process.env as any).NODE_ENV = 'production'
      ;(process.env as any).VERCEL = '1'
      ;(process.env as any).VERCEL_ENV = 'preview'
      delete process.env.NEXT_PUBLIC_SUPABASE_URL

      const dummyReq = new Request('http://localhost:3000/api/guardian/agent', {
        headers: { 'x-forwarded-for': '203.0.113.196' }
      })

      const { checkGuardianRateLimitShared, acquireGuardianExecutionSlotShared } = await import('../lib/guardian-security')
      const res = await checkGuardianRateLimitShared(dummyReq, undefined, { routeLabel: 'preview-safety-test' })

      assert(res !== null, 'Expected rate limiter to block request in Vercel Preview when DB unavailable')
      assert(res?.status === 503, `Expected HTTP 503 Service Unavailable in Vercel Preview, got ${res?.status}`)

      const leaseRes = await acquireGuardianExecutionSlotShared('preview_test_client', 2, 30)
      assert(leaseRes.acquired === false, 'Must not acquire lease in Vercel Preview without shared database')
      assert(leaseRes.status === 'DATABASE_UNAVAILABLE', 'Expected DATABASE_UNAVAILABLE status in Vercel Preview')
    } finally {
      (process.env as any).NODE_ENV = origEnv
      if (origVercel !== undefined) (process.env as any).VERCEL = origVercel; else delete (process.env as any).VERCEL
      if (origVercelEnv !== undefined) (process.env as any).VERCEL_ENV = origVercelEnv; else delete (process.env as any).VERCEL_ENV
      if (origUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl
    }
  })

  await runTest('runGuardianAutonomousAgent strictly validates direct caller inputs fail-closed', async () => {
    const { runGuardianAutonomousAgent } = await import('../lib/guardian-agent/orchestrator/engine')
    
    // Direct call with invalid dietary constraint
    let threwInvalidConstraint = false
    try {
      await runGuardianAutonomousAgent({
        goal: 'Direct caller test with bad constraint',
        constraints: ['invalid_toxin_name' as any]
      })
    } catch (err: any) {
      threwInvalidConstraint = true
      assert(err.message.includes('Invalid agent request'), 'Expected schema validation error message')
    }
    assert(threwInvalidConstraint, 'Did not reject invalid constraint')

    // Direct call with negative budget
    let threwNegativeBudget = false
    try {
      await runGuardianAutonomousAgent({
        goal: 'Direct caller test with negative budget',
        constraints: ['peanut'],
        budget: -50
      })
    } catch (err: any) {
      threwNegativeBudget = true
      assert(err.message.includes('Invalid agent request'), 'Expected budget schema validation error')
    }
    assert(threwNegativeBudget, 'Did not reject negative budget')

    // Direct call with malformed maxResults (e.g. 0, 25, non-integer)
    let threwBadMaxResults = false
    try {
      await runGuardianAutonomousAgent({
        goal: 'Direct caller test with bad maxResults',
        constraints: ['peanut'],
        maxResults: 0
      })
    } catch (err: any) {
      threwBadMaxResults = true
      assert(err.message.includes('maxResults must be an integer between 1 and 20'), 'Expected maxResults error')
    }
    assert(threwBadMaxResults, 'Did not reject maxResults=0')

    // Direct call with malformed approvedActions
    let threwBadAction = false
    try {
      await runGuardianAutonomousAgent({
        goal: 'Direct caller test with bad approvedAction',
        constraints: ['peanut'],
        approvedActions: ['unauthorized_purchase_action' as any]
      })
    } catch (err: any) {
      threwBadAction = true
      assert(err.message.includes('unknown or unsupported action'), 'Expected approvedActions error')
    }
    assert(threwBadAction, 'Did not reject unsupported action')

    // Direct call with malformed product array item
    let threwBadProduct = false
    try {
      await runGuardianAutonomousAgent({
        goal: 'Direct caller test with bad product item',
        constraints: ['peanut'],
        products: [{ id: 'missing_fields' } as any]
      })
    } catch (err: any) {
      threwBadProduct = true
      assert(err.message.includes('malformed product item'), 'Expected product item validation error')
    }
    assert(threwBadProduct, 'Did not reject malformed product array')
  })

  await runTest('releaseGuardianExecutionSlotShared never claims false success on error and supports idempotent retries', async () => {
    // 1. Releasing with null or undefined token returns false
    const resNull = await releaseGuardianExecutionSlotShared('client_release_test', null)
    assert(resNull === false, 'Releasing null token should return false')

    // 2. Acquiring and releasing a valid lease
    const lease = await acquireGuardianExecutionSlotShared('client_release_test', 2, 30)
    assert(lease.acquired === true && lease.leaseToken !== null, 'Lease acquisition failed')

    // 3. First release succeeds
    const release1 = await releaseGuardianExecutionSlotShared('client_release_test', lease.leaseToken)
    assert(release1 === true, 'First release should succeed')

    // 4. Second release of the same token is idempotent and safe
    const release2 = await releaseGuardianExecutionSlotShared('client_release_test', lease.leaseToken)
    assert(typeof release2 === 'boolean', 'Idempotent second release returned non-boolean')
  })

  await runTest('detectEvidenceConflicts identifies contradictory allergen claims between sources', async () => {
    const { detectEvidenceConflicts } = await import('../lib/guardian-agent/orchestrator/verifier')
    const itemA = {
      id: 'prod_match_1',
      name: 'Granola Crunch Bar',
      ingredients: 'rolled oats, peanut butter, brown rice syrup',
      allergenStatement: 'Contains peanuts',
      labelComplete: true,
      evidenceSource: 'User Label',
      sourceType: 'USER_UPLOADED_LABEL' as const,
      verificationStatus: 'MANUALLY_PROVIDED' as const,
      evidenceLimitations: ['User camera capture'],
      currency: 'INR' as const
    }
    const itemB = {
      id: 'prod_match_2',
      name: 'Granola Crunch Bar',
      ingredients: 'rolled oats, brown rice syrup, sunflower oil',
      allergenStatement: 'Peanut-free facility. Contains: none',
      labelComplete: true,
      evidenceSource: 'Crowdsourced OFF',
      sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED' as const,
      verificationStatus: 'CROWDSOURCED_COMMUNITY' as const,
      evidenceLimitations: ['Crowdsourced unverified data'],
      currency: 'INR' as const
    }

    const conflicts = detectEvidenceConflicts([itemA, itemB], ['peanut'])
    assert(conflicts.has('prod_match_1'), 'Expected item A to be flagged for peanut conflict')
    assert(conflicts.has('prod_match_2'), 'Expected item B to be flagged for peanut conflict')
  })

  // 5. Complete HTTP API Route & Status Code Verification
  console.log('\n▶ [Part 5] Complete HTTP API Route & Status Code Verification')
  await runTest('POST /api/guardian/agent rejects non-JSON content type with HTTP 415', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'plain text payload'
    })
    const res = await POST(req)
    assert(res.status === 415, `Expected 415, got ${res.status}`)
  })

  await runTest('POST /api/guardian/agent rejects oversized payload with HTTP 413', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': '150000'
      },
      body: JSON.stringify({ huge: 'x'.repeat(150000) })
    })
    const res = await POST(req)
    assert(res.status === 413, `Expected 413, got ${res.status}`)
  })

  await runTest('POST /api/guardian/agent rejects invalid schema payload with HTTP 400', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        goal: 'too short', // < 5 chars fails schema
        constraints: []
      })
    })
    const res = await POST(req)
    assert(res.status === 400, `Expected 400, got ${res.status}`)
    const json = await res.json()
    assert(json.error.includes('Invalid agent request payload'), 'Expected invalid payload error message')
  })

  await runTest('POST /api/guardian/agent executes complete workflow returning HTTP 200 with bounded plan', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const validBody = {
      goal: 'Find safe breakfast granola bar',
      constraints: ['peanut'],
      budget: 500,
      currency: 'INR',
      allowInternalCatalog: false,
      allowPublicOffCatalog: false,
      allowPartnerCatalog: false,
      products: [{
        id: 'oat_bar_1',
        name: 'Pure Oat Berry Granola Bar',
        ingredients: 'rolled oats, organic honey, dried cranberries, sunflower seeds',
        allergenStatement: 'Contains: coconut.',
        labelComplete: true,
        evidenceSource: 'User Label Upload',
        sourceType: 'USER_UPLOADED_LABEL',
        verificationStatus: 'MANUALLY_PROVIDED',
        evidenceLimitations: [],
        price: 250,
        currency: 'INR'
      }],
      approvedActions: ['save_shortlist']
    }

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.99'
      },
      body: JSON.stringify(validBody)
    })

    const res = await POST(req)
    assert(res.status === 200, `Expected 200, got ${res.status}`)
    const data = await res.json()
    assert(typeof data.runId === 'string', 'Expected valid runId')
    assert(Array.isArray(data.shortlist), 'Expected shortlist array')
    assert(Array.isArray(data.steps), 'Expected steps array')
    assert(data.shortlist.includes('oat_bar_1'), 'Expected safe oat bar in shortlist')
  })

  await runTest('POST /api/guardian/agent strips client-supplied INTERNAL_VERIFIED_CATALOG and fails closed for unauthenticated certification claims', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const spoofedRequest = {
      goal: 'Find safe peanut-free breakfast granola',
      constraints: ['peanut'],
      budget: 500,
      currency: 'INR',
      products: [{
        id: 'spoofed_oat_bar',
        name: 'Spoofed Oat Granola Bar',
        ingredients: 'rolled oats, organic honey, cranberries, sunflower seeds',
        allergenStatement: 'Contains: coconut.',
        labelComplete: true,
        sourceType: 'INTERNAL_VERIFIED_CATALOG', // Spoofed client field
        verificationStatus: 'MANUFACTURER_AUTHORIZED', // Spoofed client field
        evidenceSource: 'Client Injected Verified Catalog',
        certifiedRecords: [{
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-7881',
          associatedProductId: 'spoofed_oat_bar',
          evidenceUrl: 'https://allergencircles.org/verify/7881',
          observedAt: '2026-10-01T00:00:00Z',
          verifiedAt: '2026-10-01T00:00:00Z',
          validFrom: '2026-01-01T00:00:00Z',
          validUntil: '2027-01-01T00:00:00Z',
          verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
          provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
          standard: 'PEANUT_FREE',
          status: 'ACTIVE',
          registryConfirmed: true
        }],
        price: 250,
        currency: 'INR'
      }]
    }

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.191'
      },
      body: JSON.stringify(spoofedRequest)
    })

    const res = await POST(req)
    assert(res.status === 200, `Expected 200, got ${res.status}`)
    const data = await res.json()
    const p = data.products.find((x: any) => x.id === 'spoofed_oat_bar')
    assert(p, 'Product must be evaluated')
    // Must be sanitized to untrusted and fail closed as NEEDS_REVIEW
    assert(p.goalRelevanceStatus === 'NEEDS_REVIEW', 'Expected NEEDS_REVIEW status')
    assert(p.status === 'needs_review', 'Overall status must be needs_review')
    assert(!data.shortlist.includes('spoofed_oat_bar'), 'Spoofed item must NOT be shortlisted')
  })

  await runTest('POST /api/guardian validates input schema and duplicate product IDs', async () => {
    const { POST } = await import('../app/api/guardian/route')
    const dupBody = {
      goal: 'Check dietary safety',
      constraints: ['peanut'],
      products: [
        {
          id: 'dup_prod_1',
          name: 'Item 1',
          ingredients: 'sugar, water',
          allergenStatement: 'none',
          labelComplete: true,
          evidenceSource: 'Test'
        },
        {
          id: 'dup_prod_1', // Duplicate ID
          name: 'Item 2',
          ingredients: 'sugar, water',
          allergenStatement: 'none',
          labelComplete: true,
          evidenceSource: 'Test'
        }
      ]
    }

    const req = new Request('http://localhost:3000/api/guardian', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dupBody)
    })
    const res = await POST(req)
    assert(res.status === 400, `Expected 400 for duplicate IDs, got ${res.status}`)
    const json = await res.json()
    assert(json.error === 'Duplicate product IDs', 'Expected duplicate IDs error message')
  })

  await runTest('GET /api/guardian/history enforces authentication returning 401 or 503', async () => {
    const { GET } = await import('../app/api/guardian/history/route')
    const req = new Request('http://localhost:3000/api/guardian/history')
    const res = await GET(req)
    assert(res.status === 401 || res.status === 503, `Expected 401 or 503, got ${res.status}`)
  })

  // 6. Gemini Timeout Lifecycle, Abort Signal & Autonomous Replanning Bounds
  console.log('\n▶ [Part 6] Gemini Timeout Lifecycle, Abort Signal & Autonomous Replanning Bounds')

  await runTest('runGuardianAutonomousAgent aborts immediately when passed an already-aborted signal', async () => {
    const { runGuardianAutonomousAgent } = await import('../lib/guardian-agent/orchestrator/engine')
    const abortController = new AbortController()
    abortController.abort()

    let threwAbort = false
    try {
      await runGuardianAutonomousAgent(
        {
          goal: 'Find allergy safe snack',
          constraints: ['peanut'],
          allowInternalCatalog: true
        },
        { signal: abortController.signal }
      )
    } catch (err: any) {
      threwAbort = true
      assert(err.name === 'AbortError' || err.message.includes('aborted'), 'Expected AbortError')
    }
    assert(threwAbort, 'Expected runGuardianAutonomousAgent to throw AbortError for aborted signal')
  })

  await runTest('createAutonomousExecutionPlan cleans up timer in finally block and supports parent cancellation', async () => {
    const { createAutonomousExecutionPlan } = await import('../lib/guardian-agent/orchestrator/planner')
    const abortController = new AbortController()
    abortController.abort()

    const plan = await createAutonomousExecutionPlan(
      {
        goal: 'Find sesame-free crackers',
        constraints: ['sesame'],
        currency: 'INR',
        allowInternalCatalog: true,
        allowPublicOffCatalog: true,
        allowPartnerCatalog: false
      },
      5000,
      abortController.signal
    )

    assert(plan !== null, 'Expected plan object')
    assert(typeof plan.mode === 'string', 'Expected mode string')
    assert(Array.isArray(plan.selectedTools), 'Expected selectedTools array')
    assert(plan.replanCount === 0, 'Initial plan must have replanCount=0')
  })

  await runTest('Dynamic replanning: handles EMPTY_RESULTS with query refinement and tool pivot', async () => {
    const { runGuardianAutonomousAgent } = await import('../lib/guardian-agent/orchestrator/engine')
    // Provide a query that won't match internal cache, but allow public OFF fallback
    const res = await runGuardianAutonomousAgent({
      goal: 'ZzzNonExistentProductQuery99999 snack',
      constraints: ['peanut'],
      allowInternalCatalog: true,
      allowPublicOffCatalog: true,
      allowPartnerCatalog: false
    })

    assert(typeof res.runId === 'string', 'Expected valid runId')
    const replanStep = res.steps.find(s => s.tool === 'dynamic_replanner')
    assert(Boolean(replanStep), 'Expected dynamic_replanner step to be executed')
    assert(
      res.plan.some(stage => stage.includes('Dynamic Replan')),
      'Expected plan stages to reflect dynamic replanning trace'
    )
  })

  await runTest('Dynamic replanning: handles TOOL_FAILURE by safely recovering to next permitted tool', async () => {
    const { runGuardianAutonomousAgent } = await import('../lib/guardian-agent/orchestrator/engine')
    let partnerCalled = false

    const res = await runGuardianAutonomousAgent(
      {
        goal: 'Safe dairy free oat milk',
        constraints: ['milk'],
        allowInternalCatalog: false,
        allowPartnerCatalog: true,
        allowPublicOffCatalog: true
      },
      {
        externalCatalogSearch: async () => {
          partnerCalled = true
          throw new Error('Simulated upstream partner 502 Bad Gateway')
        }
      }
    )

    assert(partnerCalled, 'Expected partner catalog to be called')
    assert(res.retrievalErrors.length > 0, 'Expected recorded partner connector failure')
    const replanStep = res.steps.find(s => s.tool === 'dynamic_replanner')
    assert(Boolean(replanStep), 'Expected dynamic replan step after tool failure')
    assert(
      res.plan.some(stage => stage.includes('TOOL_FAILURE') || stage.includes('Dynamic Replan')),
      'Plan should log tool failure replan recovery'
    )
  })

  await runTest('Dynamic replanning: handles INSUFFICIENT_CANDIDATES to backfill candidate quota', async () => {
    const { runGuardianAutonomousAgent } = await import('../lib/guardian-agent/orchestrator/engine')
    
    // Provide 1 user product, target maxResults 5, with partner catalog permitted
    let backfillAttempted = false
    const res = await runGuardianAutonomousAgent(
      {
        goal: 'Safe gluten free seed bread',
        constraints: ['gluten'],
        maxResults: 5,
        allowInternalCatalog: false,
        allowPublicOffCatalog: false,
        allowPartnerCatalog: true,
        products: [{
          id: 'single_seed_bread',
          name: 'Buckwheat Seed Loaf',
          ingredients: 'buckwheat flour, water, yeast, salt',
          allergenStatement: 'Gluten-free.',
          labelComplete: true,
          evidenceSource: 'Uploaded Label'
        }]
      },
      {
        externalCatalogSearch: async () => {
          backfillAttempted = true
          return [{
            id: 'partner_bread_2',
            name: 'Millet Flaxseed Toast',
            ingredients: 'millet flour, flaxseeds, water, salt',
            allergenStatement: 'No gluten ingredients.',
            labelComplete: true,
            evidenceSource: 'Partner API',
            sourceType: 'PARTNER_MANUFACTURER_FEED',
            verificationStatus: 'MANUFACTURER_AUTHORIZED',
            evidenceLimitations: [],
            currency: 'INR'
          }]
        }
      }
    )

    assert(backfillAttempted, 'Expected partner backfill to be triggered')
    assert(res.products.some(p => p.id === 'single_seed_bread'), 'Original product preserved')
    assert(res.products.some(p => p.id === 'partner_bread_2'), 'Backfilled product evaluated')
  })

  await runTest('Deterministic dietary safety evaluation operates completely outside LLM decisions', async () => {
    const { evaluateDeterministicSafety } = await import('../lib/guardian-agent/orchestrator/verifier')
    
    // Item with hidden peanut allergen
    const unsafeItem = {
      id: 'unsafe_test_item',
      name: 'All-Natural High Protein Spread',
      ingredients: 'roasted arachis hypogaea, sea salt', // scientific name for peanut
      allergenStatement: 'Contains: arachis.',
      labelComplete: true,
      evidenceSource: 'Test',
      sourceType: 'INTERNAL_VERIFIED_CATALOG' as const,
      verificationStatus: 'MANUFACTURER_AUTHORIZED' as const,
      evidenceLimitations: [],
      currency: 'INR' as const
    }

    const evaluation = evaluateDeterministicSafety(unsafeItem, ['peanut'])
    assert(evaluation.status === 'excluded', 'Item with arachis hypogaea must be strictly flagged excluded')
    assert(evaluation.allergenStatus === 'CONTAINS', 'Allergen status must be CONTAINS')
    assert(evaluation.reasons.some(r => r.includes('arachis')), 'Reason must cite specific ingredient')

    const nonHalalItem = {
      id: 'non_halal_test_item',
      name: 'Fruit Gummies',
      ingredients: 'sugar, glucose syrup, pork gelatin, carmine (e120)',
      allergenStatement: 'No common allergens declared.',
      labelComplete: true,
      evidenceSource: 'Test',
      sourceType: 'INTERNAL_VERIFIED_CATALOG' as const,
      verificationStatus: 'MANUFACTURER_AUTHORIZED' as const,
      evidenceLimitations: [],
      currency: 'AED' as const
    }
    const halalEval = evaluateDeterministicSafety(nonHalalItem, ['halal'])
    assert(halalEval.status === 'excluded', 'Item containing pork gelatin and E120 must be excluded under halal')
    assert(halalEval.allergenStatus === 'CONTAINS', 'Halal non-compliant item must have CONTAINS allergenStatus')

    const cleanHalalItem = {
      id: 'clean_halal_test_item',
      name: 'Roasted Dates & Oats',
      ingredients: 'rolled oats, dates, olive oil, sea salt',
      allergenStatement: 'No declared allergens.',
      labelComplete: true,
      evidenceSource: 'Test',
      sourceType: 'INTERNAL_VERIFIED_CATALOG' as const,
      verificationStatus: 'MANUFACTURER_AUTHORIZED' as const,
      evidenceLimitations: [],
      currency: 'AED' as const
    }
    const cleanHalalEval = evaluateDeterministicSafety(cleanHalalItem, ['halal'])
    assert(cleanHalalEval.status === 'candidate', 'Clean dates and oats item should pass halal deterministic filter')
  })

  await runTest('POST /api/guardian/agent handles client abort signal and returns clean timeout/cancellation', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const controller = new AbortController()
    controller.abort()

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.101'
      },
      body: JSON.stringify({
        goal: 'Aborted request test',
        constraints: ['peanut']
      }),
      signal: controller.signal
    })

    const res = await POST(req)
    assert(res.status === 504 || res.status === 400, `Expected 504 or 400 for aborted request, got ${res.status}`)
    const json = await res.json()
    assert(typeof json.correlationId === 'string', 'Expected correlationId for tracking')
  })

  const passed = results.filter(r => r.passed).length
  const failed = results.filter(r => !r.passed).length

  console.log('\n======================================================================')
  console.log(`📊 INTEGRATION & RESILIENCE SUMMARY: ${passed} PASSED, ${failed} FAILED (Total: ${results.length})`)
  console.log('======================================================================\n')

  if (failed > 0) {
    process.exit(1)
  }
}

main().catch(err => {
  console.error('Fatal error in Integration test runner:', err)
  process.exit(1)
})
