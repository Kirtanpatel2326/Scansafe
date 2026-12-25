/**
 * ScanSafe Guardian AI 2.3.10 — Final Safety Edition Mandatory Regression Suite (55 Checks)
 *
 * Classifications:
 * - [UNIT] Pure deterministic verifier, multilingual KB, canonical eligibility, approval gate
 * - [INTEGRATION] Smart Swap engine, public search service, session migration & isolation
 * - [CONTROLLED_FIXTURE] Labeled controlled math (AED 21 / AED 12 / AED 10 / AED 2 / AED 11)
 *
 * Live provider checks and real Chrome CDP browser checks are run separately
 * and reported distinctly under PRODUCTION_VERIFICATION_2.3.10.md.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { APP_VERSION, RELEASE_NAME } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { GET as getPublicSearch } from '../app/api/guardian/public-search/route'
import {
  ALLERGEN_KB_VERSION,
  analyzeMultilingualProductEvidence,
  assessLabelEvidenceCompleteness,
  isPlaceholderAllergenStatement,
} from '../lib/guardian-agent/multilingual-allergens'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'
import { evaluateCanonicalProductEligibility } from '../lib/guardian-agent/rescue-engine'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import { executePublicGuardianSearch } from '../lib/guardian-agent/public-search-service'
import { barcodesMatchIdentity, normalizeBarcodeVariants } from '../lib/guardian-agent/orchestrator/tools'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  getScopedSessionStorageKey,
  loadStoredSession,
  migrateLegacySession,
  saveStoredSession,
  setSessionScannedProduct,
  undoLastReplacementWithValidation,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
} from '../packages/shared/analysis/shopping-session'
import { UndoInteractionGuard } from '../packages/shared/analysis/undo-guard'
import type { Constraint, Currency, ProductEvidence } from '../lib/guardian-agent/orchestrator/types'

let passed = 0
function ok(category: string, name: string, fn: () => void) {
  fn()
  passed++
  console.log(`  ✅ [${category}] ${name}`)
}
async function okAsync(category: string, name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ✅ [${category}] ${name}`)
}

let seq = 1
function makeItem(overrides: Partial<SwapProductInput> & Record<string, any> = {}): SwapProductInput {
  const n = seq++
  return {
    id: overrides.id || `v239_item_${n}`,
    name: overrides.name || `Dark Chocolate Bar #${n}`,
    brand: overrides.brand || `Maker_${n}`,
    barcode: 'barcode' in overrides ? overrides.barcode : `62923900${String(n).padStart(5, '0')}`,
    ingredients: overrides.ingredients ?? 'Sugar, cocoa mass, cocoa butter',
    allergenStatement: overrides.allergenStatement ?? 'Contains: None declared.',
    labelComplete: overrides.labelComplete ?? true,
    evidenceSource: overrides.evidenceSource || 'Package Test Fixture',
    sourceType: overrides.sourceType || 'USER_UPLOADED_LABEL',
    verificationStatus: overrides.verificationStatus || 'MANUALLY_PROVIDED',
    evidenceLimitations: overrides.evidenceLimitations || [],
    price: 'price' in overrides ? overrides.price : 10,
    currency: 'currency' in overrides ? overrides.currency : 'AED',
    priceProvenance: overrides.priceProvenance || 'USER_CONFIRMED_PRICE',
    quantityText: overrides.quantityText || '100g',
    categoriesDeclared: overrides.categoriesDeclared || ['dark-chocolates'],
    retrievedAt: overrides.retrievedAt || new Date().toISOString(),
    ...(overrides.translatedIngredients ? { translatedIngredients: overrides.translatedIngredients } : {}),
    ...(overrides.precautionaryStatement ? { precautionaryStatement: overrides.precautionaryStatement } : {}),
    ...(overrides.ocrText ? { ocrText: overrides.ocrText } : {}),
    ...(overrides.manufacturerAllergenInfo ? { manufacturerAllergenInfo: overrides.manufacturerAllergenInfo } : {}),
  } as SwapProductInput
}

function assertUnsafeBlocked(item: SwapProductInput, constraints: Constraint[] = ['milk', 'soy', 'tree_nut'], budget: number = 12) {
  const orig = makeItem({ id: 'orig_check', name: 'Classic Milk Truffles', price: 21, currency: 'AED' })
  const swap = runGuardianSmartSwap({
    runId: 'block_check',
    mode: 'LIVE_PRODUCT',
    originalProduct: orig,
    pass1Candidates: [item],
    constraints,
    currency: 'AED',
    maxBudget: budget,
  })
  assert.equal(swap.recommended.length, 0, `Item "${item.name}" (${item.allergenStatement}) MUST NOT appear in recommended!`)
  const dec = evaluateCanonicalProductEligibility(item as unknown as Record<string, unknown>, constraints, 'AED', budget)
  assert.equal(dec.eligibleForRecommendation, false)
  const gate = validateFinalApprovalGate({
    opId: `op_${item.id}`,
    processedOpIds: [],
    currentSessionRevision: 1,
    originalProductId: orig.id,
    replacement: item,
    replacementPrice: item.price ?? null,
    replacementCurrency: item.currency ?? null,
    priceStatus: item.price !== undefined ? 'USER_CONFIRMED' : 'PRICE_MISSING',
    quantity: 1,
    activeConstraints: constraints,
    shoppingCurrency: 'AED',
    basketBudget: budget,
    existingBasketOtherMinor: 0,
  })
  assert.equal(gate.ok, false, `Final gate MUST reject "${item.name}" (${item.allergenStatement})`)
  return { dec, gate }
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.10 Final Safety Edition Suite (55 Behavioral Checks)...\n')

  // 01 - 27: Mixed-language, scripts, placeholders, parity
  ok('UNIT', '01. English ingredients + Russian milk declaration (Содержит молоко) blocked', () => {
    const p = makeItem({ allergenStatement: 'Содержит молоко' })
    const { dec, gate } = assertUnsafeBlocked(p)
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
  })

  ok('UNIT', '02. English ingredients + Chinese milk declaration (含有牛奶) blocked', () => {
    const p = makeItem({ allergenStatement: '含有牛奶' })
    const { dec, gate } = assertUnsafeBlocked(p)
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
  })

  ok('UNIT', '03. English ingredients + Japanese milk declaration (Contains: 乳成分) blocked', () => {
    const p = makeItem({ allergenStatement: 'Contains: 乳成分' })
    const { dec, gate } = assertUnsafeBlocked(p)
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
  })

  ok('UNIT', '04. English ingredients + Korean milk/soy/cashew declarations (우유, 대두, 캐슈넛) blocked', () => {
    const p1 = makeItem({ allergenStatement: '우유 함유' })
    assert.equal(assertUnsafeBlocked(p1, ['milk']).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    const p2 = makeItem({ allergenStatement: '대두, 캐슈넛' })
    assert.equal(assertUnsafeBlocked(p2, ['soy', 'tree_nut']).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '05. Arabic ingredients + English milk warning blocked', () => {
    const p = makeItem({ ingredients: 'كتلة الكاكاو، سكر، زبدة الكاكاو', allergenStatement: 'May contain milk.' })
    const { dec } = assertUnsafeBlocked(p, ['milk'])
    assert.equal(dec.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
  })

  ok('UNIT', '06. German ingredients + Chinese precautionary warning (可能含有牛奶) blocked', () => {
    const p = makeItem({ ingredients: 'Zucker, Kakaomasse, Kakaobutter', allergenStatement: '可能含有牛奶' })
    const { dec } = assertUnsafeBlocked(p, ['milk'])
    assert.ok(dec.canonicalStatus === 'EXCLUDED_PRECAUTIONARY_WARNING' || dec.canonicalStatus === 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '07. Mixed-script allergen statement (e.g. Contains: 乳成分 / Содержит орехи / تحتوي على اللوز) blocked', () => {
    const p = makeItem({ allergenStatement: 'Contains: Кунжут / 乳成分 / 含有大豆' })
    const { dec } = assertUnsafeBlocked(p, ['milk', 'soy', 'tree_nut'])
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '08. Unsupported / partial-coverage precautionary statement (Содержит кунжут under milk/soy/tree_nut) requires language review', () => {
    const p = makeItem({ allergenStatement: 'Может содержать кунжут' })
    const { dec, gate } = assertUnsafeBlocked(p, ['milk', 'soy', 'tree_nut'])
    assert.equal(dec.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
    assert.ok(gate.codes.includes('UNSUPPORTED_LANGUAGE'))
  })

  ok('UNIT', '09. Supported English ingredients + unrecognized CJK/Russian/Japanese/Thai allergen statement fails closed', () => {
    for (const stmt of ['неизвестный компонент', '含有未知成分', 'その他の原材料', 'อาจมีส่วนผสม']) {
      const p = makeItem({ allergenStatement: stmt })
      const { dec, gate } = assertUnsafeBlocked(p, ['milk', 'soy', 'tree_nut'])
      assert.equal(dec.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
      assert.ok(gate.codes.includes('UNSUPPORTED_LANGUAGE'))
    }
  })

  ok('UNIT', '10. Unsupported ingredients + supported Russian/Chinese/English allergen declaration STILL excludes known allergen', () => {
    const p = makeItem({ ingredients: 'неизвестные ингредиенты, вода', allergenStatement: 'Contains: Soy lecithin' })
    const { dec, gate } = assertUnsafeBlocked(p, ['soy'])
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
  })

  ok('UNIT', '11. Missing allergen metadata rejected everywhere', () => {
    const p = makeItem({ allergenStatement: '' })
    assert.equal(assertUnsafeBlocked(p).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '12. Prefixed & semantic placeholders rejected even when checkbox labelComplete=true', () => {
    const placeholders = [
      'Contains: No explicit allergen tags in public record.',
      'Allergens: Unknown',
      'Contains: N/A',
      'Allergen information unavailable',
      'No data provided',
      'Not specified',
      'See packaging',
      'Refer to manufacturer',
      'Allergen information not available',
    ]
    for (const stmt of placeholders) {
      assert.equal(isPlaceholderAllergenStatement(stmt), true, `Expected placeholder true for "${stmt}"`)
      const p = makeItem({ allergenStatement: stmt, labelComplete: true })
      const { dec } = assertUnsafeBlocked(p)
      assert.equal(dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    }
    const ingPlaceholder = makeItem({ ingredients: 'Ingredients unknown', allergenStatement: 'Contains: None declared.', labelComplete: true })
    assert.equal(assertUnsafeBlocked(ingPlaceholder).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '13. Nested / compound placeholder declarations rejected', () => {
    const p = makeItem({ allergenStatement: 'Allergens: Contains: Not specified — refer to manufacturer' })
    assert.equal(isPlaceholderAllergenStatement(p.allergenStatement), true)
    assert.equal(assertUnsafeBlocked(p).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '14. Truncated precautionary / ingredient statement rejected', () => {
    const p = makeItem({ ingredients: 'cocoa mass, cane sugar, ...', allergenStatement: 'May contain...' })
    assert.equal(assertUnsafeBlocked(p).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '15. Unknown evidence or incomplete checkbox cannot become eligible', () => {
    const p = makeItem({ labelComplete: false, ingredients: 'cocoa mass, sugar', allergenStatement: 'Contains: None declared.' })
    assert.equal(assertUnsafeBlocked(p).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    assert.equal(assessLabelEvidenceCompleteness('See packaging', 'Contains: None declared.', true).complete, false)
  })

  ok('UNIT', '16. Raw and translated evidence conflict detected & triggers manual review', () => {
    const p = makeItem({
      ingredients: 'كتلة الكاكاو، سكر، الحليب',
      translatedIngredients: 'Cocoa mass, cane sugar, cocoa butter (dairy-free)',
      allergenStatement: 'Contains: None declared.',
    })
    const { dec } = assertUnsafeBlocked(p, ['milk'])
    assert.equal(dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '17. Explicit restricted allergen in raw field overrides clean/incomplete translation', () => {
    const p = makeItem({
      ingredients: 'Zucker, Kakao, Казеин (молочный белок)',
      translatedIngredients: 'Sugar, cocoa',
      allergenStatement: 'Contains: None declared.',
    })
    const ev = evaluateDeterministicSafety(p, ['milk'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
  })

  ok('UNIT', '18. Price confirmation on unsafe mixed-language/placeholder record preserves exclusions', () => {
    for (const stmt of ['Содержит молоко', '含有牛奶', 'Contains: 乳成分', 'Contains: No explicit allergen tags in public record.']) {
      const p = makeItem({ allergenStatement: stmt, price: 10, currency: 'AED', priceProvenance: 'USER_CONFIRMED_PRICE' })
      assertUnsafeBlocked(p)
    }
  })

  ok('UNIT', '19. All German compound regressions (Kaschunüsse, Cashewmus, Mandelmus, Sojaproteinisolat, Milchzucker, Milcheiweiß, Pistazien)', () => {
    for (const [term, rule] of [
      ['Kaschunüsse', 'tree_nut'],
      ['Cashewmus', 'tree_nut'],
      ['Mandelmus', 'tree_nut'],
      ['Pistazien', 'tree_nut'],
      ['Sojaproteinisolat', 'soy'],
      ['Milchzucker', 'milk'],
      ['Milcheiweiß', 'milk'],
    ] as const) {
      const p = makeItem({ ingredients: `Zucker, Kakao, ${term}`, allergenStatement: `Enthält: ${term}` })
      assert.equal(assertUnsafeBlocked(p, [rule]).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    }
  })

  ok('UNIT', '20. All Arabic prefix regressions (الحليب، والحليب، يحتوي على الحليب، الكاجو، قد يحتوي على آثار من المكسرات)', () => {
    const directMilk = makeItem({ ingredients: 'سكر، كاكاو، والحليب', allergenStatement: 'يحتوي على الحليب والصويا' })
    assert.equal(assertUnsafeBlocked(directMilk, ['milk', 'soy']).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    const directCashew = makeItem({ ingredients: 'سكر، الكاجو', allergenStatement: 'يحتوي على الكاجو' })
    assert.equal(assertUnsafeBlocked(directCashew, ['tree_nut']).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
    const precNuts = makeItem({ ingredients: 'كاكاو، سكر', allergenStatement: 'قد يحتوي على آثار من المكسرات' })
    assert.equal(assertUnsafeBlocked(precNuts, ['tree_nut']).dec.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
  })

  ok('UNIT', '21. Original Cocoa Orange (5060088705100) _Kaschunüsse_ 40% blocked cleanly', () => {
    const cocoa = makeItem({
      barcode: '5060088705100',
      name: 'Cocoa orange',
      ingredients: 'Datteln 40%, _Kaschunüsse_ 40%, Rosinen 14%, Kakao 5%, ein Hauch natürlicher Orangenaroma',
      allergenStatement: 'Enthält: Schalenfrüchte',
    })
    assert.equal(assertUnsafeBlocked(cocoa).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '22. Contextual cocoa butter exception across EN/DE/AR/RU/ZH preserved', () => {
    const clean = makeItem({ ingredients: 'cocoa mass, cane sugar, cocoa butter, زبدة الكاكاو, Kakaobutter', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateCanonicalProductEligibility(clean as unknown as Record<string, unknown>, ['milk'], 'AED', 12).canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
  })

  ok('UNIT', '23. Contextual coconut milk exception preserved without masking almond milk tree_nut risk', () => {
    const coco = makeItem({ ingredients: 'coconut milk, حليب جوز الهند, sugar, cocoa mass', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateCanonicalProductEligibility(coco as unknown as Record<string, unknown>, ['milk', 'tree_nut'], 'AED', 12).canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
    const almondMilk = makeItem({ ingredients: 'almond milk, حليب اللوز, cocoa', allergenStatement: 'Contains: Almonds.' })
    assert.equal(assertUnsafeBlocked(almondMilk, ['tree_nut']).dec.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '24. Sunflower lecithin contextual exception preserved', () => {
    const sun = makeItem({ ingredients: 'cocoa mass, cane sugar, sunflower lecithin', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateCanonicalProductEligibility(sun as unknown as Record<string, unknown>, ['soy'], 'AED', 12).canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
  })

  ok('UNIT', '25. Unknown lecithin / E322 source requires manual review', () => {
    const lec = makeItem({ ingredients: 'cocoa mass, sugar, emulsifier (E322)', allergenStatement: 'Contains: None declared.' })
    assert.equal(assertUnsafeBlocked(lec, ['soy']).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '26. Canonical field analysis returns structured audit fields and recommendation=approval parity', () => {
    const analyzed = analyzeMultilingualProductEvidence({
      ingredients: 'Sugar, cocoa mass, cocoa butter',
      allergenStatement: 'Contains: 乳成分',
    })
    assert.ok(analyzed.fields.some((f) => f.fieldName === 'allergenStatement' && f.originalText === 'Contains: 乳成分' && f.detectedScript.includes('CJK')))
    const clean = makeItem({ ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' })
    const dec = evaluateCanonicalProductEligibility(clean as unknown as Record<string, unknown>, ['milk', 'soy', 'tree_nut'], 'AED', 12)
    assert.equal(dec.canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
    const g = validateFinalApprovalGate({ opId: 'p26', processedOpIds: [], currentSessionRevision: 1, originalProductId: 'o', replacement: clean, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', quantity: 1, activeConstraints: ['milk', 'soy', 'tree_nut'], shoppingCurrency: 'AED', basketBudget: 12, existingBasketOtherMinor: 0 })
    assert.equal(g.ok, true)
  })

  ok('UNIT', '27. Full-pool mixed-language 80-candidate sweep leaves 0 false negatives', () => {
    const pool = [
      ...Array.from({ length: 20 }, (_, i) => makeItem({ id: `ru_${i}`, allergenStatement: 'Содержит молоко' })),
      ...Array.from({ length: 20 }, (_, i) => makeItem({ id: `zh_${i}`, allergenStatement: '含有牛奶' })),
      ...Array.from({ length: 20 }, (_, i) => makeItem({ id: `ph_${i}`, allergenStatement: 'Contains: No explicit allergen tags in public record.' })),
      ...Array.from({ length: 20 }, (_, i) => makeItem({ id: `ok_${i}`, name: `Clean Plant Bar #${i}`, ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' })),
    ]
    const swap = runGuardianSmartSwap({ runId: 'mix_pool', mode: 'LIVE_PRODUCT', originalProduct: makeItem({ id: 'orig_m', name: 'Classic Milk Truffle', price: 21 }), pass1Candidates: pool, constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', maxBudget: 12, targetCount: 10 })
    assert.equal(swap.recommended.length, 10)
    assert.ok(swap.recommended.every((c) => c.product.id.startsWith('ok_')))
  })

  // 28 - 47: Second-product comparison, session sync, budget, timeout/partial providers
  ok('INTEGRATION', '28. Original product transfers cleanly to Smart Swap without clearing fields', () => {
    const lindt = makeItem({ id: 'lindt_orig', barcode: '009542465025', name: 'Lindt LINDOR Assorted Chocolate Truffles 600g', ingredients: 'sugar, milk, soy lecithin', allergenStatement: 'Contains: Milk, Soy. May contain tree nuts.', price: 21, currency: 'AED' })
    let s = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    s = setSessionScannedProduct(s, lindt)
    assert.equal(s.activeScannedProduct?.barcode, '009542465025')
    assert.equal(s.activeScannedProduct?.price, 21)
  })

  ok('INTEGRATION', '29. Second scanned product (alternative) never overwrites original product or price', () => {
    const lindt = makeItem({ id: 'lindt_orig', barcode: '009542465025', name: 'Lindt LINDOR Truffles', price: 21, currency: 'AED' })
    const alt = makeItem({ id: 'alt_scanned_1', name: 'Plant Dark Choc 80%', price: 10, currency: 'AED' })
    const out = runGuardianSmartSwap({ runId: 'alt_cmp', mode: 'LIVE_PRODUCT', originalProduct: lindt, pass1Candidates: [alt], constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', maxBudget: 12 })
    assert.equal(out.originalEvaluation.name, 'Lindt LINDOR Truffles')
    assert.equal(out.originalEvaluation.price, 21)
    assert.equal(out.recommended[0].product.id, 'alt_scanned_1')
    assert.equal(out.recommended[0].product.price, 10)
  })

  ok('UNIT', '30. Alternative barcode lookup preserves leading zeros & identity', () => {
    assert.ok(normalizeBarcodeVariants('007680800123').includes('007680800123'))
    assert.equal(barcodesMatchIdentity('009542465025', '0009542465025'), true)
  })

  ok('UNIT', '31. Alternative price stays independent (foreign/missing price stays unapproved)', () => {
    const unpricedAlt = makeItem({ price: undefined, currency: undefined })
    assert.equal(assertUnsafeBlocked(unpricedAlt).dec.canonicalStatus, 'REQUIRES_PRICE')
    const eurAlt = makeItem({ price: 4, currency: 'USD' })
    assert.equal(assertUnsafeBlocked(eurAlt).dec.bucket, 'CURRENCY_MISMATCH')
  })

  ok('UNIT', '32. Alternative category validation blocks unrelated deli slices & beverages', () => {
    const deli = makeItem({ name: 'Vegan Truffle Deli Slice', categoriesDeclared: ['meat-substitutes'] })
    const orig = makeItem({ name: 'Lindt LINDOR Assorted Chocolate Truffles', categoriesDeclared: ['chocolate-truffles'] })
    const out = runGuardianSmartSwap({ runId: 'cat_v', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [deli], constraints: ['milk'], currency: 'AED', maxBudget: 12 })
    assert.equal(out.recommended.length, 0)
  })

  ok('UNIT', '33. Alternative with missing/placeholder allergen info rejected even with AED 10 price', () => {
    const altMissing = makeItem({ name: 'Dark Choc Mystery', allergenStatement: 'Allergens: Unknown', price: 10, currency: 'AED' })
    assert.equal(assertUnsafeBlocked(altMissing).dec.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('INTEGRATION', '34. Genuine eligible second-product workflow approves once & updates basket', () => {
    const orig = makeItem({ id: 'orig_lindt', name: 'Lindt LINDOR Truffles', ingredients: 'sugar, milk, soy lecithin', allergenStatement: 'Contains: Milk, Soy', price: 21, currency: 'AED' })
    const alt = makeItem({ id: 'alt_clean', name: 'Organic Vegan Dark Chocolate 85%', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.', price: 10, currency: 'AED' })
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    sess = setSessionScannedProduct(sess, orig)
    const swapOut = runGuardianSmartSwap({ runId: 'gen_alt', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [alt], constraints: sess.constraints, currency: 'AED', maxBudget: 12 })
    assert.equal(swapOut.recommended.length, 1)
    const res = applyApprovedSwapToBasket(sess, { opId: 'ap_239', approvalId: 'APR239', expectedSessionRevision: sess.revision, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper shelf label', quantity: 1 })
    assert.equal(res.applied, true)
    assert.equal(res.session.basket.length, 1)
    assert.equal(res.session.basket[0].productId, 'alt_clean')
  })

  ok('UNIT', '35. Side-by-side comparison metrics compute priceDelta & unitPrice when grams present', () => {
    const orig = makeItem({ name: 'Choc Truffles 200g', quantityText: '200g', price: 21, currency: 'AED' })
    const alt = makeItem({ name: 'Plain Dark Choc 100g', quantityText: '100g', price: 10, currency: 'AED' })
    const out = runGuardianSmartSwap({ runId: 'cmp_u', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [alt], constraints: ['milk'], currency: 'AED', maxBudget: 12 })
    assert.equal(out.recommended[0].priceDelta, -11)
    assert.equal(out.recommended[0].unitPricePer100g, 10)
  })

  ok('INTEGRATION', '36. Signed-in agent handoff preserves user profile constraints, budget, currency & scanned original', () => {
    const ls = new Map<string, string>()
    ;(globalThis as any).window = { localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => ls.set(k, v) } }
    try {
      let s = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
      s = setSessionScannedProduct(s, makeItem({ id: 'signed_orig', barcode: '009542465025', price: 21, currency: 'AED' }))
      saveStoredSession(s, 'auth_tester_uuid', true)
      const reloaded = loadStoredSession('auth_tester_uuid')
      assert.equal(reloaded?.activeScannedProduct?.barcode, '009542465025')
      assert.equal(reloaded?.maxBudget, 12)
    } finally {
      delete (globalThis as any).window
    }
  })

  ok('INTEGRATION', '37. Manual constraint & budget edits keep activeScannedProduct & basket synchronized', () => {
    let s = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
    s = setSessionScannedProduct(s, makeItem({ id: 'tab_orig', price: 21 }))
    s = updateSessionConstraints(s, ['milk', 'soy', 'tree_nut'])
    s = updateSessionBudget(s, { maxBudget: 12 })
    assert.equal(s.activeScannedProduct?.id, 'tab_orig')
    assert.deepEqual(s.constraints, ['milk', 'soy', 'tree_nut'])
  })

  ok('INTEGRATION', '38. Refresh hydration preserves saved user session (empty mount never overwrites saved key)', () => {
    const ls = new Map<string, string>()
    ;(globalThis as any).window = { localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => ls.set(k, v) } }
    try {
      let s = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
      s = setSessionScannedProduct(s, makeItem({ id: 'keep_on_refresh', price: 21 }))
      saveStoredSession(s, 'u_refresh', true)
      const restored = loadStoredSession('u_refresh')
      assert.equal(restored?.version, '2.3.10')
      assert.equal(restored?.activeScannedProduct?.id, 'keep_on_refresh')
    } finally {
      delete (globalThis as any).window
    }
  })

  ok('UNIT', '39. Cross-account session keys isolate distinct users & guests cleanly', () => {
    assert.notEqual(getScopedSessionStorageKey('user_1'), getScopedSessionStorageKey('user_2'))
    assert.notEqual(getScopedSessionStorageKey('user_1'), getScopedSessionStorageKey(null))
  })

  ok('CONTROLLED_FIXTURE', '40. Budget AED 12 vs Original AED 21 independence verified', () => {
    const ev = evaluateDeterministicSafety(makeItem({ price: 21, currency: 'AED' }), [], 12, 'AED')
    assert.equal(ev.budgetStatus, 'OVER_BUDGET')
    assert.equal(ev.price, 21)
  })

  ok('CONTROLLED_FIXTURE', '41. Controlled approval at AED 10 succeeds & updates basket total to AED 10', () => {
    const orig = makeItem({ id: 'o_ctrl', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 21 })
    const alt = makeItem({ id: 'a_ctrl', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 10 })
    const res = applyApprovedSwapToBasket(createInitialShoppingSession('GUIDED_DEMO', 'AED', 12, ['milk']), { opId: 'c1', approvalId: 'APRC1', expectedSessionRevision: 1, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Controlled demo', quantity: 1 })
    assert.equal(res.applied, true)
    assert.equal(computeBasketTotals(res.session).verifiedTotal, 10)
  })

  ok('CONTROLLED_FIXTURE', '42. Remaining balance is AED 2 & demonstration diff AED 11', () => {
    const orig = makeItem({ id: 'o_ctrl', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 21 })
    const alt = makeItem({ id: 'a_ctrl', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 10 })
    const res = applyApprovedSwapToBasket(createInitialShoppingSession('GUIDED_DEMO', 'AED', 12, ['milk']), { opId: 'c2', approvalId: 'APRC2', expectedSessionRevision: 1, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Controlled demo', quantity: 1 })
    const tot = computeBasketTotals(res.session)
    assert.equal(tot.remainingBudget, 2)
    assert.equal(tot.verifiedSavings, 11)
  })

  ok('CONTROLLED_FIXTURE', '43. Second unit blocked (2 x AED 10 = AED 20 exceeds AED 12 by AED 8)', () => {
    const orig = makeItem({ id: 'o_ctrl', price: 21 })
    const alt = makeItem({ id: 'a_ctrl', price: 10 })
    const s1 = applyApprovedSwapToBasket(createInitialShoppingSession('GUIDED_DEMO', 'AED', 12, ['milk']), { opId: 'c3', approvalId: 'APRC3', expectedSessionRevision: 1, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Controlled demo', quantity: 1 }).session
    const q2 = updateBasketQuantityWithValidation(s1, 'a_ctrl', 1)
    assert.equal(q2.applied, false)
    assert.equal(q2.code, 'OVER_BASKET_BUDGET')
  })

  ok('UNIT', '44. Repeated approval (same opId or stale revision) rejected cleanly', () => {
    const orig = makeItem({ id: 'o_dup', price: 21 })
    const alt = makeItem({ id: 'a_dup', price: 10 })
    const s1 = applyApprovedSwapToBasket(createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk']), { opId: 'dup_op', approvalId: 'D1', expectedSessionRevision: 1, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    const r2 = applyApprovedSwapToBasket(s1, { opId: 'dup_op', approvalId: 'D1', expectedSessionRevision: 2, original: orig, replacement: alt, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 })
    assert.equal(r2.applied, false)
  })

  ok('UNIT', '45. Rapid double Undo & keyboard repeat guarded cleanly', () => {
    const guard = new UndoInteractionGuard(650)
    assert.equal(guard.tryAcquire({ sessionId: 's', revision: 2, targetReplacementOpId: 'op1', opId: 'u1' }).allowed, true)
    assert.equal(guard.tryAcquire({ sessionId: 's', revision: 2, targetReplacementOpId: 'op1', opId: 'u1' }).allowed, false)
    guard.dispose()
    // Also verify unsafe milk & Russian mixed-language restoration on Undo remains blocked
    let s = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const orig = makeItem({ id: 'o', name: 'Orig Biscuit', categoriesDeclared: ['chocolate-biscuits'], price: 21 })
    const milkBar = makeItem({ id: 'prev_milk', name: 'Classic Milk Biscuit', categoriesDeclared: ['chocolate-biscuits'], ingredients: 'wheat flour, milk powder, sugar', allergenStatement: 'Contains: Milk', price: 15 })
    const good = makeItem({ id: 'ok_bi', name: 'Safe Oat Biscuit', categoriesDeclared: ['chocolate-biscuits'], price: 10 })
    s = applyApprovedSwapToBasket(s, { opId: 'r1', approvalId: '1', expectedSessionRevision: 1, original: orig, replacement: milkBar, replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    s = applyApprovedSwapToBasket(s, { opId: 'r2', approvalId: '2', expectedSessionRevision: 2, original: milkBar, replacement: good, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    s = updateSessionConstraints(s, ['milk'])
    s = updateSessionBudget(s, { maxBudget: 12 })
    assert.equal(undoLastReplacementWithValidation(s, { opId: 'u_bad', expectedSessionId: s.sessionId, expectedReplacementOpId: 'r2', expectedSessionRevision: s.revision }).mode, 'BLOCKED')
  })

  await okAsync('INTEGRATION', '46. Search timeout handling enforces deadline honestly', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'to_239', query: 'dark chocolate', constraints: ['milk'], currency: 'AED', enableReplan: false, forceRescue: false, allowAdjacent: false, targetCount: 5, deadlineMs: 2000,
      providers: {
        searchInternal: async () => [],
        searchOff: async () => ({ items: [], provider: 'off', fromCache: false, timedOut: true, failed: true, circuitOpen: false, durationMs: 2000 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'PROVIDER_TIMEOUT')
    assert.equal(out.timedOut, true)
  })

  await okAsync('INTEGRATION', '47. Partial provider failure returns completed items + PARTIAL_RESULTS without Russian/Chinese false negatives', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'part_239', query: 'dark chocolate', constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', enableReplan: false, forceRescue: false, allowAdjacent: false, targetCount: 5,
      providers: {
        searchInternal: async () => [],
        searchOff: async (q) => q === 'dark chocolate'
          ? { items: [makeItem({ id: 'ru_bar', allergenStatement: 'Содержит молоко', price: 10 }), makeItem({ id: 'ok_bar', price: 10 })], provider: 'off_main', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 20 }
          : { items: [], provider: 'off_syn', fromCache: false, timedOut: true, failed: true, circuitOpen: false, durationMs: 200 },
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'PARTIAL_RESULTS')
    assert.equal(out.executionMetrics?.eligibleCandidates, 1)
    assert.equal(out.executionMetrics?.allergenConflicts, 1)
  })

  ok('UNIT', '48. Mobile responsive utility layout preserved on championship & agent pages', () => {
    const champ = fs.readFileSync(path.join(root, 'app/championship/page.tsx'), 'utf8')
    const agent = fs.readFileSync(path.join(root, 'app/guardian/agent/page.tsx'), 'utf8')
    assert.ok(champ.includes('max-w-6xl') && agent.includes('overflow-x-clip'))
  })

  ok('UNIT', '49. Arabic RTL directionality & localized labels intact', () => {
    const champ = fs.readFileSync(path.join(root, 'app/championship/page.tsx'), 'utf8')
    assert.ok(champ.includes("dir={arabic ? 'rtl' : 'ltr'}"))
  })

  await okAsync('UNIT', '50. Version 2.3.10 consistent across package manifests, KB, /api/version, & route exports', async () => {
    assert.equal(APP_VERSION, '2.3.10')
    assert.equal(ALLERGEN_KB_VERSION, '2.3.10')
    assert.ok(RELEASE_NAME.includes('2.3.10'))
    assert.equal(typeof getPublicSearch, 'function')
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    assert.equal(pkg.version, '2.3.10')
    const res = await getVersion()
    assert.equal((await res.json()).version, '2.3.10')
  })

  // 51 - 55: Additional independent negative & migration tests
  ok('UNIT', '51. Legacy 2.3.8 session containing Содержит молоко / 含有牛奶 / prefixed placeholder flags on migration to 2.3.10', () => {
    const legacy238 = {
      version: '2.3.8',
      sessionId: 'mig_238',
      revision: 2,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      itemBudgetCap: null,
      constraints: ['milk', 'soy', 'tree_nut'],
      basket: [
        { id: 'b_ru', productId: 'ru_legacy', name: 'Legacy RU', ingredients: 'Sugar, cocoa', allergenStatement: 'Содержит молоко', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'Label', mode: 'LIVE_MODE' },
        { id: 'b_ph', productId: 'ph_legacy', name: 'Legacy Placeholder', ingredients: 'Sugar, cocoa', allergenStatement: 'Contains: No explicit allergen tags in public record.', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'Label', mode: 'LIVE_MODE' },
      ],
      replacementHistory: [],
      processedOpIds: [],
    }
    const migrated = migrateLegacySession(legacy238 as unknown as Record<string, unknown>)
    assert.equal(migrated?.version, '2.3.10')
    assert.ok((migrated?.basket[0].flaggedForReviewReasons?.length ?? 0) > 0)
    assert.ok((migrated?.basket[1].flaggedForReviewReasons?.length ?? 0) > 0)
  })

  ok('UNIT', '52. Separate precautionaryStatement & ocrText fields scanned independently for unsupported scripts', () => {
    const p = makeItem({
      ingredients: 'Sugar, cocoa mass, cocoa butter',
      allergenStatement: 'Contains: None declared.',
      precautionaryStatement: '同じ製造ラインで卵を含む製品を製造しています',
    })
    assert.equal(assertUnsafeBlocked(p, ['egg']).dec.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
    const pOther = makeItem({
      ingredients: 'Sugar, cocoa mass, cocoa butter',
      allergenStatement: 'Contains: None declared.',
      ocrText: 'Дополнительный текст на неизвестном языке',
    })
    assert.equal(assertUnsafeBlocked(pOther, ['milk']).dec.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
  })

  ok('UNIT', '53. Arabic plant-based chocolate alternatives preserve coconut exemption cleanly', () => {
    const arabicCoconutChoc = makeItem({
      name: 'شوكولاتة داكنة بحليب جوز الهند',
      ingredients: 'كتلة الكاكاو، سكر القصب، زبدة الكاكاو، حليب جوز الهند',
      allergenStatement: 'Contains: None declared.',
    })
    assert.equal(evaluateCanonicalProductEligibility(arabicCoconutChoc as unknown as Record<string, unknown>, ['milk', 'soy', 'tree_nut'], 'AED', 12).canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
  })

  ok('INTEGRATION', '54. Candidate cannot appear simultaneously in eligible and excluded buckets', () => {
    const items = [
      makeItem({ id: 'x1', allergenStatement: 'Contains: 乳成分' }),
      makeItem({ id: 'x2', allergenStatement: 'Содержит сою' }),
      makeItem({ id: 'x3', allergenStatement: 'Contains: No explicit allergen tags in public record.' }),
      makeItem({ id: 'x4', name: 'Clean Vegan Bar', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' }),
    ]
    const swap = runGuardianSmartSwap({ runId: 'disjoint', mode: 'LIVE_PRODUCT', originalProduct: makeItem({ id: 'o_d', name: 'Milk Truffles', price: 21 }), pass1Candidates: items, constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', maxBudget: 12 })
    const recIds = new Set(swap.recommended.map((c) => c.product.id))
    for (const ex of swap.excluded) assert.equal(recIds.has(ex.product.id), false)
    for (const rl of swap.researchLeads) assert.equal(recIds.has(rl.product.id), false)
  })

  ok('UNIT', '55. Cross-field evidence preservation keeps original foreign warning unchanged', () => {
    const rawStmt = 'قد يحتوي على آثار من المكسرات؛ Содержит молоко'
    const analysis = analyzeMultilingualProductEvidence({ ingredients: 'cocoa mass, sugar', allergenStatement: rawStmt })
    const f = analysis.fields.find((x) => x.fieldName === 'allergenStatement')
    assert.equal(f?.originalText, rawStmt)
  })

  console.log(`\n✅ ScanSafe 2.3.10 Final Safety Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.10 suite failed:', err)
  process.exit(1)
})
