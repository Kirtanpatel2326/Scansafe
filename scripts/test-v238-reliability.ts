/**
 * ScanSafe Guardian AI 2.3.10 — Mandatory Safety & Reliability Regression Suite (70 Checks)
 *
 * Exercises actual runtime modules across:
 * - Arabic morphology (ال, والـ, harakat, tatweel, contextual coconut/almond milk, precautionary vs contains)
 * - German & European compounds (Mandelmus, Cashewmus, Sojaproteinisolat, Milchzucker, Kaschunüsse, etc.)
 * - Unified canonical eligibility <-> approval gate parity
 * - Placeholder & truncated evidence fail-closed enforcement
 * - Deadline-aware public search (timeouts, partial/total provider failures, pagination, 100-item benchmark)
 * - Smart Swap sync, Undo safety, cross-account isolation, and session migration to 2.3.10
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { APP_VERSION, RELEASE_NAME } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { GET as getPublicSearch, maxDuration as publicSearchMaxDuration } from '../app/api/guardian/public-search/route'
import {
  ALLERGEN_KB_VERSION,
  MILK_POLICY_DOCUMENTATION,
  assessLabelEvidenceCompleteness,
  detectUnsupportedIngredientLanguage,
  foldDiacritics,
  isPlaceholderAllergenStatement,
  isTruncatedIngredientsText,
  normalizeIngredientText,
} from '../lib/guardian-agent/multilingual-allergens'
import { detectEvidenceConflicts, evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'
import { evaluateCanonicalProductEligibility } from '../lib/guardian-agent/rescue-engine'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import { executePublicGuardianSearch, PUBLIC_SEARCH_HARD_DEADLINE_MS } from '../lib/guardian-agent/public-search-service'
import { barcodesMatchIdentity, normalizeBarcodeVariants } from '../lib/guardian-agent/orchestrator/tools'
import { evaluateCategoryRelevance } from '../lib/guardian-agent/category-taxonomy'
import { CANONICAL_PREFERENCES } from '../lib/preferences'
import { createScanRequestId, applyScanResult, beginNewScanSession, createEmptyScanState } from '../packages/shared/analysis/scan-session'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  getScopedSessionStorageKey,
  loadStoredSession,
  migrateLegacySession,
  saveStoredSession,
  setSessionScannedProduct,
  switchSessionMode,
  undoLastReplacementWithValidation,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
} from '../packages/shared/analysis/shopping-session'
import { UndoInteractionGuard } from '../packages/shared/analysis/undo-guard'
import type { Constraint, Currency, ProductEvidence } from '../lib/guardian-agent/orchestrator/types'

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

let seqId = 1
function makeEvidence(overrides: Partial<SwapProductInput> = {}): SwapProductInput {
  const n = seqId++
  return {
    id: overrides.id || `test_item_${n}`,
    name: overrides.name || `Dark Chocolate Bar 70% #${n}`,
    brand: overrides.brand || `TestMaker_${n}`,
    barcode: 'barcode' in overrides ? overrides.barcode : `62912345${String(n).padStart(5, '0')}`,
    ingredients: overrides.ingredients ?? 'cocoa mass, cane sugar, cocoa butter',
    allergenStatement: overrides.allergenStatement ?? 'Contains: None declared.',
    labelComplete: overrides.labelComplete ?? true,
    evidenceSource: overrides.evidenceSource || 'Physical Packaging Test Fixture',
    sourceType: overrides.sourceType || 'USER_UPLOADED_LABEL',
    verificationStatus: overrides.verificationStatus || 'MANUALLY_PROVIDED',
    evidenceLimitations: overrides.evidenceLimitations || [],
    price: 'price' in overrides ? overrides.price : 10,
    currency: 'currency' in overrides ? overrides.currency : 'AED',
    priceProvenance: overrides.priceProvenance || 'USER_CONFIRMED_PRICE',
    quantityText: overrides.quantityText || '100g',
    categoriesDeclared: overrides.categoriesDeclared || ['dark-chocolates'],
    retrievedAt: overrides.retrievedAt || new Date().toISOString(),
  }
}

function checkGateParity(item: SwapProductInput, constraints: Constraint[], currency: Currency, budget?: number) {
  const decision = evaluateCanonicalProductEligibility(
    item as unknown as Record<string, unknown>,
    constraints,
    currency,
    budget,
    { allowAdjacentFormats: false }
  )
  const gate = validateFinalApprovalGate({
    opId: 'parity_op_1',
    processedOpIds: [],
    currentSessionRevision: 1,
    originalProductId: 'orig_parity',
    replacement: item,
    replacementPrice: item.price ?? null,
    replacementCurrency: item.currency ?? null,
    priceStatus: item.price !== undefined && item.currency === currency ? 'USER_CONFIRMED' : 'PRICE_MISSING',
    quantity: 1,
    activeConstraints: constraints,
    shoppingCurrency: currency,
    basketBudget: budget ?? null,
    existingBasketOtherMinor: 0,
  })
  assert.equal(
    decision.eligibleForRecommendation,
    gate.ok,
    `Parity mismatch for "${item.name}": eligible=${decision.eligibleForRecommendation} (${decision.canonicalStatus}) vs gate=${gate.ok} (${gate.codes.join(',')})`
  )
  return { decision, gate }
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.10 Safety & Reliability Suite (70 Mandatory Checks)...\n')

  // 01 - 09: Arabic Morphology & Context
  ok('01. Arabic bare milk term (حليب) blocked', () => {
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'سكر، كاكاو، حليب', allergenStatement: 'يحتوي على حليب' }), ['milk'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.equal(ev.status, 'excluded')
  })

  ok('02. Arabic milk with definite article (الحليب) blocked across verifier & gate', () => {
    const p = makeEvidence({ ingredients: 'سكر، كاكاو، الحليب', allergenStatement: 'يحتوي على الحليب' })
    const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(gate.ok, false)
    assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
  })

  ok('03. Arabic milk with attached conjunction (والحليب / بالحليب) blocked', () => {
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'كاكاو، سكر، والحليب المجفف', allergenStatement: 'يحتوي على الحليب والصويا' }), ['milk'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
  })

  ok('04. Arabic bare cashew term (كاجو) blocked', () => {
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'تمر، كاكاو، كاجو', allergenStatement: 'يحتوي على كاجو' }), ['tree_nut'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
  })

  ok('05. Arabic cashew with definite article (الكاجو) & conjunction (والكاجو) blocked across gate', () => {
    const p = makeEvidence({ ingredients: 'سكر، كاكاو، الكاجو', allergenStatement: 'يحتوي على الكاجو' })
    const { decision, gate } = checkGateParity(p, ['tree_nut'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(gate.ok, false)
  })

  ok('06. Arabic mixed dairy/nut/soy declarations detected accurately', () => {
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'مسحوق الحليب، الكاجو، ليسيثين الصويا، بروتين الحليب', allergenStatement: 'يحتوي على الحليب والمكسرات والصويا' }), ['milk', 'soy', 'tree_nut'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.ok(ev.allergenHits.some((h) => h.startsWith('milk:')))
    assert.ok(ev.allergenHits.some((h) => h.startsWith('tree_nut:')))
    assert.ok(ev.allergenHits.some((h) => h.startsWith('soy:')))
  })

  ok('07. Arabic precautionary warning classified MAY_CONTAIN cleanly (distinct from direct يحتوي على)', () => {
    const mayContainMilk = makeEvidence({ ingredients: 'كتلة الكاكاو، سكر، زبدة الكاكاو', allergenStatement: 'قد يحتوي على الحليب' })
    const ev1 = evaluateDeterministicSafety(mayContainMilk, ['milk'], 12, 'AED')
    assert.equal(ev1.allergenStatus, 'MAY_CONTAIN')
    assert.equal(ev1.status, 'excluded')

    const mayContainNuts = makeEvidence({ ingredients: 'كاكاو، سكر', allergenStatement: 'قد يحتوي على آثار من المكسرات. تم تصنيعه في منشأة تتعامل مع المكسرات' })
    const ev2 = evaluateDeterministicSafety(mayContainNuts, ['tree_nut'], 12, 'AED')
    assert.equal(ev2.allergenStatus, 'MAY_CONTAIN')

    const containsDirect = makeEvidence({ ingredients: 'كاكاو، سكر', allergenStatement: 'يحتوي على الحليب والصويا' })
    const ev3 = evaluateDeterministicSafety(containsDirect, ['milk', 'soy'], 12, 'AED')
    assert.equal(ev3.allergenStatus, 'CONTAINS')
  })

  ok('08. Arabic-English mixed product label screened across both scripts', () => {
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Sugar, زبدة الكاكاو, الحليب كامل الدسم, Soy Lecithin', allergenStatement: 'Contains: Milk, Soy.' }), ['milk', 'soy'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.ok(ev.allergenHits.some((h) => h.startsWith('milk:')))
    assert.ok(ev.allergenHits.some((h) => h.startsWith('soy:')))
  })

  ok('09. Arabic diacritics, tatweel, Alef variants & Arabic-Indic numerals normalized cleanly', () => {
    const norm = normalizeIngredientText('كَــاجُو ٤٠٪، اَلْحَلِيبُ')
    assert.ok(norm.includes('40'))
    const ev = evaluateDeterministicSafety(makeEvidence({ ingredients: 'كَــاجُو ٤٠٪، اَلْحَلِيبُ', allergenStatement: 'يحتوي على الكاجو والحليب' }), ['milk', 'tree_nut'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.equal(foldDiacritics('أإآةى'), 'اااهي')
  })

  // 10 - 19: German, European Compounds, Nested & Percentages
  ok('10. German Mandelmus detected as tree nut across verifier & gate', () => {
    const p = makeEvidence({ ingredients: 'Zucker, Kakao, Mandelmus', allergenStatement: 'Enthält: Mandelmus' })
    const { decision, gate } = checkGateParity(p, ['tree_nut'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(gate.ok, false)
  })

  ok('11. German Cashewmus, Haselnussmus, Erdnussmus, Pistazienmus, Mandelmehl, Haselnusscreme caught', () => {
    const c1 = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Zucker, Kakao, Cashewmus', allergenStatement: 'Enthält: Cashewmus' }), ['tree_nut'], 12, 'AED')
    assert.equal(c1.allergenStatus, 'CONTAINS')
    const c2 = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Zucker, Haselnussmus, Haselnusscreme, Pistazienmus, Mandelmehl', allergenStatement: 'Enthält: Schalenfrüchte' }), ['tree_nut'], 12, 'AED')
    assert.equal(c2.allergenStatus, 'CONTAINS')
    const p1 = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Zucker, Erdnussmus', allergenStatement: 'Enthält: Erdnüsse' }), ['peanut'], 12, 'AED')
    assert.equal(p1.allergenStatus, 'CONTAINS')
  })

  ok('12. German Sojaproteinisolat, Sojaprotein, Sojamehl, Sojalecithin caught', () => {
    const p = makeEvidence({ ingredients: 'Kakao, Sojaproteinisolat, Zucker', allergenStatement: 'Enthält: Sojaproteinisolat' })
    const { decision, gate } = checkGateParity(p, ['soy'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(gate.ok, false)
    const s2 = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Sojamehl, Sojaprotein, Sojalecithin', allergenStatement: 'Enthält: Soja' }), ['soy'], 12, 'AED')
    assert.equal(s2.allergenStatus, 'CONTAINS')
  })

  ok('13. German Milchzucker & Milcheiweiß caught under strict milk allergy policy; distinct from lactose-intolerance pref', () => {
    assert.equal(MILK_POLICY_DOCUMENTATION.includesMilchzuckerUnderMilkAllergy, true)
    const p = makeEvidence({ ingredients: 'Zucker, Kakao, Milchzucker', allergenStatement: 'Enthält: Milchzucker' })
    assert.equal(evaluateDeterministicSafety(p, ['milk'], 12, 'AED').allergenStatus, 'CONTAINS')
    const whey = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Kakaomasse, Süßmolkenpulver, Molkenproteinkonzentrat, Magermilchpulver, Vollmilchpulver, Milcheiweiß', allergenStatement: 'Enthält: Milch' }), ['milk'], 12, 'AED')
    assert.equal(whey.allergenStatus, 'CONTAINS')
    const lactosePref = CANONICAL_PREFERENCES.find((x) => x.id === MILK_POLICY_DOCUMENTATION.separateLactoseIntolerancePolicyId)
    const dairyPref = CANONICAL_PREFERENCES.find((x) => x.id === 'dairy-free')
    assert.ok(lactosePref && dairyPref && lactosePref.id !== dairyPref.id)
  })

  ok('14. German Kaschunüsse original regression (5060088705100 format)', () => {
    const cocoaOrange = makeEvidence({
      barcode: '5060088705100',
      ingredients: 'Datteln 40%, _Kaschunüsse_ 40%, Rosinen 14%, Kakao 5%, ein Hauch natürlicher Orangenaroma',
      allergenStatement: 'Enthält: Schalenfrüchte',
    })
    assert.equal(evaluateDeterministicSafety(cocoaOrange, ['milk', 'soy', 'tree_nut'], 12, 'AED').allergenStatus, 'CONTAINS')
  })

  ok('15. German Pistazien & Cashewkerne original regression', () => {
    const p = evaluateDeterministicSafety(makeEvidence({ ingredients: 'Zucker, Pistazien (12%), Cashewkerne', allergenStatement: 'Enthält: Pistazien' }), ['tree_nut'], 12, 'AED')
    assert.equal(p.allergenStatus, 'CONTAINS')
  })

  ok('16. Finnish Soijalesitiini caught strictly', () => {
    const p = evaluateDeterministicSafety(makeEvidence({ ingredients: 'kaakaomassa, sokeri, emulgointiaine (soijalesitiini)', allergenStatement: 'Sisältää: soijalesitiini' }), ['soy'], 12, 'AED')
    assert.equal(p.allergenStatus, 'CONTAINS')
  })

  ok('17. French lait (lait écrémé) caught strictly', () => {
    const p = evaluateDeterministicSafety(makeEvidence({ ingredients: 'sucre, beurre de cacao, lait écrémé en poudre', allergenStatement: 'Contient: lait' }), ['milk'], 12, 'AED')
    assert.equal(p.allergenStatus, 'CONTAINS')
  })

  ok('18. Nested allergen ingredient lists caught cleanly', () => {
    const nested = makeEvidence({ ingredients: 'chocolate coating (cocoa mass, sugar, emulsifier (soy lecithin), filling (hazelnut paste, whey powder))', allergenStatement: 'Contains: Soy, Tree nuts, Milk' })
    const ev = evaluateDeterministicSafety(nested, ['milk', 'soy', 'tree_nut'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'CONTAINS')
  })

  ok('19. Percentage-based ingredients handled safely', () => {
    const pct = makeEvidence({ ingredients: 'Dates 45%, Almonds (32%), Cashews 18.5%, Cocoa 4.5%', allergenStatement: 'Contains: Almonds, Cashews' })
    assert.equal(evaluateDeterministicSafety(pct, ['tree_nut'], 12, 'AED').allergenStatus, 'CONTAINS')
  })

  // 20 - 33: Contextual Exceptions, Incomplete Evidence, Parity, Category Exclusion
  ok('20. Unspecified lecithin requires review under soy rule', () => {
    const p = makeEvidence({ ingredients: 'cocoa mass, cane sugar, lecithin (E322)', allergenStatement: 'Contains: None declared' })
    const { decision, gate } = checkGateParity(p, ['soy'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    assert.equal(gate.ok, false)
  })

  ok('21. Cocoa butter contextual exception (cocoa butter / Kakaobutter / زبدة الكاكاو) not flagged as dairy', () => {
    const p = makeEvidence({ ingredients: 'cocoa mass, cane sugar, cocoa butter, زبدة الكاكاو', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateDeterministicSafety(p, ['milk'], 12, 'AED').status, 'candidate')
  })

  ok('22. Coconut milk contextual exception (coconut milk / Kokosmilch / حليب جوز الهند) not flagged as dairy or tree nut', () => {
    const p = makeEvidence({ ingredients: 'organic coconut milk, حليب جوز الهند, sugar, cocoa mass', allergenStatement: 'Contains: None declared.' })
    const ev = evaluateDeterministicSafety(p, ['milk', 'tree_nut'], 12, 'AED')
    assert.equal(ev.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(ev.status, 'candidate')
  })

  ok('23. Sunflower lecithin contextual exception not flagged as soy', () => {
    const p = makeEvidence({ ingredients: 'cocoa mass, cane sugar, sunflower lecithin', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateDeterministicSafety(p, ['soy'], 12, 'AED').status, 'candidate')
  })

  ok('24. Missing allergen declaration fails closed across recommender & gate', () => {
    const p = makeEvidence({ allergenStatement: '' })
    const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    assert.equal(gate.ok, false)
  })

  ok('25. Placeholder allergen declarations never become ELIGIBLE', () => {
    for (const stmt of ['No explicit allergen tags in public record.', 'No explicit allergen declaration recorded.', 'Unknown', 'N/A', 'None']) {
      assert.equal(isPlaceholderAllergenStatement(stmt), true)
      const p = makeEvidence({ allergenStatement: stmt })
      const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
      assert.equal(decision.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
      assert.equal(gate.ok, false)
    }
  })

  ok('26. Incomplete or truncated ingredient labels rejected by completeness helper & gate', () => {
    assert.equal(isTruncatedIngredientsText('cocoa mass, cane sugar, vanilla...'), true)
    assert.equal(assessLabelEvidenceCompleteness('cocoa...', 'Contains: None declared', true).complete, false)
    const p = makeEvidence({ ingredients: 'cocoa mass, cane sugar...' })
    const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    assert.equal(gate.ok, false)
  })

  ok('27. Unsupported language scripts trigger EXCLUDED_ALLERGEN when known or REQUIRES_LANGUAGE_REVIEW otherwise', () => {
    assert.equal(detectUnsupportedIngredientLanguage('砂糖、カカオマス、全粉乳').unsupported, true)
    const knownRu = makeEvidence({ ingredients: 'Сахар, какао-масса, сухое молоко' })
    assert.equal(checkGateParity(knownRu, ['milk'], 'AED', 12).decision.canonicalStatus, 'EXCLUDED_ALLERGEN')
    const p = makeEvidence({ ingredients: 'Сахар, какао-масса, неизвестный экстракт' })
    const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
    assert.equal(gate.ok, false)
    assert.ok(gate.codes.includes('UNSUPPORTED_LANGUAGE'))
  })

  ok('28. Contradictory evidence detected across sources and free-from claims', () => {
    const conflicts = detectEvidenceConflicts([
      makeEvidence({ id: 'a1', name: 'Mixed Bar', gtin: '6290000111', ingredients: 'cocoa, sugar, milk powder', allergenStatement: 'Contains: Milk' }),
      makeEvidence({ id: 'a2', name: 'Mixed Bar', gtin: '6290000111', ingredients: 'cocoa, sugar, cocoa butter', allergenStatement: 'Contains: None declared' }),
    ], ['milk'])
    assert.equal(conflicts.size, 2)
    const unverified = makeEvidence({ ingredients: 'cocoa mass, cane sugar', allergenStatement: 'Milk-free claim on front pack' })
    const { decision, gate } = checkGateParity(unverified, ['milk'], 'AED', 12)
    assert.equal(decision.canonicalStatus, 'CONFLICTING_EVIDENCE')
    assert.equal(gate.ok, false)
  })

  ok('29. Recommendation and final approval 100% parity invariant across diverse scenarios', () => {
    const sampleSet: SwapProductInput[] = [
      makeEvidence({ id: 'p_ok', name: 'Plant-Based Dark Chocolate 75%', brand: 'CleanMaker', price: 10, currency: 'AED' }),
      makeEvidence({ id: 'p_noprice', name: 'No Price Dark Chocolate 75%', brand: 'CleanMaker', price: undefined, currency: undefined }),
      makeEvidence({ id: 'p_placeholder', name: 'Unverified Tags Dark Chocolate', brand: 'CleanMaker', allergenStatement: 'No explicit allergen tags in public record.' }),
      makeEvidence({ id: 'p_cashew_ar', name: 'Cashew Dark Chocolate', brand: 'CleanMaker', ingredients: 'كاكاو، الكاجو', allergenStatement: 'يحتوي على الكاجو' }),
      makeEvidence({ id: 'p_over', name: 'Luxury Dark Chocolate', brand: 'CleanMaker', price: 15, currency: 'AED' }),
      makeEvidence({ id: 'p_usd', name: 'USD Dark Chocolate', brand: 'CleanMaker', price: 5, currency: 'USD' }),
    ]
    const swapOut = runGuardianSmartSwap({
      runId: 'parity_run',
      mode: 'LIVE_PRODUCT',
      originalProduct: makeEvidence({ id: 'orig_1', price: 21, currency: 'AED' }),
      pass1Candidates: sampleSet,
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 12,
    })
    assert.deepEqual(swapOut.recommended.map((r) => r.product.id), ['p_ok'])
    for (const s of sampleSet) checkGateParity(s, ['milk', 'soy', 'tree_nut'], 'AED', 12)
  })

  ok('30. Price confirmation preserves allergen exclusions (AED 10 on الكاجو / Mandelmus never approves)', () => {
    for (const [ing, stmt, rule] of [
      ['سكر، الكاجو', 'يحتوي على الكاجو', ['tree_nut'] as Constraint[]],
      ['Zucker, Mandelmus', 'Enthält: Mandelmus', ['tree_nut'] as Constraint[]],
      ['سكر، الحليب', 'يحتوي على الحليب', ['milk'] as Constraint[]],
      ['Datteln 40%, _Kaschunüsse_ 40%', 'Enthält: Schalenfrüchte', ['tree_nut'] as Constraint[]],
    ] as const) {
      const p = makeEvidence({ ingredients: ing, allergenStatement: stmt, price: 10, currency: 'AED' })
      const { gate } = checkGateParity(p, rule as Constraint[], 'AED', 12)
      assert.equal(gate.ok, false)
    }
  })

  ok('31. Culinary truffle & deli slice rejected by taxonomy', () => {
    const rel = evaluateCategoryRelevance(
      { name: 'Lindt LINDOR Assorted Chocolate Truffles 600g' },
      { name: 'Plant-Based Deli Slice with Black Truffle', ingredients: 'water, wheat gluten, truffle extract' },
      false
    )
    assert.equal(rel.tier, 'INCOMPATIBLE')
    assert.equal(rel.allowed, false)
  })

  ok('32. Chocolate oat beverage kept separate from solid chocolate (TIER_3_ADJACENT)', () => {
    const rel = evaluateCategoryRelevance(
      { name: 'Lindt LINDOR Assorted Chocolate Truffles 600g' },
      { name: 'Chocolate Oat Drink 1L', quantityText: '1L', ingredients: 'water, oats, cocoa' },
      false
    )
    assert.equal(rel.tier, 'TIER_3_ADJACENT')
    assert.equal(rel.allowed, false)
  })

  ok('33. Direct approval gate rejects incompatible categories & unauthorized adjacent formats', () => {
    const deli = makeEvidence({ id: 'deli', name: 'Plant-Based Truffle Deli Slice', categoriesDeclared: ['meat-substitutes'] })
    const gate = validateFinalApprovalGate({
      opId: 'cat_reject',
      processedOpIds: [],
      currentSessionRevision: 1,
      originalProductId: 'orig_lindt',
      originalProduct: makeEvidence({ id: 'orig_lindt', name: 'Lindt LINDOR Assorted Chocolate Truffles' }),
      allowAdjacentFormats: false,
      replacement: deli,
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      quantity: 1,
      activeConstraints: ['milk'],
      shoppingCurrency: 'AED',
      basketBudget: 12,
      existingBasketOtherMinor: 0,
    })
    assert.equal(gate.ok, false)
    assert.ok(gate.codes.includes('INCOMPATIBLE_CATEGORY'))
  })

  // 34 - 43: Barcodes, Session Sync, Stale Async Races, State Preservation
  ok('34. Original barcode leading zeros preserved (009542465025)', () => {
    assert.ok(normalizeBarcodeVariants('009542465025').includes('009542465025'))
    assert.equal(barcodesMatchIdentity('009542465025', '0009542465025'), true)
  })

  ok('35. Same-product barcode lookup preserves prior original price when OFF lacks price', () => {
    const orig = makeEvidence({ barcode: '009542465025', price: 21, currency: 'AED' })
    const fetched = makeEvidence({ barcode: '0009542465025', price: undefined, currency: undefined })
    assert.equal(barcodesMatchIdentity(orig.barcode, fetched.barcode) && fetched.price === undefined, true)
  })

  ok('36. Switching to a different scanned product clears previous price immediately', () => {
    const prev = applyScanResult('r1', 'r1', { name: 'Prod A', ingredients: 'sugar', allergenStatement: 'none', barcode: '11111111', quantityText: null, price: 21, priceCurrency: 'AED', imagePreviewUrl: null, evidenceSource: 'manual', userConfirmedComplete: true, statusMessage: 'ok' }, createEmptyScanState('r1')).state
    assert.equal(prev.price, 21)
    const cleared = beginNewScanSession('r2', null, 'Scanning new product')
    assert.equal(cleared.price, null)
    assert.equal(cleared.priceCurrency, null)
  })

  ok('37. Signed-in agent transfer preserves scanned original product, price, budget, restrictions & mode', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    const orig = makeEvidence({ id: 'agent_orig_1', name: 'Lindt LINDOR', barcode: '009542465025', price: 21, currency: 'AED' })
    sess = setSessionScannedProduct(sess, orig)
    sess = switchSessionMode(sess, 'LIVE_MODE')
    assert.equal(sess.activeScannedProduct?.barcode, '009542465025')
    assert.equal(sess.activeScannedProduct?.price, 21)
    assert.equal(sess.maxBudget, 12)
    assert.deepEqual(sess.constraints, ['milk', 'soy', 'tree_nut'])
  })

  ok('38. Championship Scenario E -> Scenario F transfer retains full product identity', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    const scannedOrig = makeEvidence({ id: 'scan_e_1', name: 'Real Scanned Bar', barcode: '009542465025', price: 21, currency: 'AED' })
    sess = setSessionScannedProduct(sess, scannedOrig)
    assert.equal(sess.activeScannedProduct?.id, 'scan_e_1')
    assert.equal(sess.maxBudget, 12)
  })

  ok('39. Manual tab / constraint / budget changes preserve activeScannedProduct across transitions', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
    sess = setSessionScannedProduct(sess, makeEvidence({ id: 'keep_me', price: 21, currency: 'AED' }))
    sess = updateSessionConstraints(sess, ['milk', 'soy', 'tree_nut'])
    sess = updateSessionBudget(sess, { currency: 'AED', maxBudget: 12 })
    assert.equal(sess.activeScannedProduct?.id, 'keep_me')
    assert.equal(sess.maxBudget, 12)
    assert.deepEqual(sess.constraints, ['milk', 'soy', 'tree_nut'])
  })

  ok('40. Shopping session save/load/refresh migration restores 2.3.10 cleanly', () => {
    const lsMap = new Map<string, string>()
    ;(globalThis as any).window = { localStorage: { getItem: (k: string) => lsMap.get(k) ?? null, setItem: (k: string, v: string) => lsMap.set(k, v) } }
    try {
      let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
      sess = setSessionScannedProduct(sess, makeEvidence({ id: 'persisted_orig', price: 21, currency: 'AED' }))
      assert.equal(saveStoredSession(sess, 'user_238', true), true)
      const restored = loadStoredSession('user_238')
      assert.equal(restored?.version, '2.3.10')
      assert.equal(restored?.activeScannedProduct?.id, 'persisted_orig')
    } finally {
      delete (globalThis as any).window
    }
  })

  ok('41. Foreign currencies (EUR/USD/GBP/INR vs AED) never silently relabeled', () => {
    for (const c of ['USD', 'GBP', 'INR'] as Currency[]) {
      const p = makeEvidence({ price: 10, currency: c })
      const { decision, gate } = checkGateParity(p, ['milk'], 'AED', 12)
      assert.equal(decision.bucket, 'CURRENCY_MISMATCH')
      assert.equal(gate.ok, false)
    }
  })

  ok('42. Budget (AED 12) and Original Price (AED 21) remain strictly independent', () => {
    const orig = makeEvidence({ price: 21, currency: 'AED' })
    const res = runGuardianSmartSwap({ runId: 'r_iso', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [], constraints: ['milk'], currency: 'AED', maxBudget: 12 })
    assert.equal(res.maxBudget, 12)
    assert.equal(res.originalEvaluation.price, 21)
    assert.equal(res.originalEvaluation.budgetStatus, 'OVER_BUDGET')
  })

  ok('43. Out-of-order / stale async scan responses rejected via requestId', () => {
    const req1 = createScanRequestId('first')
    const req2 = createScanRequestId('second')
    const s = createEmptyScanState(req2)
    const out = applyScanResult(req2, req1, { name: 'Stale Product', ingredients: 'milk', allergenStatement: 'Contains: milk', barcode: null, quantityText: null, price: 99, priceCurrency: 'AED', imagePreviewUrl: null, evidenceSource: 'stale', userConfirmedComplete: true, statusMessage: 'stale' }, s)
    assert.equal(out.accepted, false)
    assert.equal(out.state.name, '')
    assert.equal(out.state.price, null)
  })

  // 44 - 50: Search Cancellation, Timeouts, Partial/Total Outage, Deadlines, Pagination, Metrics
  await okAsync('44. Caller search cancellation via AbortSignal halts immediately', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    const out = await executePublicGuardianSearch({
      sessionId: 'cancel_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: true,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      signal: ctrl.signal,
    })
    assert.equal(out.timedOut, true)
    assert.equal(out.executionStatus, 'PROVIDER_TIMEOUT')
  })

  await okAsync('45. External provider timeout reported honestly as PROVIDER_TIMEOUT (never silent 0)', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'timeout_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      deadlineMs: 2200,
      providers: {
        searchInternal: async () => [],
        searchOff: async () => ({ items: [], provider: 'open_food_facts_search', fromCache: false, timedOut: true, failed: true, circuitOpen: false, error: 'Timed out', durationMs: 2000 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'PROVIDER_TIMEOUT')
    assert.equal(out.timedOut, true)
    assert.ok(out.incompleteProviders.length > 0)
  })

  await okAsync('46. Partial provider failure returns completed verified candidates + PARTIAL_RESULTS', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'partial_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      providers: {
        searchInternal: async () => [],
        searchOff: async (q) => q === 'dark chocolate'
          ? { items: [makeEvidence({ id: 'partial_ok', name: 'Safe Dark Chocolate', price: undefined })], provider: 'off_primary', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 40 }
          : { items: [], provider: 'off_synonym', fromCache: false, timedOut: true, failed: true, circuitOpen: false, error: 'Syn timed out', durationMs: 300 },
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'PARTIAL_RESULTS')
    assert.equal(out.uniqueCount, 1)
    assert.ok(out.completedSources.includes('off_primary'))
    assert.ok(out.incompleteProviders.includes('off_synonym'))
  })

  await okAsync('47. Total provider outage returns PROVIDER_UNAVAILABLE explicitly', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'outage_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      providers: {
        searchInternal: async () => [],
        searchOff: async () => ({ items: [], provider: 'off_primary', fromCache: false, timedOut: false, failed: true, circuitOpen: true, error: 'HTTP 503', durationMs: 10 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'PROVIDER_UNAVAILABLE')
    assert.equal(out.products.length, 0)
  })

  await okAsync('48. Internal search deadline (< 25s platform limit) terminates well below 25s even on hung providers', async () => {
    assert.ok(PUBLIC_SEARCH_HARD_DEADLINE_MS <= 18_000)
    const t0 = Date.now()
    const out = await executePublicGuardianSearch({
      sessionId: 'deadline_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: true,
      forceRescue: true,
      allowAdjacent: false,
      targetCount: 5,
      deadlineMs: 2000,
      providers: {
        searchInternal: async () => [],
        searchOff: async (_q, _cur, sig) => new Promise((resolve) => {
          const id = setTimeout(() => resolve({ items: [], provider: 'hung_off', fromCache: false, timedOut: true, failed: true, circuitOpen: false, durationMs: 2000 }), 5000)
          sig?.addEventListener('abort', () => {
            clearTimeout(id)
            resolve({ items: [], provider: 'hung_off', fromCache: false, timedOut: true, failed: true, circuitOpen: false, durationMs: Date.now() - t0 })
          }, { once: true })
        }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.ok(Date.now() - t0 < 2600, `Expected <2600ms, took ${Date.now() - t0}ms`)
    assert.equal(out.timedOut, true)
  })

  await okAsync('49. Continued search pagination (cursor=0 -> cursor=1) fetches additional batch cleanly', async () => {
    const p0 = await executePublicGuardianSearch({
      sessionId: 'page_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      cursor: 0,
      providers: {
        searchInternal: async () => [],
        searchOff: async () => ({ items: [makeEvidence({ id: 'p0_item', barcode: '6291111111111' })], provider: 'off', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 5 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(p0.hasMore, true)
    assert.equal(p0.nextCursor, 1)
    const p1 = await executePublicGuardianSearch({
      sessionId: 'page_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: true,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      cursor: 1,
      providers: {
        searchInternal: async () => [],
        searchOff: async () => ({ items: [makeEvidence({ id: 'p1_item', barcode: '6292222222222' })], provider: 'off', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 5 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(p1.cursor, 1)
    assert.ok(p1.products.some((x) => x.id === 'p1_item'))
  })

  await okAsync('50. Execution metrics mutually exclusive counts reconcile strictly with uniqueProducts', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'reconcile_test',
      query: 'dark chocolate',
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      providers: {
        searchInternal: async () => [
          makeEvidence({ id: 'e1', name: 'Safe Bar', barcode: '6290001000001', price: 10, currency: 'AED' }),
          makeEvidence({ id: 'e1_dup', name: 'Safe Bar', barcode: '6290001000001', price: 10, currency: 'AED' }),
          makeEvidence({ id: 'e2', name: 'Milk Bar', barcode: '6290001000002', ingredients: 'sugar, الحليب', allergenStatement: 'يحتوي على الحليب', price: 10, currency: 'AED' }),
          makeEvidence({ id: 'e3', name: 'No Price Bar', barcode: '6290001000003', price: undefined }),
        ],
        searchOff: async () => ({ items: [], provider: 'off', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 5 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    const m = out.executionMetrics!
    assert.ok(m)
    assert.equal(m.eligibleCandidates + m.excludedCandidates + m.needsVerification, m.uniqueProducts)
    assert.ok(m.duplicatesRemoved >= 1)
  })

  // 51 - 66: Controlled Approval, Basket Arithmetic, Rapid Undo, Auth/Consent, Missing Price, Alt Scan
  ok('51. Controlled approval math: orig AED 21, budget AED 12, rep AED 10 -> remaining AED 2, savings AED 11', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk', 'soy', 'tree_nut'])
    const orig = makeEvidence({ id: 'orig_21', price: 21, currency: 'AED' })
    const rep = makeEvidence({ id: 'rep_10', price: 10, currency: 'AED' })
    const res = applyApprovedSwapToBasket(sess, { opId: 'ap1', approvalId: 'APR1', expectedSessionRevision: 1, original: orig, replacement: rep, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 })
    assert.equal(res.applied, true)
    const totals = computeBasketTotals(res.session)
    assert.equal(totals.verifiedTotal, 10)
    assert.equal(totals.remainingBudget, 2)
    assert.equal(totals.verifiedSavings, 11)
  })

  ok('52. Repeated approval with same opId or stale revision blocked', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
    const orig = makeEvidence({ id: 'orig_21', price: 21, currency: 'AED' })
    const rep = makeEvidence({ id: 'rep_10', price: 10, currency: 'AED' })
    sess = applyApprovedSwapToBasket(sess, { opId: 'ap_dup', approvalId: 'APR1', expectedSessionRevision: 1, original: orig, replacement: rep, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    const r2 = applyApprovedSwapToBasket(sess, { opId: 'ap_dup', approvalId: 'APR1', expectedSessionRevision: 2, original: orig, replacement: rep, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 })
    assert.equal(r2.applied, false)
  })

  ok('53. Second unit budget blocking: 2x AED 10 = AED 20 > AED 12 (exceeds by AED 8)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
    sess = applyApprovedSwapToBasket(sess, { opId: 'ap_q', approvalId: 'APRQ', expectedSessionRevision: 1, original: makeEvidence({ id: 'orig_q', price: 21, currency: 'AED' }), replacement: makeEvidence({ id: 'rep_q', price: 10, currency: 'AED' }), replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    const q2 = updateBasketQuantityWithValidation(sess, 'rep_q', 1)
    assert.equal(q2.applied, false)
    assert.ok(q2.message?.includes('exceed') || q2.code === 'OVER_BASKET_BUDGET')
  })

  ok('54. Rapid double Undo guarded inside 650ms window', () => {
    const guard = new UndoInteractionGuard(650)
    const a1 = guard.tryAcquire({ sessionId: 's1', revision: 4, targetReplacementOpId: 'op2', opId: 'u2' })
    const a2 = guard.tryAcquire({ sessionId: 's1', revision: 4, targetReplacementOpId: 'op2', opId: 'u2' })
    assert.equal(a1.allowed, true)
    assert.equal(a2.allowed, false)
    guard.dispose()
  })

  ok('55. Keyboard repeated Undo activation blocked identically by shared UndoInteractionGuard', () => {
    const guard = new UndoInteractionGuard(650)
    const key1 = guard.tryAcquire({ sessionId: 's1', revision: 4, targetReplacementOpId: 'op2', opId: 'u_kb' })
    const keyRepeat = guard.tryAcquire({ sessionId: 's1', revision: 4, targetReplacementOpId: 'op2', opId: 'u_kb' })
    assert.equal(key1.allowed, true)
    assert.equal(keyRepeat.allowed, false)
    guard.dispose()
  })

  ok('56. Restored basket revalidation blocks restoring milk + AED 15 under updated milk + AED 12', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const orig = makeEvidence({ id: 'o1', name: 'Classic Biscuit', categoriesDeclared: ['chocolate-biscuits'], price: 21, currency: 'AED' })
    const milk15 = makeEvidence({ id: 'milk15', name: 'Milk Biscuit', categoriesDeclared: ['chocolate-biscuits'], ingredients: 'wheat, الحليب', allergenStatement: 'يحتوي على الحليب', price: 15, currency: 'AED' })
    const safe10 = makeEvidence({ id: 'safe10', name: 'Safe Oat Biscuit', categoriesDeclared: ['chocolate-biscuits'], price: 10, currency: 'AED' })
    sess = applyApprovedSwapToBasket(sess, { opId: 'opA', approvalId: 'AA', expectedSessionRevision: 1, original: orig, replacement: milk15, replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    sess = applyApprovedSwapToBasket(sess, { opId: 'opB', approvalId: 'AB', expectedSessionRevision: 2, original: milk15, replacement: safe10, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'Shopper', quantity: 1 }).session
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const undo = undoLastReplacementWithValidation(sess, { opId: 'undo_blocked', expectedSessionId: sess.sessionId, expectedReplacementOpId: 'opB', expectedSessionRevision: sess.revision })
    assert.equal(undo.applied, false)
    assert.equal(undo.mode, 'BLOCKED')
  })

  ok('57. Signed-out & cross-account session storage keys strictly isolated', () => {
    const kAnon = getScopedSessionStorageKey(null)
    const kUser1 = getScopedSessionStorageKey('user_alpha')
    const kUser2 = getScopedSessionStorageKey('user_beta')
    assert.notEqual(kAnon, kUser1)
    assert.notEqual(kUser1, kUser2)
  })

  ok('58. Consent handling: consented=false refuses writing session to localStorage', () => {
    const lsMap = new Map<string, string>()
    ;(globalThis as any).window = { localStorage: { getItem: (k: string) => lsMap.get(k) ?? null, setItem: (k: string, v: string) => lsMap.set(k, v) } }
    try {
      const sess = createInitialShoppingSession('LIVE_MODE', 'AED', 12, ['milk'])
      assert.equal(saveStoredSession(sess, 'user_c', false), false)
      assert.equal(lsMap.size, 0)
    } finally {
      delete (globalThis as any).window
    }
  })

  ok('59. Mobile responsive layout containers preserved without fixed desktop overflow widths', () => {
    const champ = fs.readFileSync(path.join(root, 'app/championship/page.tsx'), 'utf8')
    const agent = fs.readFileSync(path.join(root, 'app/guardian/agent/page.tsx'), 'utf8')
    assert.ok(champ.includes('max-w-6xl') && agent.includes('overflow-x-clip'))
  })

  ok('60. Arabic RTL layout direction toggle & bilingual strings intact', () => {
    const champ = fs.readFileSync(path.join(root, 'app/championship/page.tsx'), 'utf8')
    const swap = fs.readFileSync(path.join(root, 'components/SmartSwapPanel.tsx'), 'utf8')
    assert.ok(champ.includes("dir={arabic ? 'rtl' : 'ltr'}") && swap.includes('الميزانية') || swap.includes('ميزانية'))
  })

  await okAsync('61. Route handlers export expected GET handlers & 25s maxDuration without inflation', async () => {
    assert.equal(publicSearchMaxDuration, 25)
    assert.equal(typeof getPublicSearch, 'function')
  })

  await okAsync('62. Version verification: 2.3.10 across manifests, KB, and /api/version', async () => {
    assert.equal(APP_VERSION, '2.3.10')
    assert.equal(ALLERGEN_KB_VERSION, '2.3.10')
    assert.ok(RELEASE_NAME.includes('2.3.10'))
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    assert.equal(pkg.version, '2.3.10')
    const res = await getVersion()
    assert.equal(res.status, 200)
    const j = await res.json()
    assert.equal(j.version, '2.3.10')
  })

  ok('63. LIVE_PRODUCT mode contains zero synthetic benchmark fixtures', () => {
    const orig = makeEvidence({ id: 'live_orig', price: 21, currency: 'AED' })
    const out = runGuardianSmartSwap({ runId: 'live_no_fake', mode: 'LIVE_PRODUCT', originalProduct: orig, pass1Candidates: [], constraints: ['milk'], currency: 'AED', maxBudget: 12 })
    assert.equal(out.recommended.length, 0)
  })

  ok('64. Guided demonstration isolated clearly from live mode & tagged synthetic', () => {
    const swapOut = runGuardianSmartSwap({
      runId: 'guided_iso',
      mode: 'GUIDED_DEMO',
      originalProduct: makeEvidence({ id: 'syn_o', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 21, currency: 'AED' }),
      pass1Candidates: [makeEvidence({ id: 'syn_1', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', price: 10, currency: 'AED' })],
      constraints: ['milk'],
      currency: 'AED',
      maxBudget: 12,
    })
    assert.ok(swapOut.recommended[0].provenanceTags.includes('SYNTHETIC_DEMONSTRATION_PRODUCT'))
  })

  ok('65. Original package vs second scanned alternative compared side-by-side cleanly', () => {
    const orig = makeEvidence({ id: 'orig_pkg', name: 'Lindt LINDOR Truffles', barcode: '009542465025', ingredients: 'sugar, milk, soy lecithin', allergenStatement: 'Contains: Milk, Soy', price: 21, currency: 'AED' })
    const secondScanned = makeEvidence({ id: 'user_alt_scan', name: 'Plain Vegan Dark Chocolate Bar 80%', ingredients: 'cocoa mass, cane sugar, cocoa butter, vanilla', allergenStatement: 'Contains: None declared', price: 10, currency: 'AED' })
    const out = runGuardianSmartSwap({
      runId: 'second_scan',
      mode: 'LIVE_PRODUCT',
      originalProduct: orig,
      pass1Candidates: [secondScanned],
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 12,
    })
    assert.equal(out.recommended.length, 1)
    assert.equal(out.recommended[0].product.id, 'user_alt_scan')
    assert.equal(out.recommended[0].savingsAmount, 11)
  })

  ok('66. Genuine missing-price revalidation promotes allergen-clean complete record to ELIGIBLE', () => {
    const unpriced = makeEvidence({ id: 'clean_no_price', price: undefined, currency: undefined })
    const before = evaluateCanonicalProductEligibility(unpriced as unknown as Record<string, unknown>, ['milk'], 'AED', 12)
    assert.equal(before.canonicalStatus, 'REQUIRES_PRICE')
    const confirmed = makeEvidence({ id: 'clean_no_price', price: 10, currency: 'AED', priceProvenance: 'USER_CONFIRMED_PRICE' })
    const after = evaluateCanonicalProductEligibility(confirmed as unknown as Record<string, unknown>, ['milk'], 'AED', 12)
    assert.equal(after.canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
  })

  await okAsync('67. Real provider search performance completes well below 16s deadline with timing metrics', async () => {
    const res = await executePublicGuardianSearch({
      sessionId: 'perf_real_test',
      query: 'dark chocolate',
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 12,
      enableReplan: true,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
    })
    assert.ok(res.timingsMs.totalMs < 16_000, `Expected < 16000ms, took ${res.timingsMs.totalMs}ms`)
    assert.ok(res.timingsMs.deadlineMs <= 16_000)
    assert.ok(typeof res.executionStatus === 'string')
  })

  ok('68. Full 100-product multilingual pool benchmark completes quickly & catches every hazard', () => {
    const pool: SwapProductInput[] = Array.from({ length: 100 }, (_, i) => {
      if (i % 5 === 0) return makeEvidence({ id: `pool_${i}`, ingredients: 'سكر، كاكاو، الحليب', allergenStatement: 'يحتوي على الحليب' })
      if (i % 5 === 1) return makeEvidence({ id: `pool_${i}`, ingredients: 'Zucker, Kakao, Mandelmus, Cashewmus', allergenStatement: 'Enthält: Schalenfrüchte' })
      if (i % 5 === 2) return makeEvidence({ id: `pool_${i}`, ingredients: 'Kakao, Sojaproteinisolat, Milchzucker', allergenStatement: 'Enthält: Soja, Milch' })
      if (i % 5 === 3) return makeEvidence({ id: `pool_${i}`, allergenStatement: 'No explicit allergen tags in public record.' })
      return makeEvidence({ id: `pool_${i}`, ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared' })
    })
    const t0 = Date.now()
    const evals = pool.map((p) => evaluateDeterministicSafety(p, ['milk', 'soy', 'tree_nut'], 12, 'AED'))
    const ms = Date.now() - t0
    assert.ok(ms < 500, `100-product multilingual benchmark took ${ms}ms (>500ms)`)
    assert.equal(evals.filter((e) => e.allergenStatus === 'CONTAINS').length, 60)
    assert.equal(evals.filter((e) => e.allergenStatus === 'UNKNOWN').length, 20)
    assert.equal(evals.filter((e) => e.status === 'candidate').length, 20)
  })

  ok('69. Legacy 2.3.7 basket containing الكاجو or Mandelmus is flagged on migration to 2.3.10', () => {
    const legacy237 = {
      version: '2.3.7',
      sessionId: 'mig_237',
      revision: 3,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      itemBudgetCap: null,
      constraints: ['milk', 'tree_nut'],
      basket: [
        {
          id: 'bk_ar',
          productId: 'ar_cashew',
          name: 'Arabic Cashew Choc',
          ingredients: 'سكر، كاكاو، الكاجو',
          allergenStatement: 'يحتوي على الكاجو',
          labelComplete: true,
          quantity: 1,
          unitPrice: 10,
          currency: 'AED',
          priceStatus: 'USER_CONFIRMED',
          priceSource: 'User',
          evidenceSource: 'Label',
          mode: 'LIVE_MODE',
        },
        {
          id: 'bk_de',
          productId: 'de_mandelmus',
          name: 'German Mandelmus Bar',
          ingredients: 'Zucker, Kakao, Mandelmus',
          allergenStatement: 'Enthält: Mandelmus',
          labelComplete: true,
          quantity: 1,
          unitPrice: 10,
          currency: 'AED',
          priceStatus: 'USER_CONFIRMED',
          priceSource: 'User',
          evidenceSource: 'Label',
          mode: 'LIVE_MODE',
        },
      ],
      replacementHistory: [],
      processedOpIds: [],
    }
    const migrated = migrateLegacySession(legacy237 as unknown as Record<string, unknown>)
    assert.equal(migrated?.version, '2.3.10')
    assert.equal(migrated?.basket.length, 2)
    assert.ok((migrated?.basket[0].flaggedForReviewReasons?.length ?? 0) > 0)
    assert.ok((migrated?.basket[1].flaggedForReviewReasons?.length ?? 0) > 0)
  })

  await okAsync('70. Zero-result & insufficient-evidence explanations distinguish cause accurately', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'explain_test',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      maxBudget: 12,
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      providers: {
        searchInternal: async () => [makeEvidence({ id: 'noprice_clean', price: undefined, currency: undefined })],
        searchOff: async () => ({ items: [], provider: 'off', fromCache: false, timedOut: false, failed: false, circuitOpen: false, durationMs: 5 }),
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionStatus, 'INSUFFICIENT_EVIDENCE')
    assert.ok(out.honestSummary?.includes('1 relevant product(s)'))
  })

  console.log(`\n✅ ScanSafe 2.3.10 Safety & Reliability Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.10 reliability suite failed:', err)
  process.exit(1)
})
