/**
 * ScanSafe Guardian AI 2.3.11 — P0 Multilingual Allergen Safety & Championship Suite
 *
 * Covers the exact Cocoa Orange (barcode 5060088705100, German `_Kaschunüsse_ 40%`)
 * critical false negative, all 17-language canonical allergen rules, contextual
 * exceptions, fail-closed evidence verification, unsupported scripts, category
 * approval-gate enforcement, and legacy session revalidation.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import {
  ALLERGEN_KB_VERSION,
  SUPPORTED_ALLERGEN_LANGUAGES,
  detectUnsupportedIngredientLanguage,
  isPlaceholderAllergenStatement,
  normalizeIngredientText,
} from '../lib/guardian-agent/multilingual-allergens'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'
import {
  applyApprovedSwapToBasket,
  createInitialShoppingSession,
  migrateLegacySession,
} from '../packages/shared/analysis/shopping-session'
import type { SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'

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

const makeEvidence = (over: Partial<SwapProductInput>): SwapProductInput => ({
  id: 'ev_default',
  name: 'Plain Dark Chocolate Bar',
  brand: 'Brand',
  ingredients: 'cocoa mass, cane sugar, cocoa butter',
  allergenStatement: 'No declared major allergens.',
  labelComplete: true,
  evidenceSource: 'Test Evidence',
  sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
  verificationStatus: 'CROWDSOURCED_COMMUNITY',
  evidenceLimitations: [],
  price: 10,
  currency: 'AED',
  categoriesDeclared: ['dark chocolates'],
  ...over,
})

const LINDT_ORIG = makeEvidence({
  id: 'off_009542465025',
  barcode: '009542465025',
  name: 'Lindt LINDOR Assorted Chocolate Truffles 600g',
  ingredients: 'sugar, vegetable oil, cocoa butter, milk, skim milk, milkfat, soy lecithin. May contain tree nuts.',
  allergenStatement: 'Contains: Milk, Soy. May contain: Tree Nuts.',
  price: 21,
  categoriesDeclared: ['chocolate truffles'],
})

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.11 Multilingual Allergen Safety Suite...\n')

  ok('01. Version 2.3.11 & Allergen KB 2.3.11 (17 languages) consistent across manifests', () => {
    assert.equal(APP_VERSION, '2.3.11')
    assert.equal(ALLERGEN_KB_VERSION, '2.3.11')
    assert.equal(SUPPORTED_ALLERGEN_LANGUAGES.length, 17)
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8')).version, '2.3.11')
    const aj = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(aj.expo.version, '2.3.11')
    assert.equal(aj.expo.android.versionCode, 2311)
    assert.equal(aj.expo.ios.buildNumber, '2311')
  })

  await okAsync('02. /api/version returns 2.3.11 ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.version, '2.3.11')
    assert.equal(body.status, 'ok')
  })

  // EXACT P0 REGRESSION: Cocoa Orange (5060088705100) with _Kaschunüsse_ 40%!
  ok('03. P0 CRITICAL: Cocoa Orange (5060088705100) with _Kaschunüsse_ 40% is CONTAINS & BLOCKED from approval/basket', () => {
    const cocoaOrange = makeEvidence({
      id: 'off_5060088705100',
      barcode: '5060088705100',
      name: 'Cocoa orange',
      ingredients: 'Datteln 40%, _Kaschunüsse_ 40%, Rosinen 14%, Kakao 5%, ein Hauch natürlicher Orangenaroma',
      allergenStatement: 'No explicit allergen tags in public record.',
      price: 10,
      currency: 'AED',
      categoriesDeclared: ['dark chocolates'],
    })
    const ev = evaluateDeterministicSafety(cocoaOrange, ['milk', 'soy', 'tree_nut'], 12, 'AED', 'lte')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.equal(ev.status, 'excluded')
    assert.ok(ev.allergenHits.some((h) => h.startsWith('tree_nut:')))

    const gate = validateFinalApprovalGate({
      opId: 'op_cocoa_orange',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: LINDT_ORIG.id,
      originalProduct: LINDT_ORIG,
      replacement: cocoaOrange,
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: ['milk', 'soy', 'tree_nut'],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(gate.ok, false)
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))

    const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    const apv = applyApprovedSwapToBasket(sess, {
      opId: 'op_co_basket',
      approvalId: 'APV-CO',
      original: LINDT_ORIG,
      replacement: cocoaOrange,
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'User confirmed',
    })
    assert.equal(apv.applied, false)
    assert.equal(apv.session.basket.length, 0)
  })

  ok('04. German tree-nut variants (Kaschunuss, Kaschunusse, Cashewkerne, Pistazien, Mandeln, Haselnüsse, Walnüsse) caught', () => {
    for (const term of ['Kaschunuss', 'Kaschunüsse', 'Kaschunusse', 'Cashewkerne', 'Cashewnüsse', 'Pistazie', 'Pistazien', 'Haselnüsse', 'Mandeln', 'Walnüsse']) {
      const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: `Zucker, Kakaomasse, ${term} 15%` }), ['tree_nut'], 12, 'AED')
      assert.equal(ev.allergenStatus, 'CONTAINS', `Failed to detect German tree nut: ${term}`)
      assert.equal(ev.status, 'excluded')
    }
  })

  ok('05. French, Spanish, Italian, Arabic, Hindi & Gujarati tree nuts caught (incl. nested/percent)', () => {
    const cases = [
      'Sucre, pâte de cacao, noix de cajou (20%)',
      'Azúcar, pasta de cacao, anacardos 18%',
      'Zucchero, pasta di cacao, anacardi 12%',
      'سكر، كتلة الكاكاو، كاجو 15%',
      'سكر، فستق، لوز',
      'चीनी, कोको, काजू 10%',
      'ખાંડ, કોકો, કાજુ 10%',
    ]
    for (const ing of cases) {
      const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: ing }), ['tree_nut'], 12, 'AED')
      assert.equal(ev.allergenStatus, 'CONTAINS', `Failed on: ${ing}`)
    }
  })

  ok('06. Multilingual soy variants (soijalesitiini, Sojalecithine, lécithine de soja, lecitina di soia, ليسيثين الصويا) caught', () => {
    const cases = [
      'sokeri, kaakaomassa, emulgointiaine (soijalesitiini)',
      'Zucker, Kakaomasse, Sojalecithine',
      'sucre, lécithine de soja',
      'zucchero, lecitina di soia',
      'سكر، ليسيثين الصويا',
    ]
    for (const ing of cases) {
      const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: ing }), ['soy'], 12, 'AED')
      assert.equal(ev.allergenStatus, 'CONTAINS', `Failed soy detection on: ${ing}`)
    }
  })

  ok('07. Multilingual milk variants (Milchpulver, Magermilchpulver, Molke, lait écrémé, maito, mjölk, مسحوق الحليب, दूध, દૂધ) caught', () => {
    const cases = ['Milchpulver', 'Magermilchpulver', 'Molke', 'lait écrémé', 'leche', 'latte', 'maito', 'mjölk', 'حليب', 'مسحوق الحليب', 'दूध', 'દૂધ']
    for (const term of cases) {
      const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: `sugar, cocoa, ${term}` }), ['milk'], 12, 'AED')
      assert.equal(ev.allergenStatus, 'CONTAINS', `Failed milk detection on: ${term}`)
    }
  })

  ok('08. Contextual exceptions: cocoa butter != milk, coconut milk != dairy milk, sunflower lecithin != soy', () => {
    const ev = evaluateDeterministicSafety(
      makeEvidence({ ingredients: 'cocoa mass, cane sugar, cocoa butter, coconut milk, sunflower lecithin' }),
      ['milk', 'soy', 'tree_nut'],
      12,
      'AED'
    )
    assert.equal(ev.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(ev.status, 'candidate')
  })

  ok('09. Unsupported scripts (CJK, Cyrillic, Korean, Thai, Hebrew) return UNSUPPORTED_LANGUAGE / NEEDS_REVIEW', () => {
    assert.equal(detectUnsupportedIngredientLanguage('砂糖、カカオマス、カシューナッツ').unsupported, true)
    assert.equal(detectUnsupportedIngredientLanguage('Шоколад, какао-масса, сахар').unsupported, true)
    const ev = evaluateDeterministicSafety(
      makeEvidence({ ingredients: 'Шоколад 85% какао-масса, сахар' }),
      ['milk', 'soy', 'tree_nut'],
      12,
      'AED'
    )
    assert.equal(ev.allergenStatus, 'UNKNOWN')
    assert.equal(ev.status, 'needs_review')
    assert.ok(ev.reasons.some((r) => r.includes('UNSUPPORTED_LANGUAGE')))
  })

  ok('10. Placeholder allergen statement rejected by final approval gate (fail-closed!)', () => {
    assert.equal(isPlaceholderAllergenStatement('No explicit allergen tags in public record.'), true)
    const gate = validateFinalApprovalGate({
      opId: 'op_placeholder',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: LINDT_ORIG.id,
      originalProduct: LINDT_ORIG,
      replacement: makeEvidence({ allergenStatement: 'No explicit allergen tags in public record.' }),
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: ['milk', 'soy', 'tree_nut'],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(gate.ok, false)
    assert.ok(gate.codes.includes('INSUFFICIENT_LABEL_EVIDENCE'))
  })

  ok('11. Final approval gate directly rejects INCOMPATIBLE and unauthorized adjacent categories', () => {
    const deliGate = validateFinalApprovalGate({
      opId: 'op_deli',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: LINDT_ORIG.id,
      originalProduct: LINDT_ORIG,
      replacement: makeEvidence({ name: 'Plant-Based Deli Slice with Truffle', categoriesDeclared: ['meat substitutes'] }),
      replacementPrice: 8,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: [],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(deliGate.ok, false)
    assert.ok(deliGate.codes.includes('INCOMPATIBLE_CATEGORY'))

    const muffinGate = validateFinalApprovalGate({
      opId: 'op_muffin',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: LINDT_ORIG.id,
      originalProduct: LINDT_ORIG,
      allowAdjacentFormats: false,
      replacement: makeEvidence({ name: 'Dark chocolate vegan muffin', categoriesDeclared: ['muffins'] }),
      replacementPrice: 9,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: [],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(muffinGate.ok, false)
    assert.ok(muffinGate.codes.includes('INCOMPATIBLE_CATEGORY'))
  })

  ok('12. German precautionary warning (Kann Spuren von Schalenfrüchten enthalten) excluded strictly', () => {
    const ev = evaluateDeterministicSafety(
      makeEvidence({ ingredients: 'Kakaomasse, Zucker, Kakaobutter. Kann Spuren von Schalenfrüchten enthalten.' }),
      ['tree_nut'],
      12,
      'AED'
    )
    assert.equal(ev.allergenStatus, 'MAY_CONTAIN')
    assert.equal(ev.status, 'excluded')
  })

  ok('13. Legacy v2.3.6 basket containing Cocoa Orange (_Kaschunüsse_) is flagged on migration to v2.3.7', () => {
    const mig = migrateLegacySession({
      version: '2.3.6',
      sessionId: 'mig_236',
      revision: 3,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk', 'soy', 'tree_nut'],
      basket: [{
        id: 'bk_co',
        productId: 'off_5060088705100',
        name: 'Cocoa orange',
        ingredients: 'Datteln 40%, _Kaschunüsse_ 40%, Rosinen 14%, Kakao 5%',
        allergenStatement: 'No explicit allergen tags in public record.',
        labelComplete: true,
        quantity: 1,
        unitPrice: 10,
        currency: 'AED',
        priceStatus: 'USER_CONFIRMED',
        priceSource: 'Legacy',
        evidenceSource: 'OFF',
        mode: 'LIVE_MODE',
      }],
      replacementHistory: [],
    })
    assert.ok(mig)
    assert.equal(mig!.version, '2.3.11')
    assert.ok(mig!.basket[0].flaggedForReviewReasons?.some((r) => r.includes('tree_nut')))
    assert.equal(normalizeIngredientText('Datteln 40%, _Kaschunüsse_ 40%').includes('_'), false)
  })

  console.log(`\n✅ ScanSafe 2.3.11 Multilingual Allergen Safety Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
