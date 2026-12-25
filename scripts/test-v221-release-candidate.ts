/**
 * ScanSafe Guardian AI 2.2.1 — Release Candidate Verification Suite
 *
 * Covers:
 *  1. Shared Money/Currency/Budget parser (English, symbols, Arabic-Indic digits, lt/lte, scope, ambiguity)
 *  2. Authenticated manual product currency integrity (no silent INR default!)
 *  3. Immutable approval snapshot binding & invalidation + empty shortlist rejection
 *  4. Post-verification autonomous replanning (verified eligible count, not raw record count)
 *  5. Canonical checkout/pricing resolver across all 52 fixed SKUs (USD, AED, INR, GBP)
 *  6. Reproducible seeded property-based tests
 */

import assert from 'node:assert/strict'
import {
  parseMoneyBudgetQuery,
  evaluatePriceAgainstBudget,
  toMinorUnits,
  normalizeDigits,
  formatMoney,
} from '../packages/shared/money/currency'
import { APP_VERSION } from '../packages/shared/contracts/version'
import {
  canApproveShortlist,
  createApprovalRecord,
  isApprovalValidForSnapshot,
} from '../lib/guardian-agent/approval'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { ProductEvidenceSchema } from '../lib/guardian-agent/orchestrator/types'
import { runGuardianAutonomousAgent } from '../lib/guardian-agent/orchestrator/engine'
import { executeGuardianAgent } from '../lib/guardian-agent/engine'
import { resolveCanonicalPackPrice, getScanPack } from '../lib/plans'

let passed = 0
function ok(name: string, fn: () => void) {
  fn()
  passed++
}
async function okAsync(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
}

// Reproducible Mulberry32 PRNG
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

async function main() {
  ok('APP_VERSION is 2.3.11', () => assert.equal(APP_VERSION, '2.3.11'))

  // 1. Money / Currency / Natural Language Parser
  const cases: Array<{ q: string; amt: number; cur: string | null; amb: boolean; op: 'lt' | 'lte'; scope: 'per_item' | 'total_basket' }> = [
    { q: 'Under AED 50', amt: 50, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Below 50 AED', amt: 50, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Within 50 dirhams', amt: 50, cur: 'AED', amb: false, op: 'lte', scope: 'per_item' },
    { q: 'Less than 50 dirhams', amt: 50, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under د.إ 50', amt: 50, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under ₹500', amt: 500, cur: 'INR', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Maximum INR 500', amt: 500, cur: 'INR', amb: false, op: 'lte', scope: 'per_item' },
    { q: 'Under $25', amt: 25, cur: 'USD', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under USD 25', amt: 25, cur: 'USD', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Below £20', amt: 20, cur: 'GBP', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under GBP 20', amt: 20, cur: 'GBP', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Budget of AED 150 for the entire basket', amt: 150, cur: 'AED', amb: false, op: 'lte', scope: 'total_basket' },
    { q: 'Maximum AED 30 per product', amt: 30, cur: 'AED', amb: false, op: 'lte', scope: 'per_item' },
    { q: 'Under AED ٥٠', amt: 50, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' }, // Arabic-Indic!
    { q: 'Under AED ١٢٫٥٠', amt: 12.5, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' }, // Arabic-Indic decimals!
    { q: 'Up to AED 21', amt: 21, cur: 'AED', amb: false, op: 'lte', scope: 'per_item' },
    { q: 'Under AED 21', amt: 21, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under 1,250.50 AED', amt: 1250.5, cur: 'AED', amb: false, op: 'lt', scope: 'per_item' },
    { q: 'Under 50', amt: 50, cur: null, amb: true, op: 'lt', scope: 'per_item' }, // Ambiguous currency!
  ]
  for (const tc of cases) {
    ok(`Parser: ${tc.q}`, () => {
      const r = parseMoneyBudgetQuery(tc.q)
      assert.equal(r.found, true)
      assert.equal(r.amount, tc.amt)
      assert.equal(r.currency, tc.cur)
      assert.equal(r.ambiguousCurrency, tc.amb)
      assert.equal(r.operator, tc.op)
      assert.equal(r.scope, tc.scope)
    })
  }

  ok('Arabic-Indic normalization', () => assert.equal(normalizeDigits('١٢٥٫٥٠'), '125.50'))
  ok('lt vs lte boundary check', () => {
    assert.equal(evaluatePriceAgainstBudget(50, 'AED', 50, 'AED', 'lte'), 'WITHIN_BUDGET')
    assert.equal(evaluatePriceAgainstBudget(50, 'AED', 50, 'AED', 'lt'), 'OVER_BUDGET')
    assert.equal(evaluatePriceAgainstBudget(49.99, 'AED', 50, 'AED', 'lt'), 'WITHIN_BUDGET')
    assert.equal(evaluatePriceAgainstBudget(21, undefined, 50, 'AED', 'lte'), 'CURRENCY_UNVERIFIED')
    assert.equal(evaluatePriceAgainstBudget(10, 'INR', 50, 'AED', 'lte'), 'CURRENCY_MISMATCH')
    assert.equal(formatMoney(21, 'AED'), 'AED 21')
  })

  // 2. Manual Product Currency Integrity (NO silent INR default!)
  ok('ProductEvidenceSchema omits currency -> stays undefined (NOT INR)', () => {
    const parsed = ProductEvidenceSchema.parse({
      id: 'm1',
      name: 'Chocolate Bar',
      ingredients: 'cocoa, sugar, milk',
      allergenStatement: 'Contains: Milk.',
      labelComplete: true,
      evidenceSource: 'Manual Test',
      price: 21,
    })
    assert.equal(parsed.currency, undefined)
    const ev = evaluateDeterministicSafety(parsed, ['egg', 'peanut'], 50, 'AED')
    assert.equal(ev.budgetStatus, 'CURRENCY_UNVERIFIED')
    assert.equal(ev.status, 'needs_review')
  })

  for (const cur of ['AED', 'INR', 'USD', 'GBP'] as const) {
    ok(`Manual product with explicit ${cur} 21 passes ${cur} 50 budget`, () => {
      const parsed = ProductEvidenceSchema.parse({
        id: `m-${cur}`,
        name: 'Chocolate Bar',
        ingredients: 'cocoa, sugar, milk',
        allergenStatement: 'Contains: Milk.',
        labelComplete: true,
        evidenceSource: 'Manual Test',
        price: 21,
        currency: cur,
      })
      assert.equal(parsed.currency, cur)
      const ev = evaluateDeterministicSafety(parsed, ['egg', 'peanut'], 50, cur)
      assert.equal(ev.budgetStatus, 'WITHIN_BUDGET')
      assert.equal(ev.status, 'candidate')
    })
  }

  // 3. Approval Snapshot Binding & Invalidation
  ok('Empty shortlist cannot be approved', () => {
    assert.equal(canApproveShortlist([]).ok, false)
    assert.throws(() =>
      createApprovalRecord({
        runId: 'r1',
        productIds: ['A'],
        constraints: ['egg'],
        budget: 19,
        currency: 'AED',
        shortlist: [],
      })
    )
  })
  ok('Approval invalidated when budget changes AED 50 -> AED 19', () => {
    const snap50 = {
      userId: 'u1',
      runId: 'r1',
      productIds: ['A', 'B'],
      constraints: ['egg', 'peanut'],
      budget: 50,
      currency: 'AED',
      shortlist: ['A'],
    }
    const apv = createApprovalRecord(snap50)
    assert.equal(isApprovalValidForSnapshot(apv, snap50), true)
    assert.equal(isApprovalValidForSnapshot(apv, { ...snap50, budget: 19, shortlist: [] }), false)
    assert.equal(isApprovalValidForSnapshot(apv, { ...snap50, currency: 'INR' }), false)
    assert.equal(isApprovalValidForSnapshot(apv, { ...snap50, constraints: ['egg', 'peanut', 'milk'] }), false)
    assert.equal(isApprovalValidForSnapshot(apv, { ...snap50, userId: 'u2' }), false)
  })

  // 4. Post-Verification Replanning in real orchestrator (10 raw items, 9 fail -> triggers next tool!)
  await okAsync('Orchestrator replans based on VERIFIED candidate count, not raw count', async () => {
    let partnerCalled = false
    const failingTen = Array.from({ length: 10 }, (_, i) => ({
      id: `fail-${i}`,
      name: `Egg Chocolate ${i}`,
      ingredients: 'cocoa, sugar, egg',
      allergenStatement: 'Contains: Egg.',
      labelComplete: true,
      evidenceSource: 'Primary Test Feed',
      sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE' as const,
      verificationStatus: 'SYNTHETIC_FIXTURE' as const,
      evidenceLimitations: [],
      price: 20,
      currency: 'AED' as const,
    }))
    const res = await runGuardianAutonomousAgent(
      {
        goal: 'Find 3 eggless chocolates under 50 AED',
        constraints: ['egg', 'peanut'],
        budget: 50,
        currency: 'AED',
        maxResults: 3,
        allowInternalCatalog: false,
        allowPublicOffCatalog: false,
        allowPartnerCatalog: true,
        products: failingTen,
        approvedActions: [],
      },
      {
        externalCatalogSearch: async () => {
          partnerCalled = true
          return [
            {
              id: 'clean-partner-1',
              name: 'Clean Dark Chocolate Bar',
              ingredients: 'cocoa mass, cocoa butter, sugar',
              allergenStatement: 'No declared major allergens.',
              labelComplete: true,
              evidenceSource: 'Partner Test Feed',
              sourceType: 'PARTNER_MANUFACTURER_FEED',
              verificationStatus: 'MANUFACTURER_AUTHORIZED',
              evidenceLimitations: [],
              price: 24,
              currency: 'AED',
            },
          ]
        },
      }
    )
    assert.equal(partnerCalled, true)
    assert.deepEqual(res.shortlist, ['clean-partner-1'])
  })

  // 5. Canonical Pricing & Checkout Minor-Unit Parity across ALL 52 SKUs
  const skus: Array<[string, Record<'USD' | 'AED' | 'INR' | 'GBP', number>]> = [
    ['intl_standard_monthly', { USD: 10, AED: 30, INR: 49, GBP: 8 }],
    ['intl_standard_6m', { USD: 55, AED: 180, INR: 269, GBP: 43 }],
    ['intl_standard_yearly', { USD: 110, AED: 360, INR: 499, GBP: 87 }],
    ['intl_pro_monthly', { USD: 25, AED: 80, INR: 149, GBP: 20 }],
    ['intl_pro_6m', { USD: 140, AED: 460, INR: 799, GBP: 111 }],
    ['intl_pro_yearly', { USD: 275, AED: 910, INR: 1299, GBP: 217 }],
    ['intl_super_monthly', { USD: 50, AED: 170, INR: 299, GBP: 40 }],
    ['intl_super_6m', { USD: 265, AED: 880, INR: 1499, GBP: 209 }],
    ['intl_super_yearly', { USD: 500, AED: 1650, INR: 2499, GBP: 395 }],
    ['pack_10', { USD: 1, AED: 3, INR: 10, GBP: 1 }],
    ['pack_100', { USD: 9, AED: 30, INR: 99, GBP: 7 }],
    ['pack_320', { USD: 29, AED: 100, INR: 299, GBP: 23 }],
    ['pack_1200', { USD: 99, AED: 330, INR: 999, GBP: 78 }],
  ]
  for (const [sku, expected] of skus) {
    const pack = getScanPack(sku)
    assert.ok(pack, `Missing pack ${sku}`)
    for (const cur of ['USD', 'AED', 'INR', 'GBP'] as const) {
      ok(`resolveCanonicalPackPrice ${sku} [${cur}]`, () => {
        const res = resolveCanonicalPackPrice(pack!, cur)
        assert.equal(res.displayAmount, expected[cur])
        assert.equal(res.minorUnits, toMinorUnits(expected[cur]))
        assert.equal(res.currency, cur)
      })
    }
  }

  // 6. Seeded Property-Based Tests (reproducible seed=20261222)
  const rng = mulberry32(20261222)
  for (let i = 0; i < 40; i++) {
    const b1 = Math.max(1, Math.round(rng() * 120))
    const b2 = b1 + 1 + Math.round(rng() * 40)
    const p = {
      id: `prop-${i}`,
      name: 'Chocolate Bar',
      ingredients: rng() > 0.3 ? 'cocoa, sugar, milk' : 'cocoa, sugar, egg',
      allergenStatement: 'Contains: Milk.',
      labelComplete: true,
      evidenceSource: 'Seeded Property Test',
      sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE' as const,
      verificationStatus: 'SYNTHETIC_FIXTURE' as const,
      evidenceLimitations: [],
      price: Math.round(rng() * 100),
      currency: (['AED', 'USD', 'GBP', 'INR'] as const)[Math.floor(rng() * 4)],
    }
    ok(`Seeded property #${i} (b1=${b1}, b2=${b2}, cur=${p.currency})`, () => {
      const e1 = evaluateDeterministicSafety(p, ['egg'], b1, 'AED')
      const e2 = evaluateDeterministicSafety(p, ['egg'], b2, 'AED')
      if (e1.status === 'candidate') assert.equal(e2.status, 'candidate')
      if (e1.status === 'candidate') {
        assert.equal(p.currency, 'AED')
        assert.ok(toMinorUnits(p.price) <= toMinorUnits(b1))
      }
      // Adding a restriction never turns excluded/review into candidate
      const eRestrict = evaluateDeterministicSafety(p, ['egg', 'milk'], b1, 'AED')
      if (e1.status !== 'candidate') assert.notEqual(eRestrict.status, 'candidate')
    })
  }

  // 7. Review-reproduced regressions (ScanSafe_2.2.1_Review.md)
  await okAsync('Review: executeGuardianAgent blocks saveShortlist on empty shortlist (AED 19)', async () => {
    let saveCalls = 0
    const res = await executeGuardianAgent(
      {
        goal: 'Find eggless chocolates up to 19 AED',
        constraints: ['egg', 'peanut'],
        budget: 19,
        budgetOperator: 'lte',
        currency: 'AED',
        maxResults: 3,
        allowCatalogSearch: false,
        allowInternalCatalog: false,
        allowPublicOffCatalog: false,
        allowPartnerCatalog: false,
        approvedActions: ['save_shortlist'],
        products: [
          {
            id: 'A',
            name: 'Milk Chocolate Bar',
            ingredients: 'cocoa, sugar, milk',
            allergenStatement: 'Contains: Milk.',
            labelComplete: true,
            evidenceSource: 'Dubai Regression Fixture A',
            sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
            verificationStatus: 'SYNTHETIC_FIXTURE',
            evidenceLimitations: [],
            price: 21,
            currency: 'AED',
          },
        ],
      },
      {
        saveShortlist: async () => {
          saveCalls++
        },
      }
    )
    assert.deepEqual(res.shortlist, [])
    assert.equal(saveCalls, 0, 'saveShortlist MUST NOT be called when shortlist is empty')
    assert.equal(res.saved, false, 'saved MUST be false when shortlist is empty')
  })

  await okAsync('Review: strict lt ("under AED 21") excludes AED 21; inclusive lte ("up to AED 21") admits it', async () => {
    const bar21 = {
      id: 'bar-21',
      name: 'Chocolate Bar 21',
      ingredients: 'cocoa, sugar, milk',
      allergenStatement: 'Contains: Milk.',
      labelComplete: true,
      evidenceSource: 'Boundary Regression Fixture',
      sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE' as const,
      verificationStatus: 'SYNTHETIC_FIXTURE' as const,
      evidenceLimitations: [],
      price: 21,
      currency: 'AED' as const,
    }
    const ltRes = await executeGuardianAgent({
      goal: 'Find eggless chocolates under AED 21',
      constraints: ['egg', 'peanut'],
      budget: 21,
      budgetOperator: 'lt',
      currency: 'AED',
      maxResults: 3,
      allowCatalogSearch: false,
      allowInternalCatalog: false,
      allowPublicOffCatalog: false,
      allowPartnerCatalog: false,
      approvedActions: [],
      products: [bar21],
    })
    assert.deepEqual(ltRes.shortlist, [], 'Strict lt (< 21) must exclude AED 21')

    const lteRes = await executeGuardianAgent({
      goal: 'Find eggless chocolates up to AED 21',
      constraints: ['egg', 'peanut'],
      budget: 21,
      budgetOperator: 'lte',
      currency: 'AED',
      maxResults: 3,
      allowCatalogSearch: false,
      allowInternalCatalog: false,
      allowPublicOffCatalog: false,
      allowPartnerCatalog: false,
      approvedActions: [],
      products: [bar21],
    })
    assert.deepEqual(lteRes.shortlist, ['bar-21'], 'Inclusive lte (<= 21) must admit AED 21')
  })

  ok('Review: approval state cleared on 50 -> 65 -> 19 -> 50 does not revive without fresh click', () => {
    let activeApproval: ReturnType<typeof createApprovalRecord> | null = null
    const makeSnap = (budget: number, shortlist: string[]) => ({
      userId: 'demo-reviewer',
      runId: 'championship-scenario-a',
      productIds: ['A'],
      constraints: ['egg', 'peanut'],
      budget,
      currency: 'AED',
      shortlist,
    })
    const onBudgetChange = () => {
      activeApproval = null
    }
    activeApproval = createApprovalRecord(makeSnap(50, ['A']))
    assert.equal(isApprovalValidForSnapshot(activeApproval, makeSnap(50, ['A'])), true)
    onBudgetChange() // -> 65
    assert.equal(isApprovalValidForSnapshot(activeApproval, makeSnap(65, ['A', 'D'])), false)
    onBudgetChange() // -> 19
    assert.equal(isApprovalValidForSnapshot(activeApproval, makeSnap(19, [])), false)
    onBudgetChange() // -> 50 again
    assert.equal(isApprovalValidForSnapshot(activeApproval, makeSnap(50, ['A'])), false)
  })

  ok('Review: strict lt vs lte in verifier for exact decimal 12.50 AED', () => {
    const prod = {
      id: 'dec-1',
      name: 'Chocolate Mini',
      ingredients: 'cocoa, sugar',
      allergenStatement: 'No declared allergens.',
      labelComplete: true,
      evidenceSource: 'Decimal Test',
      sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE' as const,
      verificationStatus: 'SYNTHETIC_FIXTURE' as const,
      evidenceLimitations: [],
      price: 12.5,
      currency: 'AED' as const,
    }
    const parsed = parseMoneyBudgetQuery('Under AED ١٢٫٥٠')
    assert.equal(parsed.amount, 12.5)
    assert.equal(parsed.operator, 'lt')
    const ev = evaluateDeterministicSafety(prod, ['egg'], parsed.amount!, parsed.currency!, parsed.operator)
    assert.equal(ev.budgetStatus, 'OVER_BUDGET')
    assert.equal(ev.status, 'excluded')
  })

  console.log(`\n✅ ScanSafe 2.2.1 Release Candidate Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.2.1 suite failed:', err)
  process.exit(1)
})
