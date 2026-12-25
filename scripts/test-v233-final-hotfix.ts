/**
 * ScanSafe Guardian AI 2.3.11 — Final Hotfix Regression Suite
 *
 * Proves all four independently confirmed production defects are permanently fixed:
 *  FIX 1: Quantity-based budget bypass (`+` button under AED 12 / 20 / 19.99 / 17.50)
 *  FIX 2: Foreign currency mislabeling (`EUR 2.67` never shown as `AED 2.67`, empty local editor)
 *  FIX 3: Incorrect savings after removal / undo / clear / chained replacements
 *  FIX 4: Budget-aware Guardian Rescue Mode (`classifyCanonicalEligibility` + Cases A–H)
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { classifyCanonicalEligibility } from '../lib/guardian-agent/rescue-engine'
import { formatPriceEvidenceDisplay } from '../lib/guardian-agent/price-evidence'
import type { SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import {
  applyApprovedSwapToBasket,
  clearBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  migrateLegacySession,
  removeBasketItem,
  undoLastReplacement,
  updateBasketQuantity,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
} from '../packages/shared/analysis/shopping-session'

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
  id: 'p_hotfix',
  name: 'Plain Oat Cookie',
  brand: 'BrandA',
  ingredients: 'oat flour, sunflower oil, cane sugar',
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

  // ==================== FIX 1: QUANTITY-BASED BUDGET BYPASS ====================
  ok('FIX 1a. AED 12 budget, AED 10 item qty 1 -> "+" REJECTED, qty stays 1, total AED 10, remaining AED 2', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['egg'])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f1a',
      approvalId: 'APV-F1A',
      original: makeProd({ id: 'o1', price: 21, ingredients: 'egg', allergenStatement: 'Contains: Egg.' }),
      replacement: makeProd({ id: 'r1', price: 10 }),
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User',
    }).session
    const inc = updateBasketQuantityWithValidation(sess, 'r1', 1)
    assert.equal(inc.applied, false)
    assert.equal(inc.code, 'OVER_BASKET_BUDGET')
    assert.ok(inc.message?.includes('AED 12.00'))
    assert.ok(inc.message?.includes('AED 8.00'))
    assert.ok(inc.message?.includes('AED 2.00'))
    assert.equal(inc.session.basket[0].quantity, 1)
    assert.equal(computeBasketTotals(inc.session).verifiedTotal, 10)
    assert.equal(computeBasketTotals(inc.session).remainingBudget, 2)
    // Backwards-compatible wrapper also rejects
    assert.equal(updateBasketQuantity(sess, 'r1', 1).basket[0].quantity, 1)
  })

  ok('FIX 1b. AED 20 budget, AED 10 item qty 2 -> ALLOWED, remaining AED 0', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f1b', approvalId: 'APV-F1B', original: makeProd({ id: 'o', price: 21 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    const inc = updateBasketQuantityWithValidation(sess, 'r', 1)
    assert.equal(inc.applied, true)
    assert.equal(inc.session.basket[0].quantity, 2)
    assert.equal(computeBasketTotals(inc.session).remainingBudget, 0)
  })

  ok('FIX 1c. AED 19.99 budget, AED 10 item qty 2 -> REJECTED', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 19.99, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f1c', approvalId: 'APV-F1C', original: makeProd({ id: 'o', price: 21 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    assert.equal(updateBasketQuantityWithValidation(sess, 'r', 1).applied, false)
  })

  ok('FIX 1d. AED 17.50 budget, AED 8.75 item qty 2 -> ALLOWED exact minor-unit math', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 17.5, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f1d', approvalId: 'APV-F1D', original: makeProd({ id: 'o', price: 12 }), replacement: makeProd({ id: 'r', price: 8.75 }),
      replacementPrice: 8.75, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    const inc = updateBasketQuantityWithValidation(sess, 'r', 1)
    assert.equal(inc.applied, true)
    assert.equal(computeBasketTotals(inc.session).verifiedTotal, 17.5)
    assert.equal(computeBasketTotals(inc.session).remainingBudget, 0)
  })

  ok('FIX 1e. Lowering budget below existing basket flags overBudgetBy without deleting item', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f1e', approvalId: 'APV-F1E', original: makeProd({ id: 'o', price: 15 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    sess = updateSessionBudget(sess, { maxBudget: 8 })
    const totals = computeBasketTotals(sess)
    assert.equal(sess.basket.length, 1)
    assert.equal(totals.remainingBudget, -2)
    assert.equal(totals.overBudgetBy, 2)
    assert.equal(totals.withinBudget, false)
  })

  // ==================== FIX 2: FOREIGN CURRENCY MISLABELING ====================
  ok('FIX 2a. EUR 2.67 (Sherpa, France) in AED session NEVER displays AED 2.67', () => {
    const disp = formatPriceEvidenceDisplay({
      amount: 2.67,
      currency: 'EUR',
      shoppingCurrency: 'AED',
      priceEvidence: {
        amount: 2.67,
        currency: null,
        status: 'CURRENCY_MISMATCH',
        source: 'Open Prices',
        observedAt: '2025-01-12',
        store: 'Sherpa',
        location: 'Chamonix-Mont-Blanc, France',
        originalAmount: 2.67,
        originalCurrency: 'EUR',
      },
    })
    assert.equal(disp.primaryLabel, 'EUR 2.67')
    assert.equal(disp.primaryLabel.includes('AED'), false)
    assert.equal(disp.isForeign, true)
    assert.ok(disp.secondaryNote?.includes('Sherpa'))
    assert.ok(disp.secondaryNote?.includes('Local AED price unverified'))
  })

  ok('FIX 2b. INR 120 in AED, USD 5 in GBP, unknown currency & missing price all preserve provenance', () => {
    assert.equal(formatPriceEvidenceDisplay({ amount: 120, currency: 'INR', shoppingCurrency: 'AED' }).primaryLabel, 'INR 120.00')
    assert.equal(formatPriceEvidenceDisplay({ amount: 5, currency: 'USD', shoppingCurrency: 'GBP' }).primaryLabel, 'USD 5.00')
    const unk = formatPriceEvidenceDisplay({ amount: 9.5, currency: null, shoppingCurrency: 'AED' })
    assert.equal(unk.isUnknownCurrency, true)
    assert.equal(unk.primaryLabel.includes('AED'), false)
    assert.ok(unk.secondaryNote?.includes('Price currency unavailable'))
    const miss = formatPriceEvidenceDisplay({ amount: null, currency: null, shoppingCurrency: 'AED' })
    assert.equal(miss.isMissing, true)
    assert.ok(miss.secondaryNote?.includes('Price unavailable'))
  })

  ok('FIX 2c. Confirmed local AED 10 price retains EUR 2.67 foreign reference', () => {
    const disp = formatPriceEvidenceDisplay({
      amount: 10,
      currency: 'AED',
      shoppingCurrency: 'AED',
      priceEvidence: {
        amount: 10,
        currency: 'AED',
        status: 'USER_CONFIRMED',
        source: 'User',
        observedAt: '2026-12-23T00:00:00Z',
        originalAmount: 2.67,
        originalCurrency: 'EUR',
      },
    })
    assert.equal(disp.primaryLabel, 'AED 10.00')
    assert.equal(disp.isForeign, false)
    assert.ok(disp.secondaryNote?.includes('EUR 2.67'))
  })

  // ==================== FIX 3: ACTIVE BASKET SAVINGS ====================
  ok('FIX 3a. Original AED 21 -> AED 10 savings AED 11; remove -> current savings AED 0 (history separate)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f3a', approvalId: 'APV-F3A', original: makeProd({ id: 'o', price: 21 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    assert.equal(computeBasketTotals(sess).verifiedSavings, 11)

    const removed = removeBasketItem(sess, 'r')
    const totals = computeBasketTotals(removed)
    assert.equal(totals.totalItems, 0)
    assert.equal(totals.verifiedTotal, 0)
    assert.equal(totals.remainingBudget, 12)
    assert.equal(totals.verifiedSavings, 0, 'Empty basket MUST show 0 current verified savings!')
    assert.equal(totals.historicalSavingsTotal, 11, 'Audit history remains accessible separately')
  })

  ok('FIX 3b. Clear basket & undo replacement reset current savings to 0', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 20, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f3b', approvalId: 'APV-F3B', original: makeProd({ id: 'o', price: 21 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    assert.equal(computeBasketTotals(clearBasket(sess)).verifiedSavings, 0)
    assert.equal(computeBasketTotals(undoLastReplacement(sess)).verifiedSavings, 0)
  })

  ok('FIX 3c. Chained replacement AED 21 -> AED 15 -> AED 10 equals AED 11 (NO double-counting!)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const orig = makeProd({ id: 'root_21', name: 'Orig Biscuit 21', price: 21 })
    const repA = makeProd({ id: 'rep_15', name: 'Rep A Biscuit 15', price: 15 })
    const repB = makeProd({ id: 'rep_10', name: 'Rep B Biscuit 10', price: 10 })

    sess = applyApprovedSwapToBasket(sess, {
      opId: 'ch1', approvalId: 'APV-CH1', original: orig, replacement: repA,
      replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    assert.equal(computeBasketTotals(sess).verifiedSavings, 6)

    sess = applyApprovedSwapToBasket(sess, {
      opId: 'ch2', approvalId: 'APV-CH2', original: repA, replacement: repB,
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    assert.equal(computeBasketTotals(sess).verifiedSavings, 11, 'Must NOT double count (6 + 5 = 11, not 17!)')
  })

  ok('FIX 3d. Extra units beyond original baseline do NOT invent fake savings', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 30, [])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'f3d', approvalId: 'APV-F3D', original: makeProd({ id: 'o', price: 21 }), replacement: makeProd({ id: 'r', price: 10 }),
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', quantity: 1,
    }).session
    sess = updateBasketQuantityWithValidation(sess, 'r', 1).session
    assert.equal(sess.basket[0].quantity, 2)
    assert.equal(computeBasketTotals(sess).verifiedSavings, 11, 'Savings stay based on originalBaselineQty=1, not qty=2!')
  })

  // ==================== FIX 4: BUDGET-AWARE GUARDIAN RESCUE CLASSIFICATION ====================
  ok('FIX 4. Canonical eligibility accurately classifies foreign currency, missing price, over-budget, allergen, and eligible', () => {
    const base = { id: 'x', name: 'Biscuit', ingredients: 'oat flour, cocoa', allergenStatement: 'Contains: Oats.', labelComplete: true, evidenceSource: 'OFF' }
    assert.equal(
      classifyCanonicalEligibility({ ...base, price: 2.67, currency: 'EUR', priceEvidence: { amount: 2.67, currency: null, status: 'CURRENCY_MISMATCH', source: 'OP', observedAt: '2025-01-01', originalAmount: 2.67, originalCurrency: 'EUR' } }, [], 'AED', 1),
      'CURRENCY_MISMATCH'
    )
    assert.equal(
      classifyCanonicalEligibility({ ...base, price: undefined, currency: undefined, priceEvidence: null }, [], 'AED', 1),
      'NEEDS_PRICE'
    )
    assert.equal(
      classifyCanonicalEligibility({ ...base, price: 14, currency: 'AED', priceEvidence: { amount: 14, currency: 'AED', status: 'USER_CONFIRMED', source: 'User', observedAt: '2026-12-23' } }, [], 'AED', 1),
      'OVER_BUDGET'
    )
    assert.equal(
      classifyCanonicalEligibility({ ...base, ingredients: 'wheat, milk', allergenStatement: 'Contains: Milk.', price: 1, currency: 'AED' }, ['milk'], 'AED', 5),
      'ALLERGEN_CONFLICT'
    )
    assert.equal(
      classifyCanonicalEligibility({ ...base, price: 1, currency: 'AED', priceEvidence: { amount: 1, currency: 'AED', status: 'USER_CONFIRMED', source: 'User', observedAt: '2026-12-23' } }, [], 'AED', 1),
      'ELIGIBLE'
    )
  })

  ok('Legacy v2.3.2 session migrates cleanly into v2.3.7 preserving active savings baseline', () => {
    const migrated = migrateLegacySession({
      version: '2.3.2',
      sessionId: 'mig_232',
      revision: 3,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk'],
      basket: [{ id: 'bk_1', productId: 'r1', name: 'Safe Oat', ingredients: 'oats', allergenStatement: 'Contains: Oats.', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'OFF', mode: 'LIVE_MODE', replacedFromName: 'Old', replacedFromPrice: 21 }],
    })
    assert.ok(migrated)
    assert.equal(migrated!.version, '2.3.11')
    assert.equal(computeBasketTotals(migrated!).verifiedSavings, 11)
  })

  console.log(`\n✅ ScanSafe 2.3.11 Final Hotfix Regression Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
