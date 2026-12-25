/**
 * ScanSafe Guardian AI 2.3.10 — Final Safety Hotfix Regression Suite
 *
 * Covers ALL 15 mandatory Undo safety test cases + legacy v2.3.3 migration +
 * version consistency across root, lockfiles, mobile, Expo, Android, and iOS.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  migrateLegacySession,
  switchActiveProfile,
  undoLastReplacement,
  undoLastReplacementWithValidation,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
  type UnifiedShoppingSession,
} from '../packages/shared/analysis/shopping-session'
import type { SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'

let passed = 0
function ok(name: string, fn: () => void) {
  try {
    fn()
    passed++
    console.log(`  ✅ ${name}`)
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`)
    throw err
  }
}
async function okAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    console.log(`  ✅ ${name}`)
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`)
    throw err
  }
}

const makeProd = (over: Partial<SwapProductInput>): SwapProductInput => ({
  id: 'p_default',
  name: 'Generic Safe Oat Biscuit',
  brand: 'BrandA',
  ingredients: 'oat flour, cocoa, cane sugar, sunflower oil',
  allergenStatement: 'Contains: Oats.',
  labelComplete: true,
  evidenceSource: 'Open Food Facts',
  sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
  verificationStatus: 'CROWDSOURCED_COMMUNITY',
  evidenceLimitations: [],
  currency: 'AED',
  ...over,
})

function buildExactAuditScenario(): UnifiedShoppingSession {
  let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
  const origBase = makeProd({ id: 'base_20', name: 'Original Biscuit', price: 20 })
  const milkProd = makeProd({
    id: 'milk_15',
    name: 'Milk Chocolate Biscuit',
    ingredients: 'wheat flour, sugar, whole milk powder',
    allergenStatement: 'Contains: Wheat, Milk.',
    price: 15,
  })
  const safeProd = makeProd({
    id: 'safe_10',
    name: 'Safe Oat Biscuit',
    ingredients: 'oat flour, cocoa, cane sugar',
    allergenStatement: 'Contains: Oats.',
    price: 10,
  })
  const r1 = applyApprovedSwapToBasket(sess, {
    opId: 'op_swap_1',
    approvalId: 'APV-1',
    original: origBase,
    replacement: milkProd,
    replacementPrice: 15,
    replacementCurrency: 'AED',
    priceStatus: 'USER_CONFIRMED',
    priceSource: 'User confirmed',
  })
  assert.equal(r1.applied, true)
  const r2 = applyApprovedSwapToBasket(r1.session, {
    opId: 'op_swap_2',
    approvalId: 'APV-2',
    original: milkProd,
    replacement: safeProd,
    replacementPrice: 10,
    replacementCurrency: 'AED',
    priceStatus: 'USER_CONFIRMED',
    priceSource: 'User confirmed',
  })
  assert.equal(r2.applied, true)
  return r2.session
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.10 Final Safety Hotfix Regression Suite...\n')

  ok('Version 2.3.10 consistent across root, lockfiles, mobile, Expo, Android, and iOS', () => {
    assert.equal(APP_VERSION, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.10')
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
    assert.equal(lock.version, '2.3.10')
    assert.equal(lock.packages[''].version, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.10')
    const mlock = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8'))
    assert.equal(mlock.version, '2.3.10')
    assert.equal(mlock.packages[''].version, '2.3.10')
    const aj = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(aj.expo.version, '2.3.10')
    assert.equal(aj.expo.android.versionCode, 2310)
    assert.equal(aj.expo.ios.buildNumber, '2310')
  })

  await okAsync('/api/version returns 2.3.10 ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.version, '2.3.10')
    assert.equal(body.status, 'ok')
  })

  // 01. Undo restores milk-containing product after milk restriction enabled -> BLOCKED
  ok('01. Undo restoring milk-containing product after milk restriction enabled is BLOCKED', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionConstraints(sess, ['milk'])
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'))
    assert.equal(res.session.basket[0].productId, 'safe_10')
    assert.ok(res.explanation?.toLowerCase().includes('milk'))
    assert.ok(res.explanationAr && res.explanationAr.length > 0)
  })

  // 02. Undo restores AED 15 product under AED 12 budget -> BLOCKED
  ok('02. Undo restoring AED 15 product under AED 12 budget is BLOCKED', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'))
    assert.equal(res.session.basket[0].productId, 'safe_10')
    assert.equal(computeBasketTotals(res.session).remainingBudget, 2)
    assert.ok(res.explanation?.includes('AED 3'))
  })

  // 03. Undo violates BOTH allergy AND budget -> BLOCKED with BOTH reasons displayed (EXACT AUDIT REPRO!)
  ok('03. Exact audit repro: milk + AED 15 under milk restriction & AED 12 budget BLOCKED with BOTH reasons (EN & AR)', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'))
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'))
    assert.ok(res.explanation?.toLowerCase().includes('milk'), `Missing milk in: ${res.explanation}`)
    assert.ok(res.explanation?.includes('AED 3'), `Missing AED 3 in: ${res.explanation}`)
    assert.ok(res.explanationAr?.includes('AED 3'), `Missing AED 3 in Arabic: ${res.explanationAr}`)
    assert.equal(res.session.basket[0].productId, 'safe_10')
    assert.equal(computeBasketTotals(res.session).verifiedTotal, 10)
    assert.equal(computeBasketTotals(res.session).remainingBudget, 2)
    assert.deepEqual(res.session.constraints, ['milk'])
    // Backwards-compatible wrapper must also block!
    const wrapped = undoLastReplacement(sess)
    assert.equal(wrapped.basket[0].productId, 'safe_10')
    assert.equal(wrapped.replacementHistory.length, 2)
  })

  // 04. Undo restores a compatible affordable product -> ALLOWED
  ok('04. Undo restoring a compatible affordable product is ALLOWED', () => {
    const sess = buildExactAuditScenario() // budget 25, no restrictions
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, true)
    assert.equal(res.mode, 'RESTORE_PREVIOUS')
    assert.equal(res.restoredProductId, 'milk_15')
    assert.equal(res.removedProductId, 'safe_10')
    assert.equal(res.session.basket[0].productId, 'milk_15')
    assert.equal(computeBasketTotals(res.session).verifiedTotal, 15)
    assert.equal(computeBasketTotals(res.session).remainingBudget, 10)
  })

  // 05. Undo removes an added replacement without a previous basket entry -> ALLOWED (even when restricted/over budget!)
  ok('05. Remove-only Undo (no previous snapshot) is ALLOWED even under stricter rules', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    const orig = makeProd({ id: 'o_1', price: 21 })
    const milkAlt = makeProd({
      id: 'm_1',
      name: 'Milk Biscuit',
      ingredients: 'wheat, milk',
      allergenStatement: 'Contains: Milk.',
      price: 15,
    })
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'r_only',
      approvalId: 'APV-RO',
      original: orig,
      replacement: milkAlt,
      replacementPrice: 15,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    }).session
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 10 })
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, true)
    assert.equal(res.mode, 'REMOVE_ONLY')
    assert.equal(res.session.basket.length, 0)
    assert.equal(computeBasketTotals(res.session).verifiedSavings, 0)
  })

  // 06. Undo attempts incompatible currency restoration -> BLOCKED
  ok('06. Undo attempting incompatible currency restoration is BLOCKED', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionBudget(sess, { currency: 'USD' })
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('CURRENCY_MISMATCH'))
    assert.equal(res.session.basket[0].productId, 'safe_10')
  })

  // 07. Undo attempts incomplete allergen evidence restoration -> BLOCKED
  ok('07. Undo attempting incomplete allergen/label evidence restoration is BLOCKED', () => {
    const sess = buildExactAuditScenario()
    const tampered: UnifiedShoppingSession = {
      ...sess,
      replacementHistory: sess.replacementHistory.map((r, i) =>
        i === 0 && r.previousEntrySnapshot
          ? { ...r, previousEntrySnapshot: { ...r.previousEntrySnapshot, labelComplete: false, allergenStatement: '' } }
          : r
      ),
    }
    const res = undoLastReplacementWithValidation(tampered)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('INSUFFICIENT_LABEL_EVIDENCE'))
    assert.equal(res.session.basket[0].productId, 'safe_10')
  })

  // 08. Undo after changing active household profile -> REVALIDATED
  ok('08. Undo after switching active household profile revalidates against new profile restrictions', () => {
    let sess = buildExactAuditScenario()
    sess = switchActiveProfile(sess, 'Child — Dairy Allergy', ['milk'])
    assert.equal(sess.activeProfileName, 'Child — Dairy Allergy')
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.mode, 'BLOCKED')
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'))
    assert.equal(res.session.basket[0].productId, 'safe_10')
  })

  // 09. Multiple rapid Undo clicks -> Exactly one valid operation
  ok('09. Multiple rapid Undo clicks execute at most once (idempotency & stale revision guard)', () => {
    const sess = buildExactAuditScenario()
    const staleRev = sess.revision
    const first = undoLastReplacementWithValidation(sess, { expectedSessionRevision: staleRev, opId: 'undo_click_1' })
    assert.equal(first.applied, true)
    // Simulated second rapid click with stale session revision
    const secondStaleRev = undoLastReplacementWithValidation(first.session, { expectedSessionRevision: staleRev })
    assert.equal(secondStaleRev.applied, false)
    assert.ok(secondStaleRev.rejectionCodes.includes('SESSION_REVISION_CHANGED'))
    // Simulated duplicate opId click against updated session
    const secondDupOp = undoLastReplacementWithValidation(first.session, { opId: 'undo_click_1' })
    assert.equal(secondDupOp.applied, false)
    assert.ok(secondDupOp.rejectionCodes.includes('DUPLICATE_ACTION'))
    assert.equal(secondDupOp.session.basket[0].productId, 'milk_15')
  })

  // 10. Undo after browser refresh (serialize + migrateLegacySession) -> Correct validation
  ok('10. Undo after simulated browser refresh (JSON round-trip + migrateLegacySession) validates strictly', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const raw = JSON.parse(JSON.stringify(sess)) as Record<string, unknown>
    const restored = migrateLegacySession(raw)
    assert.ok(restored)
    assert.equal(restored!.version, '2.3.10')
    const res = undoLastReplacementWithValidation(restored!)
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'))
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'))
  })

  // 11. Rejected Undo -> Zero unintended basket, revision, or history mutations
  ok('11. Rejected Undo leaves basket, history, revision, processedOpIds, and reference strictly untouched', () => {
    let sess = buildExactAuditScenario()
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const beforeSnapshot = JSON.stringify(sess)
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.equal(res.session, sess)
    assert.equal(JSON.stringify(res.session), beforeSnapshot)
  })

  // 12. Chained replacements -> Correct totals and savings (AED 20 -> 15 -> 10)
  ok('12. Chained replacements preserve root savings baseline across swap and valid undo', () => {
    const sess = buildExactAuditScenario()
    const tBefore = computeBasketTotals(sess)
    assert.equal(tBefore.verifiedTotal, 10)
    assert.equal(tBefore.verifiedSavings, 10) // 20 -> 10 (not 5+5 double count, and not 15)
    const undone = undoLastReplacementWithValidation(sess)
    assert.equal(undone.applied, true)
    const tAfter = computeBasketTotals(undone.session)
    assert.equal(tAfter.verifiedTotal, 15)
    assert.equal(tAfter.verifiedSavings, 5) // 20 -> 15
  })

  // 13. Undo after quantity change on another basket item -> Correct projected total
  ok('13. Undo after quantity increase on another basket item checks exact combined projected total', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 30, [])
    // Add unrelated item qty 1 (AED 8)
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'other_add',
      approvalId: 'APV-O',
      original: makeProd({ id: 'orig_other', name: 'Original Crackers', price: 10 }),
      replacement: makeProd({ id: 'other_item', name: 'Oat Crackers', price: 8 }),
      replacementPrice: 8,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    }).session
    // Add milk_15 (AED 15) -> total 23
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'sw_a',
      approvalId: 'APV-A',
      original: makeProd({ id: 'orig_m', name: 'Original Biscuit', price: 18 }),
      replacement: makeProd({ id: 'milk_15', name: 'Milk Biscuit', price: 15 }),
      replacementPrice: 15,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    }).session
    // Swap milk_15 -> safe_10 (AED 10) -> total 18
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'sw_b',
      approvalId: 'APV-B',
      original: makeProd({ id: 'milk_15', name: 'Milk Biscuit', price: 15 }),
      replacement: makeProd({ id: 'safe_10', name: 'Safe Oat Biscuit', price: 10 }),
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    }).session
    // Increase unrelated item qty 1 -> 2 (AED 16) -> total now 16 + 10 = 26 (<= 30)
    const inc = updateBasketQuantityWithValidation(sess, 'other_item', 1)
    assert.equal(inc.applied, true)
    assert.equal(computeBasketTotals(inc.session).verifiedTotal, 26)
    // Now undoing safe_10 -> milk_15 would yield 16 + 15 = 31 (> 30) -> MUST BE BLOCKED!
    const undoRes = undoLastReplacementWithValidation(inc.session)
    assert.equal(undoRes.applied, false)
    assert.ok(undoRes.rejectionCodes.includes('OVER_BASKET_BUDGET'))
    assert.ok(undoRes.explanation?.includes('AED 1'))
    assert.equal(computeBasketTotals(undoRes.session).verifiedTotal, 26)
  })

  // 14. Undo after restrictions change -> Latest restrictions applied (peanut & gluten)
  ok('14. Undo applies latest precautionary/allergen restriction changes (may contain / peanut)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 30, [])
    const peanutPrev = makeProd({
      id: 'p_may',
      name: 'Oat Cookie',
      ingredients: 'oat flour, cocoa',
      allergenStatement: 'May contain traces of peanuts.',
      price: 12,
    })
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'p1', approvalId: 'A1', original: makeProd({ id: 'o0', price: 15 }), replacement: peanutPrev,
      replacementPrice: 12, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'p2', approvalId: 'A2', original: peanutPrev, replacement: makeProd({ id: 'p_clean', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    sess = updateSessionConstraints(sess, ['peanut'])
    const res = undoLastReplacementWithValidation(sess)
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('PRECAUTIONARY_ALLERGEN_REVIEW'))
  })

  // 15. Mobile & desktop share identical deterministic gate decision
  ok('15. Shared deterministic gate matches Undo decision identically across web and mobile contracts', () => {
    const sess = updateSessionBudget(updateSessionConstraints(buildExactAuditScenario(), ['milk']), { maxBudget: 12 })
    const undoRes = undoLastReplacementWithValidation(sess)
    const directGate = validateFinalApprovalGate({
      opId: 'parity_check',
      processedOpIds: [],
      currentSessionRevision: sess.revision,
      originalProductId: 'safe_10',
      replacement: {
        id: 'milk_15',
        name: 'Milk Chocolate Biscuit',
        ingredients: 'wheat flour, sugar, whole milk powder',
        allergenStatement: 'Contains: Wheat, Milk.',
        labelComplete: true,
        evidenceSource: 'Open Food Facts',
        sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
        verificationStatus: 'CROWDSOURCED_COMMUNITY',
        evidenceLimitations: [],
      },
      replacementPrice: 15,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: sess.constraints,
      shoppingCurrency: sess.currency,
      basketBudget: sess.maxBudget,
      existingBasketOtherMinor: 0,
    })
    assert.equal(undoRes.applied, directGate.ok)
    assert.deepEqual([...undoRes.rejectionCodes].sort(), [...directGate.codes].sort())
  })

  // Bonus: Expired price observation (>12 months) blocked on Undo + v2.3.3 migration
  ok('16. Expired price snapshot (>12 months) is BLOCKED on Undo and v2.3.3 migrates cleanly to v2.3.7', () => {
    const sess = buildExactAuditScenario()
    const expiredSess: UnifiedShoppingSession = {
      ...sess,
      replacementHistory: sess.replacementHistory.map((r, i) =>
        i === 0 && r.previousEntrySnapshot
          ? { ...r, previousEntrySnapshot: { ...r.previousEntrySnapshot, priceObservedAt: '2024-01-01T00:00:00.000Z' } }
          : r
      ),
    }
    const expRes = undoLastReplacementWithValidation(expiredSess, { nowMs: Date.parse('2026-12-23T00:00:00.000Z') })
    assert.equal(expRes.applied, false)
    assert.ok(expRes.rejectionCodes.includes('PRICE_EXPIRED'))

    const migrated = migrateLegacySession({
      version: '2.3.3',
      sessionId: 'mig_233',
      revision: 4,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk'],
      basket: [{
        id: 'bk_old', productId: 'old_milk', name: 'Old Milk Item',
        ingredients: 'wheat, milk', allergenStatement: 'Contains: Milk.', labelComplete: true,
        quantity: 1, unitPrice: 10, currency: 'EUR', priceStatus: 'CURRENCY_MISMATCH',
        priceSource: 'OP', evidenceSource: 'OFF', mode: 'LIVE_MODE',
      }],
    })
    assert.ok(migrated)
    assert.equal(migrated!.version, '2.3.10')
    assert.ok((migrated!.basket[0].flaggedForReviewReasons?.length ?? 0) >= 2, 'Should flag both allergen conflict and currency mismatch!')
  })

  console.log(`\n✅ ScanSafe 2.3.10 Final Safety Hotfix Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
