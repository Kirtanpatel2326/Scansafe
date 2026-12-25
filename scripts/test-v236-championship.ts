/**
 * ScanSafe Guardian AI 2.3.10 — Dubai Championship Edition Regression Suite
 *
 * Covers the real-world Lindt LINDOR Assorted Chocolate Truffles (UPC 009542465025)
 * scenario, structured product taxonomy & category relevance, barcode normalization
 * preserving leading zeros, soy/milk/tree-nut allergen checks, unspecified lecithin
 * handling, 8-pass adaptive discovery query generation, duplicate-metric consistency,
 * same-product price preservation, cross-account session isolation, consent persistence,
 * and Smart Swap category tier separation.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { classifyProductTaxonomy, evaluateCategoryRelevance } from '../lib/guardian-agent/category-taxonomy'
import { barcodesMatchIdentity, normalizeBarcodeVariants } from '../lib/guardian-agent/orchestrator/tools'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { generateRescueQueries } from '../lib/guardian-agent/rescue-engine'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  getScopedSessionStorageKey,
  migrateLegacySession,
  saveStoredSession,
  setSessionScannedProduct,
  undoLastReplacementWithValidation,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
  updateSessionSearchPreferences,
} from '../packages/shared/analysis/shopping-session'

let passed = 0
function ok(name: string, fn: () => void) {
  fn()
  passed++
  console.log(`  ✅ ${name}`)
}
async function okAsync(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ✅ ${name}`)
}

const LINDT_TRUFFLE: SwapProductInput = {
  id: 'off_009542465025',
  barcode: '009542465025',
  name: 'Lindt LINDOR Assorted Chocolate Truffles 600g',
  brand: 'Lindt LINDOR',
  ingredients: 'Sugar, vegetable oil (coconut, palm kernel), cocoa butter, milk, chocolate, skim milk, milkfat, soy lecithin (emulsifier), barley malt powder, caramel paste [sugar, cocoa butter, cream, salt], sea salt, artificial flavors. May contain tree nuts.',
  allergenStatement: 'Contains: Milk, Soy. May contain: Tree Nuts.',
  labelComplete: true,
  evidenceSource: 'Open Food Facts / Physical Packaging',
  sourceType: 'USER_UPLOADED_LABEL',
  verificationStatus: 'MANUALLY_PROVIDED',
  evidenceLimitations: [],
  quantityText: '600g',
  price: 21,
  currency: 'AED',
  categoriesDeclared: ['chocolate truffles', 'chocolates'],
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.10 Dubai Championship Suite...\n')

  ok('01. Version 2.3.10 consistent across root, locks, mobile, Expo, Android, and iOS', () => {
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

  await okAsync('02. /api/version returns 2.3.10 ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.version, '2.3.10')
    assert.equal(body.status, 'ok')
  })

  ok('03. UPC 009542465025 preserves leading zeros & matches EAN-13 0009542465025', () => {
    const variants = normalizeBarcodeVariants('009542465025')
    assert.ok(variants.includes('009542465025'))
    assert.ok(variants.includes('0009542465025'))
    assert.equal(barcodesMatchIdentity('009542465025', '0009542465025'), true)
    assert.equal(barcodesMatchIdentity('009542465025', '3046920029759'), false)
  })

  ok('04. Lindt detects milk, milkfat, soy lecithin, AND budget AED 21 > AED 12', () => {
    const ev = evaluateDeterministicSafety(LINDT_TRUFFLE, ['milk', 'soy', 'tree_nut'], 12, 'AED', 'lte')
    assert.equal(ev.status, 'excluded')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.equal(ev.budgetStatus, 'OVER_BUDGET')
    assert.ok(ev.allergenHits.some((h) => h.startsWith('milk:')))
    assert.ok(ev.allergenHits.some((h) => h.startsWith('soy:')))
  })

  ok('05. Tree nut precautionary warning triggers MAY_CONTAIN exclusion when tree_nut restricted', () => {
    const treeNutMayContain: SwapProductInput = {
      id: 'tn_warn',
      name: 'Plain Dark Chocolate 75%',
      ingredients: 'cocoa mass, cane sugar, cocoa butter',
      allergenStatement: 'May contain tree nuts (almonds, hazelnuts).',
      labelComplete: true,
      evidenceSource: 'OFF',
      sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
      verificationStatus: 'CROWDSOURCED_COMMUNITY',
      evidenceLimitations: [],
      price: 10,
      currency: 'AED',
    }
    const ev = evaluateDeterministicSafety(treeNutMayContain, ['tree_nut'], 12, 'AED', 'lte')
    assert.equal(ev.allergenStatus, 'MAY_CONTAIN')
    assert.equal(ev.status, 'excluded')

    // Real-world Open Food Facts German record 4260402482286: "Almonds in dark chocolate : vegan"
    const germanAlmond = evaluateDeterministicSafety(
      {
        id: 'off_4260402482286',
        name: 'Almonds in dark chocolate : vegan',
        ingredients: 'Zartbitterschokolade (58%) (Kakaomasse, Rohrzucker, Kakaobutter, Kakaopulver stark entölt, emulgator : Sojalecithin), blanchierte Mandeln (40%)',
        allergenStatement: 'Contains: nuts, soybeans.',
        labelComplete: true,
        evidenceSource: 'OFF',
        sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
        verificationStatus: 'CROWDSOURCED_COMMUNITY',
        evidenceLimitations: [],
        price: 10,
        currency: 'AED',
      },
      ['milk', 'soy', 'tree_nut'],
      12,
      'AED',
      'lte'
    )
    assert.equal(germanAlmond.allergenStatus, 'CONTAINS')
    assert.equal(germanAlmond.status, 'excluded')
    assert.ok(germanAlmond.allergenHits.some((h) => h.startsWith('soy:')))
    assert.ok(germanAlmond.allergenHits.some((h) => h.startsWith('tree_nut:')))
  })

  ok('06. Unspecified lecithin triggers UNKNOWN review under soy rule, while sunflower lecithin passes', () => {
    const unspec = evaluateDeterministicSafety(
      {
        id: 'lec_u',
        name: 'Dark Chocolate Bar',
        ingredients: 'cocoa mass, sugar, cocoa butter, lecithin',
        allergenStatement: 'Contains: None declared.',
        labelComplete: true,
        evidenceSource: 'OFF',
        sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
        verificationStatus: 'CROWDSOURCED_COMMUNITY',
        evidenceLimitations: [],
        price: 10,
        currency: 'AED',
      },
      ['soy'],
      12,
      'AED'
    )
    assert.equal(unspec.allergenStatus, 'UNKNOWN')
    assert.equal(unspec.status, 'needs_review')

    const sunflower = evaluateDeterministicSafety(
      {
        id: 'lec_s',
        name: 'Dark Chocolate Bar',
        ingredients: 'cocoa mass, sugar, cocoa butter, sunflower lecithin',
        allergenStatement: 'No declared allergens.',
        labelComplete: true,
        evidenceSource: 'OFF',
        sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
        verificationStatus: 'CROWDSOURCED_COMMUNITY',
        evidenceLimitations: [],
        price: 10,
        currency: 'AED',
      },
      ['milk', 'soy', 'tree_nut'],
      12,
      'AED'
    )
    assert.equal(sunflower.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(sunflower.status, 'candidate')
  })

  ok('07. Structured taxonomy rejects culinary truffle deli slices, protein bars, plain nuts, spreads & cosmetics', () => {
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Plant-Based Deli Slice with Black Truffle', categoriesDeclared: ['meat substitutes'] }).tier,
      'INCOMPATIBLE'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Truffle Olive Oil', categoriesDeclared: ['olive oils'] }).tier,
      'INCOMPATIBLE'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'PROTEIN BARS COCOA HAZELNUT' }).tier,
      'INCOMPATIBLE'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Almonds natural' }).tier,
      'INCOMPATIBLE'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Nutella Plant-Based', categoriesDeclared: ['chocolate spreads'] }).tier,
      'INCOMPATIBLE'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Natural deodorant Lavender+sage' }).tier,
      'INCOMPATIBLE'
    )
  })

  ok('08. Chocolate oat drink is TIER_3_ADJACENT (blocked unless allowAdjacentFormats=true)', () => {
    const blocked = evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Chocolate Oat Drink', quantityText: '1L', categoriesDeclared: ['oat drinks'] }, false)
    assert.equal(blocked.tier, 'TIER_3_ADJACENT')
    assert.equal(blocked.allowed, false)

    const allowed = evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Chocolate Oat Drink', quantityText: '1L', categoriesDeclared: ['oat drinks'] }, true)
    assert.equal(allowed.tier, 'TIER_3_ADJACENT')
    assert.equal(allowed.allowed, true)
  })

  ok('09. Ambiguous single-word product without evidence classifies as CATEGORY_UNVERIFIED', () => {
    const tax = classifyProductTaxonomy({ name: 'Truffle Delight' })
    assert.equal(tax.categoryId, 'unknown')
    assert.equal(tax.confidence, 'UNVERIFIED')
    assert.equal(evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Truffle Delight' }).tier, 'CATEGORY_UNVERIFIED')
  })

  ok('10. Chocolate truffles = TIER_1_DIRECT; solid dark chocolate bars = TIER_2_RELATED', () => {
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Dusted Cocoa Truffles', ingredients: 'cocoa mass, sugar, cocoa butter' }).tier,
      'TIER_1_DIRECT'
    )
    assert.equal(
      evaluateCategoryRelevance(LINDT_TRUFFLE, { name: 'Dark Chocolate 85% Cocoa Bar', categoriesDeclared: ['dark chocolates'] }).tier,
      'TIER_2_RELATED'
    )
  })

  ok('11. 8-pass rescue query generator emits category tags, restriction-aware & multilingual chocolate queries', () => {
    const rq = generateRescueQueries('Lindt LINDOR Assorted Chocolate Truffles', 'Lindt', ['milk', 'soy', 'tree_nut'])
    assert.ok(rq.categoryTags.includes('en:chocolate-truffles'))
    assert.ok(rq.categoryTags.includes('en:dark-chocolates'))
    assert.ok(rq.restrictionAwareQueries.some((q) => q.includes('dairy free')))
    assert.ok(rq.restrictionAwareQueries.some((q) => q.includes('soy free')))
    assert.ok(rq.restrictionAwareQueries.some((q) => q.includes('nut free')))
    assert.ok(rq.multilingualQueries.length >= 1)
  })

  ok('12. Smart Swap keeps duplicate counts consistent between server & timeline + separates Tier 3 & incompatible', () => {
    const result = runGuardianSmartSwap({
      runId: 't12_consistency',
      mode: 'LIVE_PRODUCT',
      originalProduct: LINDT_TRUFFLE,
      pass1Candidates: [
        {
          id: 'safe_bar',
          name: 'Plain Dark Chocolate Bar 80%',
          ingredients: 'cocoa mass, cane sugar, cocoa butter, sunflower lecithin',
          allergenStatement: 'No declared allergens.',
          labelComplete: true,
          evidenceSource: 'OFF',
          sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
          verificationStatus: 'CROWDSOURCED_COMMUNITY',
          evidenceLimitations: [],
          price: 10,
          currency: 'AED',
          categoriesDeclared: ['dark chocolates'],
        },
        {
          id: 'deli_slice',
          name: 'Plant-Based Deli Slice with Black Truffle',
          ingredients: 'water, pea protein, black truffle, sunflower oil',
          allergenStatement: 'No declared allergens.',
          labelComplete: true,
          evidenceSource: 'OFF',
          sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
          verificationStatus: 'CROWDSOURCED_COMMUNITY',
          evidenceLimitations: [],
          price: 8,
          currency: 'AED',
          categoriesDeclared: ['meat substitutes'],
        },
        {
          id: 'oat_drink',
          name: 'Chocolate Oat Drink',
          ingredients: 'water, oats, cocoa, cane sugar',
          allergenStatement: 'No declared allergens.',
          labelComplete: true,
          evidenceSource: 'OFF',
          sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
          verificationStatus: 'CROWDSOURCED_COMMUNITY',
          evidenceLimitations: [],
          price: 9,
          currency: 'AED',
          quantityText: '1L',
          categoriesDeclared: ['oat drinks'],
        },
      ],
      externalDuplicatesRemoved: 4,
      externalTotalRaw: 25,
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 12,
      allowAdjacentFormats: false,
    })

    assert.equal(result.duplicatesRemoved, 4)
    assert.ok(result.timeline.some((e) => e.message.includes('4 duplicate(s) removed')))
    assert.deepEqual(result.recommended.map((c) => c.product.id), ['safe_bar'])
    assert.ok(result.excluded.some((c) => c.product.id === 'deli_slice'))
    assert.ok(result.researchLeads.some((c) => c.product.id === 'oat_drink'))
  })

  ok('13. Same-product barcode lookup preserves original price; different product clears price without touching budget', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    sess = setSessionScannedProduct(sess, LINDT_TRUFFLE)
    assert.equal(sess.activeScannedProduct?.price, 21)
    assert.equal(sess.maxBudget, 12)

    // Same product EAN-13 lookup with missing price -> preserves AED 21!
    sess = setSessionScannedProduct(sess, { ...LINDT_TRUFFLE, id: 'off_0009542465025', barcode: '0009542465025', price: undefined })
    assert.equal(sess.activeScannedProduct?.price, 21)
    assert.equal(sess.maxBudget, 12)

    // Different product -> clears AED 21, keeps budget AED 12 & restrictions!
    sess = setSessionScannedProduct(sess, {
      id: 'diff_prod',
      barcode: '3046920029759',
      name: 'Lindt Excellence 85%',
      ingredients: 'cocoa mass, cocoa butter, sugar',
      allergenStatement: 'Contains: None declared.',
      labelComplete: true,
      evidenceSource: 'OFF',
      sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
      verificationStatus: 'CROWDSOURCED_COMMUNITY',
      evidenceLimitations: [],
      price: undefined,
    })
    assert.equal(sess.activeScannedProduct?.price, undefined)
    assert.equal(sess.maxBudget, 12)
    assert.deepEqual(sess.constraints, ['milk', 'soy', 'tree_nut'])
  })

  ok('14. Scoped session storage keys isolate accounts & legacy v2.3.5 migrates cleanly to v2.3.7', () => {
    assert.notEqual(getScopedSessionStorageKey('user_a'), getScopedSessionStorageKey('user_b'))
    assert.notEqual(getScopedSessionStorageKey('user_a'), getScopedSessionStorageKey(null))
    assert.equal(saveStoredSession(createInitialShoppingSession(), 'user_a', false), false)

    const mig = migrateLegacySession({
      version: '2.3.5',
      sessionId: 'mig_235',
      revision: 6,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk', 'soy', 'tree_nut'],
      basket: [],
      replacementHistory: [],
    })
    assert.ok(mig)
    assert.equal(mig!.version, '2.3.10')
    const updated = updateSessionSearchPreferences(mig!, { allowAdjacentFormats: true })
    assert.equal(updated.allowAdjacentFormats, true)
  })

  ok('15. Controlled approval (AED 21 -> AED 10 under AED 12), qty 2 blocked, Undo guarded & safe', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    const safeBar: SwapProductInput = {
      id: 'safe_10',
      name: 'Plain Dark Chocolate Bar',
      ingredients: 'cocoa mass, cane sugar, cocoa butter, sunflower lecithin',
      allergenStatement: 'No declared allergens.',
      labelComplete: true,
      evidenceSource: 'Controlled Test',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: [],
      price: 10,
      currency: 'AED',
      categoriesDeclared: ['dark chocolates'],
    }
    const apv = applyApprovedSwapToBasket(sess, {
      opId: 'op_apv_1', approvalId: 'APV-CTRL', original: LINDT_TRUFFLE, replacement: safeBar,
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Controlled Test',
    })
    assert.equal(apv.applied, true)
    assert.equal(computeBasketTotals(apv.session).remainingBudget, 2)
    assert.equal(computeBasketTotals(apv.session).verifiedSavings, 11)
    // Qty 2 blocked!
    const q2 = updateBasketQuantityWithValidation(apv.session, 'safe_10', 1)
    assert.equal(q2.applied, false)
    // Double-approval blocked!
    const dup = applyApprovedSwapToBasket(apv.session, {
      opId: 'op_apv_1', approvalId: 'APV-CTRL', original: LINDT_TRUFFLE, replacement: safeBar,
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Controlled Test',
    })
    assert.equal(dup.applied, false)
    // Valid remove-only undo succeeds cleanly
    const u = undoLastReplacementWithValidation(updateSessionBudget(updateSessionConstraints(apv.session, ['milk', 'soy', 'tree_nut']), { maxBudget: 12 }))
    assert.equal(u.applied, true)
    assert.equal(u.mode, 'REMOVE_ONLY')
    assert.equal(computeBasketTotals(u.session).verifiedSavings, 0)
  })

  console.log(`\n✅ ScanSafe 2.3.10 Dubai Championship Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
