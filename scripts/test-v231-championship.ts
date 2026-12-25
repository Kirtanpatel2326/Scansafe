/**
 * ScanSafe Guardian AI 2.3.10 — Dubai Championship Mandatory Acceptance Suite (Cases A–Q + Extensions)
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import {
  computeCompatibleUnitPrice,
  computeUnitPriceSavings,
  parseQuantityToUnit,
} from '../lib/guardian-agent/price-evidence'
import {
  createApprovalRecord,
  validateApprovalForPersistence,
} from '../lib/guardian-agent/approval'
import { evaluateImageQualityFromMetrics } from '../packages/shared/analysis/image-quality'
import {
  applyScanFailure,
  applyScanResult,
  beginNewScanSession,
  createEmptyScanState,
} from '../packages/shared/analysis/scan-session'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  switchSessionMode,
  undoLastReplacement,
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

const makeLiveProd = (over: Partial<SwapProductInput>): SwapProductInput => ({
  id: 'live_default',
  name: 'Unfamiliar Supermarket Biscuit',
  brand: 'RealBrand',
  ingredients: 'wheat flour, cocoa, sugar, sunflower oil',
  allergenStatement: 'Contains: Wheat.',
  labelComplete: true,
  evidenceSource: 'Open Food Facts Public Knowledgebase',
  sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
  verificationStatus: 'CROWDSOURCED_COMMUNITY',
  evidenceLimitations: ['Crowdsourced public record.'],
  currency: 'AED',
  ...over,
})

async function main() {
  const root = path.resolve(__dirname, '..')

  // Version 2.3.10 consistency
  ok('Version 2.3.10 consistent across all manifests & Android/iOS build numbers', () => {
    assert.equal(APP_VERSION, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).version, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8')).version, '2.3.10')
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

  // A. Scan Product A priced AED 25 -> Scan Product B without price -> B never inherits AED 25
  ok('A. Product B without price never inherits Product A AED 25', () => {
    const sA = applyScanResult('r1', 'r1', { name: 'Prod A', price: 25, priceCurrency: 'AED', ingredients: 'oats', allergenStatement: 'Contains: Oats.' }, beginNewScanSession('r1')).state
    assert.equal(sA.price, 25)
    assert.equal(sA.priceCurrency, 'AED')
    const sB = applyScanResult('r2', 'r2', { name: 'Prod B', ingredients: 'cocoa', allergenStatement: 'Contains: Milk.' }, beginNewScanSession('r2')).state
    assert.equal(sB.price, null)
    assert.equal(sB.priceCurrency, null)
    assert.equal(sB.labelComplete, false)
  })

  // B. Real product containing egg -> excluded with evidence (English, French & Arabic)
  ok('B. Egg conflict excluded across English, French (œufs) & Arabic (بيض)', () => {
    for (const ing of ['wheat, sugar, egg white', 'farine de blé, œufs frais', 'دقيق القمح، سكر، بيض']) {
      const ev = evaluateDeterministicSafety(
        makeLiveProd({ id: `egg_${ing.length}`, ingredients: ing, allergenStatement: 'See ingredients.' }),
        ['egg'],
        30,
        'AED'
      )
      assert.equal(ev.status, 'excluded', `Expected excluded for "${ing}"`)
      assert.equal(ev.allergenStatus, 'CONTAINS')
    }
  })

  // Real Bjorg bug caught live in 2.3.0: French precautionary "Peut contenir ... des œufs"
  ok('B2. French precautionary cross-contact "Peut contenir du soja, des œufs" caught even when EN tag misses eggs', () => {
    const ev = evaluateDeterministicSafety(
      makeLiveProd({
        id: 'off_3229820100234',
        name: 'Fourrés Chocolat Noir',
        ingredients: 'Farine de blé, chocolat noir, Peut contenir du soja, des œufs, des fruits à coque.',
        allergenStatement: 'Contains / May Contain: gluten, milk, soybeans',
        price: 15,
        currency: 'AED',
      }),
      ['egg'],
      25,
      'AED'
    )
    assert.equal(ev.status, 'excluded')
    assert.equal(ev.allergenStatus, 'MAY_CONTAIN')
  })

  // C. Smart Swap uses actual scanned original product (never hardcoded synthetic biscuit)
  ok('C. Live Smart Swap uses actual scanned product, not synthetic fixture', () => {
    const realOrig = makeLiveProd({
      id: 'real_orig_999',
      name: 'Supermarket Choco Bar 999',
      ingredients: 'sugar, cocoa, whole egg powder',
      allergenStatement: 'Contains: Egg.',
      price: 22,
      currency: 'AED',
    })
    const res = runGuardianSmartSwap({
      runId: 'test-live-orig',
      mode: 'LIVE_PRODUCT',
      originalProduct: realOrig,
      pass1Candidates: [],
      constraints: ['egg'],
      currency: 'AED',
      maxBudget: 25,
    })
    assert.equal(res.originalEvaluation.id, 'real_orig_999')
    assert.equal(res.originalEvaluation.name, 'Supermarket Choco Bar 999')
    assert.equal(res.recommended.length, 0)
  })

  // D. Zero synthetic product ever appears in live results
  ok('D. Empty live provider pool yields zero synthetic products', () => {
    const res = runGuardianSmartSwap({
      runId: 'test-no-synth',
      mode: 'LIVE_PRODUCT',
      originalProduct: makeLiveProd({ id: 'orig_d', price: 20 }),
      pass1Candidates: [],
      pass2Candidates: [],
      constraints: ['egg'],
      currency: 'AED',
      maxBudget: 30,
    })
    assert.equal(res.recommended.length, 0)
    assert.equal(res.researchLeads.length, 0)
    assert.equal(res.excluded.length, 0)
  })

  // E & F. Candidate without price stays unverified; entering confirmed price immediately re-evaluates!
  ok('E/F. Missing price stays needs_review; adding confirmed price immediately upgrades to candidate', () => {
    const orig = makeLiveProd({ id: 'orig_ef', ingredients: 'cocoa, egg', allergenStatement: 'Contains: Egg.', price: 20, quantityText: '200g' })
    const unpriced = makeLiveProd({ id: 'cand_ef', name: 'Oat Cocoa Biscuit', price: undefined, currency: undefined, quantityText: '200g' })
    const r1 = runGuardianSmartSwap({ runId: 'ef1', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [unpriced], constraints: ['egg'], currency: 'AED', maxBudget: 25 })
    assert.equal(r1.recommended.length, 0)
    assert.equal(r1.researchLeads.length, 1)
    assert.equal(r1.researchLeads[0].priceEvidenceStatus, 'PRICE_MISSING')

    const confirmed: SwapProductInput = { ...unpriced, price: 14, currency: 'AED', priceProvenance: 'USER_CONFIRMED_PRICE' }
    const r2 = runGuardianSmartSwap({ runId: 'ef2', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [confirmed], constraints: ['egg'], currency: 'AED', maxBudget: 25 })
    assert.equal(r2.recommended.length, 1)
    assert.equal(r2.recommended[0].priceEvidenceStatus, 'USER_CONFIRMED')
    assert.equal(r2.recommended[0].savingsAmount, 6)
    assert.equal(r2.recommended[0].unitPriceDisplay, 'AED 7.00 / 100g (AED 70.00 / kg)')
    assert.equal(r2.recommended[0].unitPriceSavingsLabel, 'Saves AED 3.00 / 100g')
  })

  // G. INR product during AED mission -> CURRENCY_MISMATCH, zero silent relabeling
  ok('G. INR product in AED mission stays CURRENCY_MISMATCH', () => {
    const orig = makeLiveProd({ id: 'orig_g', name: 'Original AED Biscuit', price: 20, currency: 'AED' })
    const inrCand = makeLiveProd({ id: 'cand_inr', name: 'Imported INR Biscuit', price: 120, currency: 'INR' })
    const res = runGuardianSmartSwap({ runId: 'g1', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [inrCand], constraints: ['egg'], currency: 'AED', maxBudget: 25 })
    assert.equal(res.recommended.length, 0)
    assert.equal(res.researchLeads[0].priceEvidenceStatus, 'CURRENCY_MISMATCH')
    assert.equal(res.researchLeads[0].savingsAmount, null)
  })

  // H. Live replanning runs in LIVE_PRODUCT mode (no longer gated to GUIDED_DEMO!)
  ok('H. Live replanning executes in LIVE_PRODUCT mode when Pass 1 has shortfall', () => {
    const orig = makeLiveProd({ id: 'orig_h', ingredients: 'egg, flour', allergenStatement: 'Contains: Egg.', price: 20 })
    const pass1 = [makeLiveProd({ id: 'p1_only', name: 'Pass 1 Oat Biscuit', price: 15, currency: 'AED' })]
    const pass2 = [
      makeLiveProd({ id: 'p2_a', name: 'Pass 2 Dark Biscuit', price: 17, currency: 'AED' }),
      makeLiveProd({ id: 'p2_b', name: 'Pass 2 Cocoa Biscuit', price: 19, currency: 'AED' }),
    ]
    const res = runGuardianSmartSwap({
      runId: 'h1',
      mode: 'LIVE_PRODUCT',
      originalProduct: orig,
      pass1Candidates: pass1,
      pass2Candidates: pass2,
      constraints: ['egg'],
      currency: 'AED',
      maxBudget: 25,
      targetCount: 3,
      enableReplanning: true,
    })
    assert.equal(res.replanningTriggered, true)
    assert.equal(res.recommended.length, 3)
  })

  // I, K, O. Connected Basket update, persistence roundtrip, undo & double-click idempotency
  ok('I/K/O. Basket updates once on duplicate opId, persists JSON, and supports undo', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 100, ['egg'])
    const orig = makeLiveProd({ id: 'orig_i', name: 'Old Egg Biscuit', price: 20, currency: 'AED' })
    const rep = makeLiveProd({ id: 'rep_i', name: 'New Oat Biscuit', price: 14, currency: 'AED' })
    const r1 = applyApprovedSwapToBasket(sess, {
      opId: 'op_same_click',
      approvalId: 'apv_1',
      original: orig,
      replacement: rep,
      replacementPrice: 14,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User confirmed',
    })
    assert.equal(r1.applied, true)
    sess = r1.session

    // Double-click with identical opId MUST be ignored
    const r2 = applyApprovedSwapToBasket(sess, {
      opId: 'op_same_click',
      approvalId: 'apv_1',
      original: orig,
      replacement: rep,
      replacementPrice: 14,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User confirmed',
    })
    assert.equal(r2.applied, false)
    assert.equal(r2.session.basket.length, 1)
    assert.equal(r2.session.basket[0].quantity, 1)

    const totals = computeBasketTotals(sess)
    assert.equal(totals.verifiedTotal, 14)
    assert.equal(totals.verifiedSavings, 6)
    assert.equal(totals.remainingBudget, 86)

    // Serialize/deserialize simulation
    const restored = JSON.parse(JSON.stringify(sess))
    assert.equal(restored.basket[0].productId, 'rep_i')

    const undone = undoLastReplacement(sess)
    assert.equal(undone.basket.length, 0)
  })

  // J. Changing budget or restriction invalidates approval snapshot
  ok('J. Approval invalidated on budget or restriction change', () => {
    const snap = {
      userId: 'u1',
      runId: 'run1',
      goal: 'Swap biscuit',
      productIds: ['rep_i'],
      evidenceVersions: ['v2.3.7'],
      constraints: ['egg'],
      budget: 25,
      budgetOperator: 'lte' as const,
      budgetScope: 'per_item' as const,
      currency: 'AED' as const,
      shortlist: ['rep_i'],
      totalMinor: 1400,
    }
    const apv = createApprovalRecord(snap)
    assert.equal(validateApprovalForPersistence(apv, snap).ok, true)
    assert.equal(validateApprovalForPersistence(apv, { ...snap, budget: 20 }).ok, false)
    assert.equal(validateApprovalForPersistence(apv, { ...snap, constraints: ['egg', 'milk'] }).ok, false)
  })

  // L. Disconnected provider / OCR failure clears state cleanly without fabricating
  ok('L. Failed OCR clears previous product without inventing fallback', () => {
    const prev = applyScanResult('r1', 'r1', { name: 'Old', price: 25, priceCurrency: 'AED' }, createEmptyScanState('r1')).state
    const failed = applyScanFailure('r2', 'r2', 'Provider unavailable', prev)
    assert.equal(failed.accepted, true)
    assert.equal(failed.state.price, null)
    assert.equal(failed.state.name, '')
    assert.equal(failed.state.verificationStatus, 'error')
  })

  // M. Mode switch clears incompatible synthetic items
  ok('M. Switching GUIDED_DEMO -> LIVE_MODE clears synthetic basket & scanned product', () => {
    let sess = createInitialShoppingSession('GUIDED_DEMO', 'AED', 100, ['egg'])
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'demo_op',
      approvalId: 'demo_apv',
      original: makeLiveProd({ id: 'syn_orig', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', price: 18 }),
      replacement: makeLiveProd({ id: 'syn_rep', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', price: 14 }),
      replacementPrice: 14,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'Synthetic fixture',
    }).session
    assert.equal(sess.basket.length, 1)
    const live = switchSessionMode(sess, 'LIVE_MODE')
    assert.equal(live.basket.length, 0)
    assert.equal(live.activeScannedProduct, null)
  })

  // P. Incomplete/negative marketing claim ("eggless", "no added egg") stays conservative
  ok('P. Unverified negative claim ("eggless" / "no added egg") stays needs_review, never auto-approved', () => {
    for (const txt of ['eggless cocoa cake', 'biscuit with no added egg', 'egg-free pasta']) {
      const ev = evaluateDeterministicSafety(
        makeLiveProd({ id: `neg_${txt.length}`, ingredients: txt, allergenStatement: 'Not verified.', price: 15, currency: 'AED' }),
        ['egg'],
        25,
        'AED'
      )
      assert.equal(ev.status, 'needs_review', `Expected needs_review for "${txt}"`)
      assert.equal(ev.allergenStatus, 'CONFLICTING')
    }
  })

  // Compatible unit-price comparison refuses g vs ml comparison
  ok('Unit price parser handles Arabic quantities & blocks g vs ml mismatch', () => {
    const qMass = parseQuantityToUnit('٢٠٠ غ')
    const qVol = parseQuantityToUnit('250 ml')
    assert.equal(qMass?.kind, 'mass_g')
    assert.equal(qMass?.baseAmount, 200)
    assert.equal(qVol?.kind, 'volume_ml')
    const u1 = computeCompatibleUnitPrice(14, 'AED', qMass)
    const u2 = computeCompatibleUnitPrice(14, 'AED', qVol)
    assert.equal(computeUnitPriceSavings(u1, u2), null)
  })

  // Image quality heuristics
  ok('Image quality flags blurry/dark/glare images & accepts crisp photo', () => {
    assert.equal(evaluateImageQualityFromMetrics({ width: 200, height: 200, meanLuminance: 120, glareRatio: 0.02, darkRatio: 0.02, sharpnessScore: 50 }).status, 'retake')
    assert.equal(evaluateImageQualityFromMetrics({ width: 1200, height: 900, meanLuminance: 120, glareRatio: 0.35, darkRatio: 0.02, sharpnessScore: 50 }).status, 'retake')
    assert.equal(evaluateImageQualityFromMetrics({ width: 1200, height: 900, meanLuminance: 128, glareRatio: 0.02, darkRatio: 0.02, sharpnessScore: 6 }).status, 'retake')
    assert.equal(evaluateImageQualityFromMetrics({ width: 1200, height: 900, meanLuminance: 128, glareRatio: 0.02, darkRatio: 0.02, sharpnessScore: 60 }).status, 'good')
  })

  // Q. Unfamiliar product outside demo catalogue works end-to-end
  ok('Q. Completely unfamiliar supermarket product runs full pipeline', () => {
    const res = runGuardianSmartSwap({
      runId: 'unfamiliar_q',
      mode: 'LIVE_PRODUCT',
      originalProduct: makeLiveProd({
        id: 'barcode_9998887776665',
        barcode: '9998887776665',
        name: 'Random Local Mart Wafer 150g',
        quantityText: '150g',
        ingredients: 'wheat, palm oil, sugar, milk powder, egg yolk',
        allergenStatement: 'Contains: Wheat, Milk, Egg.',
        price: 12,
        currency: 'AED',
      }),
      pass1Candidates: [
        makeLiveProd({
          id: 'alt_q1',
          barcode: '1112223334445',
          name: 'Local Plain Oat Wafer 150g',
          quantityText: '150g',
          ingredients: 'oat flour, sunflower oil, sugar',
          allergenStatement: 'Contains: Oats.',
          price: 10,
          currency: 'AED',
          priceProvenance: 'USER_CONFIRMED_PRICE',
        }),
      ],
      constraints: ['egg', 'milk'],
      currency: 'AED',
      maxBudget: 15,
    })
    assert.equal(res.hasConflict, true)
    assert.equal(res.recommended.length, 1)
    assert.equal(res.recommended[0].savingsAmount, 2)
  })

  console.log(`\n✅ ScanSafe 2.3.10 Mandatory Acceptance Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
