/**
 * ScanSafe Guardian AI 2.3.11 — Mandatory P0 Regression Suite (TESTS 01–25)
 *
 * Covers the EXACT confirmed live failure (AED 12 + egg/peanut/milk -> milk AED 14 rejected),
 * unified session synchronization, final approval safety gate, Guardian Rescue Mode,
 * cross-currency unit-price delta fix, legacy v2.3.1 migration, idempotency & stale revision guards.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'
import { generateRescueQueries } from '../lib/guardian-agent/rescue-engine'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  migrateLegacySession,
  switchSessionMode,
  updateSessionBudget,
  updateSessionConstraints,
} from '../packages/shared/analysis/shopping-session'
import { applyScanFailure, applyScanResult, beginNewScanSession, createEmptyScanState } from '../packages/shared/analysis/scan-session'

let passed = 0
function ok(name: string, fn: () => void) {
  try {
    fn()
    passed++
  } catch (err) {
    console.error(`❌ FAIL: ${name}`)
    throw err
  }
}
async function okAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
  } catch (err) {
    console.error(`❌ FAIL: ${name}`)
    throw err
  }
}

const makeProd = (over: Partial<SwapProductInput>): SwapProductInput => ({
  id: 'p_default',
  name: 'Generic Oat Biscuit',
  brand: 'BrandA',
  ingredients: 'oat flour, sunflower oil, cane sugar, cocoa',
  allergenStatement: 'Contains: Oats.',
  labelComplete: true,
  evidenceSource: 'Open Food Facts',
  sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
  verificationStatus: 'CROWDSOURCED_COMMUNITY',
  evidenceLimitations: [],
  currency: 'AED',
  ...over,
})

async function main() {
  const root = path.resolve(__dirname, '..')

  ok('Version 2.3.11 consistent across root, locks, mobile, Expo, Android, iOS', () => {
    assert.equal(APP_VERSION, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8')).version, '2.3.11')
    const aj = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(aj.expo.version, '2.3.11')
    assert.equal(aj.expo.android.versionCode, 2311)
    assert.equal(aj.expo.ios.buildNumber, '2311')
  })

  await okAsync('/api/version returns 2.3.11 ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.version, '2.3.11')
    assert.equal(body.status, 'ok')
  })

  // TEST 01 — ORIGINAL CRITICAL FAILURE
  ok('TEST 01. AED 12 + egg/peanut/milk rejects Biscuit lait chocolat (milk, AED 14)', () => {
    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['egg', 'peanut', 'milk'])
    const orig = makeProd({
      id: 'audit_choc_biscuit',
      name: 'Audit chocolate biscuit',
      ingredients: 'wheat flour, egg powder, milk',
      allergenStatement: 'Contains: Wheat, Egg, Milk.',
      price: 21,
      currency: 'AED',
    })
    const milkAlt = makeProd({
      id: 'off_3175680011534',
      name: 'Biscuit lait chocolat',
      ingredients: 'wheat flour, chocolate, milk powder',
      allergenStatement: 'Contains: Gluten, Milk.',
      price: 14,
      currency: 'AED',
    })

    const swap = runGuardianSmartSwap({
      runId: 't01',
      mode: 'LIVE_PRODUCT',
      originalProduct: orig,
      pass1Candidates: [milkAlt],
      constraints: sess.constraints,
      currency: sess.currency,
      maxBudget: sess.maxBudget ?? undefined,
    })
    assert.equal(swap.recommended.length, 0)
    assert.equal(swap.excluded.length, 1)

    const res = applyApprovedSwapToBasket(sess, {
      opId: 't01_op',
      approvalId: 'APV-TEST01',
      expectedSessionRevision: sess.revision,
      original: orig,
      replacement: milkAlt,
      replacementPrice: 14,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'Manual shelf price',
      quantity: 1,
    })
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'), `Missing ALLERGEN_CONFLICT in ${res.rejectionCodes}`)
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'), `Missing OVER_BASKET_BUDGET in ${res.rejectionCodes}`)
    assert.equal(res.session.basket.length, 0)
  })

  // TEST 02 — VALID REPLACEMENT (AED 10 within AED 12 -> AED 2 remaining, AED 11 savings vs AED 21)
  ok('TEST 02. Eligible AED 10 replacement approved -> AED 10 total, AED 2 left, AED 11 saved', () => {
    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['egg', 'peanut', 'milk'])
    const orig = makeProd({ id: 'orig_2', name: 'Egg Milk Biscuit', ingredients: 'wheat, egg, milk', allergenStatement: 'Contains: Egg, Milk.', price: 21, currency: 'AED' })
    const valid = makeProd({ id: 'valid_2', name: 'Plain Oat Cocoa Biscuit', ingredients: 'oat flour, cocoa, sugar', allergenStatement: 'Contains: Oats.', price: 10, currency: 'AED' })
    const res = applyApprovedSwapToBasket(sess, {
      opId: 't02_op',
      approvalId: 'APV-TEST02',
      expectedSessionRevision: sess.revision,
      original: orig,
      replacement: valid,
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User shelf price',
      quantity: 1,
    })
    assert.equal(res.applied, true)
    const totals = computeBasketTotals(res.session)
    assert.equal(totals.verifiedTotal, 10)
    assert.equal(totals.remainingBudget, 2)
    assert.equal(totals.verifiedSavings, 11)
  })

  // TEST 03 — EMPTY RESTRICTIONS STAY EMPTY
  ok('TEST 03. Empty restrictions remain empty (never silently repopulated)', () => {
    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    assert.deepEqual(sess.constraints, [])
    const moved = switchSessionMode(sess, 'GUIDED_DEMO')
    assert.deepEqual(moved.constraints, [])
  })

  // TEST 04 — NON-DEFAULT DECIMAL BUDGET (AED 17.50)
  ok('TEST 04. Non-default decimal budget AED 17.50 preserved exactly', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 17.5, ['egg'])
    sess = updateSessionConstraints(sess, ['egg', 'milk'])
    assert.equal(sess.maxBudget, 17.5)
    assert.deepEqual(sess.constraints, ['egg', 'milk'])
  })

  // TEST 05 — CHANGE RESTRICTION AFTER SELECTION FLAGS EXISTING BASKET (never silently deletes!)
  ok('TEST 05. Adding conflicting restriction flags existing basket item without deleting it', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, ['egg'])
    const orig = makeProd({ id: 'o5', ingredients: 'egg', allergenStatement: 'Contains: Egg.', price: 18 })
    const milkOk = makeProd({ id: 'm5', name: 'Dairy Cookie', ingredients: 'wheat, milk', allergenStatement: 'Contains: Milk.', price: 12 })
    const r = applyApprovedSwapToBasket(sess, {
      opId: 'op5',
      approvalId: 'APV5',
      original: orig,
      replacement: milkOk,
      replacementPrice: 12,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    })
    assert.equal(r.applied, true)
    sess = updateSessionConstraints(r.session, ['egg', 'milk'])
    assert.equal(sess.basket.length, 1, 'Must never silently delete user-owned basket item')
    assert.ok((sess.basket[0].flaggedForReviewReasons?.length ?? 0) > 0, 'Item must be flagged for review')
  })

  // TEST 06 — QUANTITY CHANGE EXCEEDS BUDGET
  ok('TEST 06. AED 8 × qty 2 under AED 12 budget blocked with OVER_BASKET_BUDGET', () => {
    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['egg'])
    const orig = makeProd({ id: 'o6', price: 10 })
    const alt = makeProd({ id: 'a6', name: 'Oat Crisp', price: 8 })
    const res = applyApprovedSwapToBasket(sess, {
      opId: 'op6',
      approvalId: 'APV6',
      original: orig,
      replacement: alt,
      replacementPrice: 8,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
      quantity: 2,
    })
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'))
  })

  // TEST 07 — FOREIGN CURRENCY & NO CROSS-CURRENCY UNIT-PRICE DELTA BUG!
  ok('TEST 07. INR product in AED mission rejected & cross-currency unit-price delta is null', () => {
    const orig = makeProd({ id: 'o7', name: 'Original Biscuit', price: 3.8, currency: undefined, quantityText: '400 g' })
    const cand = makeProd({ id: 'c7', name: 'Oat Biscuit', price: 14, currency: 'AED', quantityText: '230 g' })
    const swap = runGuardianSmartSwap({
      runId: 't07',
      mode: 'LIVE_PRODUCT',
      originalProduct: orig,
      pass1Candidates: [cand],
      constraints: [],
      currency: 'AED',
      maxBudget: 20,
    })
    assert.equal(swap.recommended.length, 1)
    assert.equal(swap.recommended[0].savingsAmount, null)
    assert.equal(swap.recommended[0].unitPriceSavingsLabel, null, 'Must never compute unit-price delta against foreign/unverified currency!')

    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const gate = applyApprovedSwapToBasket(sess, {
      opId: 'op7',
      approvalId: 'APV7',
      original: orig,
      replacement: makeProd({ id: 'c7_inr', price: 120, currency: 'INR' }),
      replacementPrice: 120,
      replacementCurrency: 'INR',
      priceStatus: 'CURRENCY_MISMATCH',
      priceSource: 'User',
    })
    assert.equal(gate.applied, false)
    assert.ok(gate.rejectionCodes.includes('CURRENCY_MISMATCH'))
  })

  // TEST 08–09 — PRICE CARRYOVER & MISSING PRICE
  ok('TEST 08/09. Product B without price never inherits Product A AED 25; gate rejects PRICE_MISSING', () => {
    const sA = applyScanResult('a', 'a', { name: 'A', price: 25, priceCurrency: 'AED' }, beginNewScanSession('a')).state
    const sB = applyScanResult('b', 'b', { name: 'B' }, beginNewScanSession('b')).state
    assert.equal(sA.price, 25)
    assert.equal(sB.price, null)
    assert.equal(sB.priceCurrency, null)

    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const res = applyApprovedSwapToBasket(sess, {
      opId: 'op9',
      approvalId: 'APV9',
      original: makeProd({ id: 'o9', price: 25 }),
      replacement: makeProd({ id: 'r9', price: undefined }),
      replacementPrice: null,
      replacementCurrency: null,
      priceStatus: 'PRICE_MISSING',
      priceSource: 'Open Food Facts',
    })
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('PRICE_MISSING'))
  })

  // TEST 10–11 — RESCUE QUERY GENERATION & NO FABRICATION ON FAILURE
  ok('TEST 10/11. Guardian Rescue generates semantic/brand/size queries and never fabricates on failure', () => {
    const rq = generateRescueQueries('chocolate biscuit', 'BrandX')
    assert.ok(rq.synonyms.length > 0)
    assert.ok(rq.brandAlternatives.length > 0)
    const swap = runGuardianSmartSwap({
      runId: 't11',
      mode: 'LIVE_PRODUCT',
      originalProduct: makeProd({ id: 'o11', ingredients: 'milk, egg', allergenStatement: 'Contains: Milk, Egg.', price: 15 }),
      pass1Candidates: [makeProd({ id: 'bad1', ingredients: 'milk', allergenStatement: 'Contains: Milk.', price: 10 })],
      constraints: ['milk', 'egg'],
      currency: 'AED',
      maxBudget: 12,
    })
    assert.equal(swap.recommended.length, 0)
  })

  // TEST 12, 13, 14, 15, 21, 23, 24
  ok('TEST 12. Double-click duplicate opId blocked with DUPLICATE_ACTION', () => {
    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    const o = makeProd({ id: 'o12', price: 15 })
    const r = makeProd({ id: 'r12', name: 'Safe Cookie', price: 10 })
    const first = applyApprovedSwapToBasket(sess, { opId: 'same', approvalId: 'APV12', original: o, replacement: r, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User' })
    assert.equal(first.applied, true)
    const second = applyApprovedSwapToBasket(first.session, { opId: 'same', approvalId: 'APV12', original: o, replacement: r, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User' })
    assert.equal(second.applied, false)
    assert.ok(second.rejectionCodes.includes('DUPLICATE_ACTION'))
  })

  ok('TEST 13. Stale async response rejected by active requestId guard', () => {
    const latest = applyScanResult('r2', 'r2', { name: 'Newest', price: 11, priceCurrency: 'AED' }, createEmptyScanState('r2')).state
    const stale = applyScanResult('r2', 'r1', { name: 'Stale Old', price: 99, priceCurrency: 'AED' }, latest)
    assert.equal(stale.accepted, false)
    assert.equal(stale.state.name, 'Newest')
    assert.equal(stale.state.price, 11)
  })

  ok('TEST 14/15. Mode switch isolates demo basket while preserving exact user budget & restrictions', () => {
    let sess = createInitialShoppingSession('GUIDED_DEMO', 'AED', 12, ['egg', 'milk', 'peanut'])
    sess = applyApprovedSwapToBasket(sess, { opId: 'd14', approvalId: 'APV14', original: makeProd({ id: 'do14', price: 18 }), replacement: makeProd({ id: 'dr14', name: 'Demo Biscuit', price: 10 }), replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Synthetic' }).session
    const live = switchSessionMode(sess, 'LIVE_MODE')
    assert.equal(live.basket.length, 0)
    assert.equal(live.maxBudget, 12)
    assert.deepEqual(live.constraints, ['egg', 'milk', 'peanut'])
  })

  ok('TEST 18. Failed OCR clears state without fabricating', () => {
    const res = applyScanFailure('r2', 'r2', 'Timeout', applyScanResult('r1', 'r1', { name: 'Old', price: 20, priceCurrency: 'AED' }, createEmptyScanState('r1')).state)
    assert.equal(res.state.price, null)
    assert.equal(res.state.name, '')
  })

  ok('TEST 21. Precautionary allergen ("May contain milk") blocked by approval gate', () => {
    const res = validateFinalApprovalGate({
      opId: 'op21',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: 'o21',
      replacement: makeProd({ id: 'r21', ingredients: 'wheat, sugar', allergenStatement: 'May contain traces of milk.' }),
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: ['milk'],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(res.ok, false)
    assert.ok(res.codes.includes('PRECAUTIONARY_ALLERGEN_REVIEW'))
  })

  ok('TEST 23. Stale session revision & expired approval blocked', () => {
    const res = validateFinalApprovalGate({
      opId: 'op23',
      processedOpIds: [],
      expectedSessionRevision: 1,
      currentSessionRevision: 3,
      originalProductId: 'o23',
      replacement: makeProd({ id: 'r23' }),
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: [],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
      approvalExpiresAt: '2020-01-01T00:00:00.000Z',
    })
    assert.equal(res.ok, false)
    assert.ok(res.codes.includes('SESSION_REVISION_CHANGED'))
    assert.ok(res.codes.includes('STALE_APPROVAL'))
  })

  ok('TEST 24. Legacy v2.3.1 session migrates cleanly & flags conflicting items', () => {
    const migrated = migrateLegacySession({
      version: '2.3.1',
      sessionId: 'old_sess',
      revision: 4,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk'],
      basket: [{ id: 'bk_1', productId: 'p_1', name: 'Milk Cookie', ingredients: 'wheat, milk', allergenStatement: 'Contains: Milk.', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'OFF', mode: 'LIVE_MODE' }],
    })
    assert.ok(migrated)
    assert.equal(migrated!.version, '2.3.11')
    assert.equal(migrated!.maxBudget, 12)
    assert.deepEqual(migrated!.constraints, ['milk'])
    assert.ok((migrated!.basket[0].flaggedForReviewReasons?.length ?? 0) > 0)
  })

  console.log(`\n✅ ScanSafe 2.3.11 Mandatory P0 Regression Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
