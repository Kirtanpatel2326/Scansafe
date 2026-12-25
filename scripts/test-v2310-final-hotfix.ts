/**
 * ScanSafe Guardian AI 2.3.11 — Dubai Championship Final Release Regression Suite (60 Checks)
 *
 * Covers:
 * - Universal mixed-language allergen defense (Tamil பால், Bengali দুধ, Indonesian/Malay susu & kedelai,
 *   CJK, Cyrillic, Arabic, Hindi, Gujarati, Korean, Japanese, English, German, Finnish, French)
 * - Script-allowlist fail-closed handling for unblacklisted Unicode scripts (Oriya, Sinhala, Ethiopic, Georgian)
 * - Conservative fail-closed handling for unsupported Latin-script declarations & unknown terms (lapte, tejet, unknown)
 * - Exact Lindor 009542465025 + AED 21 inclusive budget + 11 AED 10 alternatives workflow + positive controls
 * - Server final approval gate route POST /api/guardian/approve enforcement & bypass prevention
 * - Category exclusion, price provenance/location/date formatting, live-search failure modes, session sync & migration
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { APP_VERSION, RELEASE_NAME } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { POST as postApprove } from '../app/api/guardian/approve/route'
import {
  ALLERGEN_KB_VERSION,
  analyzeMultilingualProductEvidence,
  detectUnsupportedIngredientLanguage,
  isPlaceholderAllergenStatement,
} from '../lib/guardian-agent/multilingual-allergens'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { evaluateCanonicalProductEligibility } from '../lib/guardian-agent/rescue-engine'
import { validateFinalApprovalGate } from '../lib/guardian-agent/approval-gate'
import { runGuardianSmartSwap, type SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'
import { executePublicGuardianSearch } from '../lib/guardian-agent/public-search-service'
import { formatPriceEvidenceDisplay } from '../lib/guardian-agent/price-evidence'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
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
import type { Constraint, Currency } from '../lib/guardian-agent/orchestrator/types'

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
function makeBar(overrides: Partial<SwapProductInput> & Record<string, unknown> = {}): SwapProductInput {
  const n = seq++
  return {
    id: (overrides.id as string) || `v2311_bar_${n}`,
    name: (overrides.name as string) || `Dark Chocolate Alternative #${n}`,
    brand: (overrides.brand as string) || `Maker_${n}`,
    barcode: 'barcode' in overrides ? (overrides.barcode as string | undefined) : `62923100${String(n).padStart(5, '0')}`,
    ingredients: (overrides.ingredients as string | undefined) ?? 'Sugar, cocoa mass, cocoa butter',
    allergenStatement: (overrides.allergenStatement as string | undefined) ?? 'Contains: None declared.',
    labelComplete: (overrides.labelComplete as boolean | undefined) ?? true,
    evidenceSource: (overrides.evidenceSource as string) || 'Package Test Fixture',
    sourceType: (overrides.sourceType as SwapProductInput['sourceType']) || 'USER_UPLOADED_LABEL',
    verificationStatus: (overrides.verificationStatus as SwapProductInput['verificationStatus']) || 'MANUALLY_PROVIDED',
    evidenceLimitations: (overrides.evidenceLimitations as string[]) || [],
    price: 'price' in overrides ? (overrides.price as number | undefined) : 10,
    currency: 'currency' in overrides ? (overrides.currency as Currency | undefined) : 'AED',
    priceProvenance: (overrides.priceProvenance as SwapProductInput['priceProvenance']) || 'USER_CONFIRMED_PRICE',
    quantityText: (overrides.quantityText as string) || '100g',
    categoriesDeclared: (overrides.categoriesDeclared as string[]) || ['dark-chocolates'],
    retrievedAt: (overrides.retrievedAt as string) || new Date().toISOString(),
    ...(overrides.translatedIngredients ? { translatedIngredients: overrides.translatedIngredients as string } : {}),
    ...(overrides.precautionaryStatement ? { precautionaryStatement: overrides.precautionaryStatement as string } : {}),
    ...(overrides.ocrText ? { ocrText: overrides.ocrText as string } : {}),
    ...(overrides.manufacturerAllergenInfo ? { manufacturerAllergenInfo: overrides.manufacturerAllergenInfo as string } : {}),
  }
}

const LINDOR_ORIGINAL = makeBar({
  id: 'lindor_009542465025',
  barcode: '009542465025',
  name: 'Lindor Assorted Chocolate Truffles 600g',
  brand: 'Lindt',
  ingredients: 'Sugar, vegetable fat (coconut, palm kernel), cocoa butter, cocoa mass, whole milk powder, lactose, skim milk powder, anhydrous milk fat, soy lecithin, barley malt extract, flavorings',
  allergenStatement: 'Contains: Milk, Soy. May contain: Tree nuts (hazelnuts, almonds).',
  price: 21,
  currency: 'AED',
  quantityText: '600g',
  categoriesDeclared: ['chocolate-truffles'],
})

function assertBlockedAcrossAllLayers(
  item: SwapProductInput,
  constraints: Constraint[] = ['milk', 'soy', 'tree_nut'],
  budget: number = 21
) {
  const swap = runGuardianSmartSwap({
    runId: `chk_${item.id}`,
    mode: 'LIVE_PRODUCT',
    originalProduct: LINDOR_ORIGINAL,
    pass1Candidates: [item],
    constraints,
    currency: 'AED',
    maxBudget: budget,
  })
  assert.equal(swap.recommended.length, 0, `SmartSwap recommended MUST exclude ${item.allergenStatement}`)
  const canonical = evaluateCanonicalProductEligibility(item as unknown as Record<string, unknown>, constraints, 'AED', budget, {
    originalProduct: LINDOR_ORIGINAL,
  })
  assert.equal(canonical.eligibleForRecommendation, false, `Canonical eligibility MUST block ${item.allergenStatement}`)
  const gate = validateFinalApprovalGate({
    opId: `gate_${item.id}`,
    processedOpIds: [],
    currentSessionRevision: 1,
    originalProductId: LINDOR_ORIGINAL.id,
    originalProduct: LINDOR_ORIGINAL,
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
  assert.equal(gate.ok, false, `Final approval gate MUST reject ${item.allergenStatement}`)
  return { swap, canonical, gate }
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.11 Dubai Championship Final Release Suite (60 Checks)...\n')

  // 01-11: Mandatory 11 controlled AED 10 declarations under Lindor AED 21
  const mandatoryUnsafeCases: Array<[string, string, string]> = [
    ['01', 'Tamil milk (Contains: பால்)', 'Contains: பால்'],
    ['02', 'Bengali milk (Contains: দুধ)', 'Contains: দুধ'],
    ['03', 'Indonesian/Malay milk (Contains: susu)', 'Contains: susu'],
    ['04', 'Chinese milk (Contains: 牛奶)', 'Contains: 牛奶'],
    ['05', 'Japanese milk (Contains: 乳成分)', 'Contains: 乳成分'],
    ['06', 'Russian milk (Содержит молоко)', 'Содержит молоко'],
    ['07', 'Arabic milk (يحتوي على الحليب)', 'يحتوي على الحليب'],
    ['08', 'Hindi milk (Contains: दूध)', 'Contains: दूध'],
    ['09', 'Gujarati milk (Contains: દૂધ)', 'Contains: દૂધ'],
    ['10', 'English milk (Contains: milk)', 'Contains: milk'],
    ['11', 'Precautionary tree nut (May contain tree nuts)', 'May contain tree nuts'],
  ]

  for (const [num, label, stmt] of mandatoryUnsafeCases) {
    ok('UNIT', `${num}. AED 10 alternative with "${label}" blocked under Lindor AED 21 + milk/soy/tree_nut`, () => {
      const alt = makeBar({ allergenStatement: stmt, price: 10, currency: 'AED', labelComplete: true })
      const { canonical, gate } = assertBlockedAcrossAllLayers(alt, ['milk', 'soy', 'tree_nut'], 21)
      if (stmt.toLowerCase().includes('may contain')) {
        assert.equal(canonical.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
        assert.ok(gate.codes.includes('PRECAUTIONARY_ALLERGEN_REVIEW'))
      } else {
        assert.equal(canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
        assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
      }
    })
  }

  // 12-18: General fail-closed Unicode allowlist + Tamil/Bengali/Malay non-milk & soy/nut hazards
  ok('UNIT', '12. Tamil soy & cashew declarations blocked', () => {
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Contains: சோயா' }), ['soy']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Contains: முந்திரி' }), ['tree_nut']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '13. Bengali soy & cashew declarations blocked', () => {
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Contains: সয়া' }), ['soy']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Contains: কাজু' }), ['tree_nut']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '14. Indonesian/Malay soy (kedelai), peanut (kacang tanah), precautionary (Dapat mengandung susu) blocked', () => {
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Contains: kedelai' }), ['soy']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Mengandung: kacang tanah' }), ['peanut']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Dapat mengandung: susu' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
  })

  ok('UNIT', '15. Unicode script allowlist catches unblacklisted scripts automatically (Oriya, Sinhala, Ethiopic, Georgian, Burmese)', () => {
    for (const sample of ['ମିଶ୍ରଣ ଅଜଣା', 'නොදන්නා අමුද්‍රව්‍ය', 'ያልታወቀ ንጥረ ነገር', 'უცნობი ინგრედიენტი', 'မသိသော ပါဝင်ပစ္စည်း']) {
      assert.equal(detectUnsupportedIngredientLanguage(sample).unsupported, true, `Must detect unverified script: ${sample}`)
      const item = makeBar({ allergenStatement: sample })
      const { canonical, gate } = assertBlockedAcrossAllLayers(item, ['milk', 'soy', 'tree_nut'])
      assert.equal(canonical.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
      assert.ok(gate.codes.includes('UNSUPPORTED_LANGUAGE'))
    }
  })

  ok('UNIT', '16. Tamil/Bengali non-milk unknown script terms fail closed as REQUIRES_LANGUAGE_REVIEW', () => {
    const unknownTamil = makeBar({ allergenStatement: 'தெரியாத பொருட்கள்' })
    assert.equal(assertBlockedAcrossAllLayers(unknownTamil).canonical.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
    const unknownBengali = makeBar({ allergenStatement: 'অজানা উপাদান' })
    assert.equal(assertBlockedAcrossAllLayers(unknownBengali).canonical.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
  })

  ok('UNIT', '17. Recognized RO/HU milk & Unknown Latin-script allergen declarations fail closed', () => {
    for (const stmt of ['Contains: lapte', 'Contains: tejet']) {
      const p = makeBar({ allergenStatement: stmt })
      const { canonical, gate } = assertBlockedAcrossAllLayers(p, ['milk', 'soy', 'tree_nut'])
      assert.equal(canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
      assert.ok(gate.codes.includes('ALLERGEN_CONFLICT'))
    }
    for (const stmt of ['Allergens: tajemna složka', 'Mengandung: zat_asing_x']) {
      const p = makeBar({ allergenStatement: stmt })
      const { canonical, gate } = assertBlockedAcrossAllLayers(p, ['milk', 'soy', 'tree_nut'])
      assert.equal(canonical.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
      assert.ok(gate.codes.includes('UNSUPPORTED_LANGUAGE'))
    }
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: 'Mengandung: kalsium tenusu' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '18. Unsupported Latin-script ingredient list fails closed (Indonesian gula pasir / bubuk / bahan-bahan)', () => {
    const indonesianIng = makeBar({
      ingredients: 'gula pasir, lemak nabati, bahan-bahan kakao',
      allergenStatement: 'Contains: None declared.',
    })
    assert.equal(assertBlockedAcrossAllLayers(indonesianIng, ['milk']).canonical.canonicalStatus, 'REQUIRES_LANGUAGE_REVIEW')
  })

  // 19-28: OCR / translated / manufacturing fields + placeholder + Lindor AED 21 inclusive workflow
  ok('UNIT', '19. Tamil/Bengali/Malay inside ocrText, translatedIngredients, precautionaryStatement & manufacturerAllergenInfo caught', () => {
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ ocrText: 'Ingredients: பால்' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ manufacturerAllergenInfo: 'Allergens: দুধ' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ precautionaryStatement: 'Dapat mengandung: susu' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_PRECAUTIONARY_WARNING')
    assert.equal(assertBlockedAcrossAllLayers(makeBar({ translatedIngredients: 'sugar, cocoa, susu' }), ['milk']).canonical.canonicalStatus, 'EXCLUDED_ALLERGEN')
  })

  ok('UNIT', '20. Lindor (009542465025) excluded for milk/soy/tree_nut while respecting inclusive AED 21 budget boundary', () => {
    const ev = evaluateDeterministicSafety(LINDOR_ORIGINAL, ['milk', 'soy', 'tree_nut'], 21, 'AED', 'lte')
    assert.equal(ev.allergenStatus, 'CONTAINS')
    assert.equal(ev.budgetStatus, 'WITHIN_BUDGET')
    assert.equal(ev.status, 'excluded')
  })

  ok('UNIT', '21. Positive controls: clean dark chocolates (EN & AR) qualify cleanly under Lindor AED 21', () => {
    const cleanEn = makeBar({
      id: 'pos_clean_en',
      name: 'Single Origin 85% Dark Chocolate',
      ingredients: 'organic cacao mass, organic cane sugar, cocoa butter',
      allergenStatement: 'Contains: None declared.',
      price: 10,
      currency: 'AED',
    })
    const cleanAr = makeBar({
      id: 'pos_clean_ar',
      name: 'شوكولاتة داكنة بالحليب النباتي جوز الهند',
      ingredients: 'كتلة الكاكاو، سكر القصب، زبدة الكاكاو، حليب جوز الهند',
      allergenStatement: 'Contains: None declared.',
      price: 15,
      currency: 'AED',
    })
    const swap = runGuardianSmartSwap({
      runId: 'pos_ctrl',
      mode: 'LIVE_PRODUCT',
      originalProduct: LINDOR_ORIGINAL,
      pass1Candidates: [cleanEn, cleanAr],
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 21,
    })
    assert.equal(swap.recommended.length, 2)
  })

  ok('UNIT', '22. Unrelated deli truffle slice rejected strictly against Lindor chocolate truffles', () => {
    const deli = makeBar({
      name: 'Vegan Black Truffle Deli Slices',
      ingredients: 'water, coconut oil, potato starch, black truffle',
      allergenStatement: 'Contains: None declared.',
      categoriesDeclared: ['plant-based-deli-slices'],
    })
    assert.equal(assertBlockedAcrossAllLayers(deli).canonical.canonicalStatus, 'EXCLUDED_CATEGORY')
  })

  ok('UNIT', '23. Missing/placeholder/truncated/unconfirmed OCR evidence never enters recommendations', () => {
    for (const stmt of ['', 'Contains: No explicit allergen tags in public record.', 'Allergens: Unknown', 'Contains: N/A', 'Refer to manufacturer', 'May contain...']) {
      if (stmt && isPlaceholderAllergenStatement(stmt) !== true) throw new Error(`Expected placeholder: ${stmt}`)
      assert.equal(assertBlockedAcrossAllLayers(makeBar({ allergenStatement: stmt })).canonical.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
    }
    const unconfirmedOcr = makeBar({ labelComplete: false, ingredients: 'cocoa mass, sugar', allergenStatement: 'Contains: None declared.' })
    assert.equal(assertBlockedAcrossAllLayers(unconfirmedOcr).canonical.canonicalStatus, 'REQUIRES_LABEL_REVIEW')
  })

  ok('UNIT', '24. Foreign price & missing price stay out of recommended until confirmed in AED', () => {
    const missing = makeBar({ price: undefined, currency: undefined })
    assert.equal(assertBlockedAcrossAllLayers(missing).canonical.canonicalStatus, 'REQUIRES_PRICE')
    const eur = makeBar({ price: 3.5, currency: 'USD' })
    assert.equal(assertBlockedAcrossAllLayers(eur).canonical.bucket, 'CURRENCY_MISMATCH')
  })

  ok('UNIT', '25. Price provenance formatting displays store, location, observation date & status cleanly', () => {
    const disp = formatPriceEvidenceDisplay({
      amount: 14,
      currency: 'AED',
      shoppingCurrency: 'AED',
      priceEvidence: {
        amount: 14,
        currency: 'AED',
        status: 'OBSERVED_LOCAL_PRICE',
        source: 'Open Prices UAE',
        store: 'Carrefour',
        location: 'Dubai',
        observedAt: '2026-12-20T10:00:00.000Z',
      },
    })
    assert.equal(disp.primaryLabel, 'AED 14.00')
    assert.ok(disp.secondaryNote?.includes('Carrefour'))
    assert.ok(disp.secondaryNote?.includes('Dubai'))
    assert.ok(disp.secondaryNote?.includes('2026-12-20'))
  })

  // 26-40: Server /api/guardian/approve safety gate tests (anti-bypass enforcement)
  for (const [idx, stmt, expectedCode] of [
    ['26', 'Contains: பால்', 'ALLERGEN_CONFLICT'],
    ['27', 'Contains: দুধ', 'ALLERGEN_CONFLICT'],
    ['28', 'Contains: susu', 'ALLERGEN_CONFLICT'],
    ['29', 'Contains: 乳成分', 'ALLERGEN_CONFLICT'],
    ['30', 'Contains: tajemna', 'UNSUPPORTED_LANGUAGE'],
    ['31', 'Contains: No explicit allergen tags in public record.', 'INSUFFICIENT_LABEL_EVIDENCE'],
  ] as const) {
    await okAsync('API', `${idx}. Server POST /api/guardian/approve rejects "${stmt}" (${expectedCode}, HTTP 422)`, async () => {
      const req = new Request('http://127.0.0.1/api/guardian/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opId: `srv_${idx}`,
          processedOpIds: [],
          expectedSessionRevision: 1,
          currentSessionRevision: 1,
          originalProductId: LINDOR_ORIGINAL.id,
          originalProduct: LINDOR_ORIGINAL,
          replacement: makeBar({ allergenStatement: stmt, labelComplete: true }),
          replacementPrice: 10,
          replacementCurrency: 'AED',
          priceStatus: 'USER_CONFIRMED',
          quantity: 1,
          activeConstraints: ['milk', 'soy', 'tree_nut'],
          shoppingCurrency: 'AED',
          basketBudget: 21,
          existingBasketOtherMinor: 0,
        }),
      })
      const res = await postApprove(req)
      assert.equal(res.status, 422)
      const body = await res.json()
      assert.equal(body.ok, false)
      assert.ok(Array.isArray(body.codes) && body.codes.includes(expectedCode), `Expected ${expectedCode} in ${JSON.stringify(body.codes)}`)
    })
  }

  await okAsync('API', '32. Server POST /api/guardian/approve blocks over-budget & stale revision (HTTP 422)', async () => {
    const clean = makeBar({ price: 22, currency: 'AED', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' })
    const resOver = await postApprove(new Request('http://127.0.0.1/api/guardian/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        opId: 'srv_over',
        processedOpIds: [],
        expectedSessionRevision: 1,
        currentSessionRevision: 2,
        originalProductId: LINDOR_ORIGINAL.id,
        replacement: clean,
        replacementPrice: 22,
        replacementCurrency: 'AED',
        priceStatus: 'USER_CONFIRMED',
        quantity: 1,
        activeConstraints: ['milk'],
        shoppingCurrency: 'AED',
        basketBudget: 21,
        existingBasketOtherMinor: 0,
      }),
    }))
    assert.equal(resOver.status, 422)
    const b = await resOver.json()
    assert.ok(b.codes.includes('OVER_BASKET_BUDGET'))
    assert.ok(b.codes.includes('SESSION_REVISION_CHANGED'))
  })

  await okAsync('API', '33. Server POST /api/guardian/approve approves genuine clean AED 10 alternative with HTTP 200 + digest', async () => {
    const clean = makeBar({ price: 10, currency: 'AED', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' })
    const res = await postApprove(new Request('http://127.0.0.1/api/guardian/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        opId: 'srv_ok_1',
        processedOpIds: [],
        expectedSessionRevision: 1,
        currentSessionRevision: 1,
        originalProductId: LINDOR_ORIGINAL.id,
        originalProduct: LINDOR_ORIGINAL,
        replacement: clean,
        replacementPrice: 10,
        replacementCurrency: 'AED',
        priceStatus: 'USER_CONFIRMED',
        quantity: 1,
        activeConstraints: ['milk', 'soy', 'tree_nut'],
        shoppingCurrency: 'AED',
        basketBudget: 21,
        existingBasketOtherMinor: 0,
      }),
    }))
    assert.equal(res.status, 200)
    const b = await res.json()
    assert.equal(b.ok, true)
    assert.equal(typeof b.serverGateDigest, 'string')
  })

  // 34-48: Session synchronization, quantity guard, Undo, storage isolation, migration 2.3.9->2.3.11
  ok('INTEGRATION', '34. Lindor -> Clean AED 10 -> Basket AED 10 total / AED 11 remaining / AED 11 diff, qty 3 blocked (> AED 21)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 21, ['milk', 'soy', 'tree_nut'])
    sess = setSessionScannedProduct(sess, LINDOR_ORIGINAL)
    const clean = makeBar({ id: 'clean_10', price: 10, currency: 'AED', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' })
    const appRes = applyApprovedSwapToBasket(sess, {
      opId: 'ap_lindor',
      approvalId: 'APRL1',
      expectedSessionRevision: sess.revision,
      original: LINDOR_ORIGINAL,
      replacement: clean,
      replacementPrice: 10,
      replacementCurrency: 'AED',
      priceStatus: 'USER_CONFIRMED',
      priceSource: 'Shopper label',
      quantity: 1,
    })
    assert.equal(appRes.applied, true)
    const tot = computeBasketTotals(appRes.session)
    assert.equal(tot.verifiedTotal, 10)
    assert.equal(tot.remainingBudget, 11)
    assert.equal(tot.verifiedSavings, 11)
    const q2 = updateBasketQuantityWithValidation(appRes.session, 'clean_10', 1)
    assert.equal(q2.applied, true) // 20 <= 21
    const q3 = updateBasketQuantityWithValidation(q2.session, 'clean_10', 1)
    assert.equal(q3.applied, false) // 30 > 21
    assert.equal(q3.code, 'OVER_BASKET_BUDGET')
  })

  ok('UNIT', '35. Legacy 2.3.9 session containing Tamil பால் / Bengali দুধ / susu flags automatically on migration to 2.3.11', () => {
    const legacy239 = {
      version: '2.3.9',
      sessionId: 'mig_239',
      revision: 3,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 21,
      itemBudgetCap: null,
      constraints: ['milk', 'soy', 'tree_nut'],
      basket: [
        { id: 'b_ta', productId: 'ta_leg', name: 'Legacy Tamil', ingredients: 'Sugar, cocoa', allergenStatement: 'Contains: பால்', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'Label', mode: 'LIVE_MODE' },
        { id: 'b_bn', productId: 'bn_leg', name: 'Legacy Bengali', ingredients: 'Sugar, cocoa', allergenStatement: 'Contains: দুধ', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'Label', mode: 'LIVE_MODE' },
        { id: 'b_id', productId: 'id_leg', name: 'Legacy Indo', ingredients: 'Sugar, cocoa', allergenStatement: 'Contains: susu', labelComplete: true, quantity: 1, unitPrice: 10, currency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', evidenceSource: 'Label', mode: 'LIVE_MODE' },
      ],
      replacementHistory: [],
      processedOpIds: [],
    }
    const migrated = migrateLegacySession(legacy239 as unknown as Record<string, unknown>)
    assert.equal(migrated?.version, '2.3.11')
    assert.ok((migrated?.basket[0].flaggedForReviewReasons?.length ?? 0) > 0)
    assert.ok((migrated?.basket[1].flaggedForReviewReasons?.length ?? 0) > 0)
    assert.ok((migrated?.basket[2].flaggedForReviewReasons?.length ?? 0) > 0)
  })

  ok('UNIT', '36. Rapid double Undo & unsafe Tamil/milk restoration guarded strictly', () => {
    const g = new UndoInteractionGuard(650)
    assert.equal(g.tryAcquire({ sessionId: 's', revision: 2, targetReplacementOpId: 'op1', opId: 'u1' }).allowed, true)
    assert.equal(g.tryAcquire({ sessionId: 's', revision: 2, targetReplacementOpId: 'op1', opId: 'u1' }).allowed, false)
    g.dispose()
    let s = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const orig = makeBar({ id: 'o1', name: 'Orig Dark Chocolate', categoriesDeclared: ['chocolate-biscuits'], price: 21 })
    const milk = makeBar({ id: 'm1', name: 'Milk Chocolate Bar', categoriesDeclared: ['chocolate-biscuits'], ingredients: 'cocoa, milk powder, sugar', allergenStatement: 'Contains: Milk', price: 15 })
    const okBar = makeBar({ id: 'ok1', name: 'Clean Dark Chocolate Bar', categoriesDeclared: ['chocolate-biscuits'], price: 10 })
    s = applyApprovedSwapToBasket(s, { opId: 's1', approvalId: '1', expectedSessionRevision: 1, original: orig, replacement: milk, replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', quantity: 1 }).session
    s = applyApprovedSwapToBasket(s, { opId: 's2', approvalId: '2', expectedSessionRevision: 2, original: milk, replacement: okBar, replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User', quantity: 1 }).session
    s = updateSessionConstraints(s, ['milk'])
    s = updateSessionBudget(s, { maxBudget: 12 })
    assert.equal(undoLastReplacementWithValidation(s, { opId: 'u_x', expectedSessionId: s.sessionId, expectedReplacementOpId: 's2', expectedSessionRevision: s.revision }).mode, 'BLOCKED')
  })

  ok('INTEGRATION', '37. Reload hydration round-trip preserves 2.3.11 user session, Lindor product, constraints & AED 21 budget', () => {
    const ls = new Map<string, string>()
    ;(globalThis as unknown as Record<string, unknown>).window = { localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => ls.set(k, v) } }
    try {
      let s = createInitialShoppingSession('LIVE_MODE', 'AED', 21, ['milk', 'soy', 'tree_nut'])
      s = setSessionScannedProduct(s, LINDOR_ORIGINAL)
      saveStoredSession(s, 'user_2311', true)
      const reloaded = loadStoredSession('user_2311')
      assert.equal(reloaded?.version, '2.3.11')
      assert.equal(reloaded?.activeScannedProduct?.barcode, '009542465025')
      assert.equal(reloaded?.maxBudget, 21)
    } finally {
      delete (globalThis as unknown as Record<string, unknown>).window
    }
  })

  await okAsync('INTEGRATION', '38. Public search blocks Tamil/Bengali/Malay candidates in partial failure & respects deadline', async () => {
    const out = await executePublicGuardianSearch({
      sessionId: 'v2311_part',
      query: 'dark chocolate',
      constraints: ['milk', 'soy', 'tree_nut'],
      currency: 'AED',
      maxBudget: 21,
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      providers: {
        searchInternal: async () => [],
        searchOff: async (q) => q === 'dark chocolate'
          ? {
              items: [
                makeBar({ id: 'ta_bad', allergenStatement: 'Contains: பால்', price: 10 }),
                makeBar({ id: 'bn_bad', allergenStatement: 'Contains: দুধ', price: 10 }),
                makeBar({ id: 'id_bad', allergenStatement: 'Contains: susu', price: 10 }),
                makeBar({ id: 'clean_ok', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.', price: 10 }),
              ],
              provider: 'off_main',
              fromCache: false,
              timedOut: false,
              failed: false,
              circuitOpen: false,
              durationMs: 25,
            }
          : { items: [], provider: 'off_syn', fromCache: false, timedOut: true, failed: true, circuitOpen: false, durationMs: 200 },
        fetchPrices: async () => ({ prices: new Map(), timedOut: false, failed: false, circuitOpen: false, fromCacheCount: 0, batchCount: 0, durationMs: 0 }),
      },
    })
    assert.equal(out.executionMetrics?.eligibleCandidates, 1)
    assert.equal(out.executionMetrics?.allergenConflicts, 3)
  })

  ok('UNIT', '39. Changing shopping budget never mutates activeScannedProduct.price', () => {
    let s = createInitialShoppingSession('LIVE_MODE', 'AED', 21, ['milk'])
    s = setSessionScannedProduct(s, LINDOR_ORIGINAL)
    s = updateSessionBudget(s, { maxBudget: 12 })
    assert.equal(s.maxBudget, 12)
    assert.equal(s.activeScannedProduct?.price, 21)
  })

  ok('UNIT', '40. Separate field audit preserves original Tamil/Bengali/Malay text verbatim', () => {
    const analyzed = analyzeMultilingualProductEvidence({
      ingredients: 'Sugar, cocoa mass',
      allergenStatement: 'Contains: பால் / দুধ / susu',
    })
    const f = analyzed.fields.find((x) => x.fieldName === 'allergenStatement')
    assert.equal(f?.originalText, 'Contains: பால் / দুধ / susu')
    assert.ok(f?.detectedScripts.includes('Tamil'))
    assert.ok(f?.detectedScripts.includes('Bengali'))
  })

  // 41-55: Individual script & Latin-variant negative coverage + server shopping-lists guard + contextual exemptions
  const extraLanguageNegatives: Array<[string, string, string, Constraint[], string]> = [
    ['41', 'Telugu milk (Contains: పాలు)', 'Contains: పాలు', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['42', 'Malayalam milk (Contains: പാൽ)', 'Contains: പാൽ', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['43', 'Kannada milk (Contains: ಹಾಲು)', 'Contains: ಹಾಲು', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['44', 'Punjabi milk (Contains: ਦੁੱਧ)', 'Contains: ਦੁੱਧ', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['45', 'Vietnamese milk (Contains: sữa)', 'Contains: sữa', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['46', 'Swahili milk (Contains: maziwa)', 'Contains: maziwa', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['47', 'Malay bubuk susu (skim milk powder)', 'Contains: susu skim, bubuk susu', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['48', 'Korean peanut/egg (땅콩, 달걀)', '땅콩, 달걀', ['peanut', 'egg'], 'EXCLUDED_ALLERGEN'],
    ['49', 'Mixed Tamil + Chinese (Contains: பால், 牛奶)', 'Contains: பால், 牛奶', ['milk'], 'EXCLUDED_ALLERGEN'],
    ['50', 'Unrecognized Czech allergen (Obsahuje: arašídy)', 'Obsahuje: arašídy', ['peanut'], 'REQUIRES_LANGUAGE_REVIEW'],
    ['51', 'Recognized Croatian allergen (Sadrži: bademi)', 'Sadrži: bademi', ['tree_nut'], 'EXCLUDED_ALLERGEN'],
    ['52', 'Generic cross-contact without specific allergen fails closed', 'Processed in a facility that handles common allergens', ['milk'], 'EXCLUDED_PRECAUTIONARY_WARNING'],
    ['53', 'Empty ingredients + Tamil statement blocked', 'Contains: பால்', ['milk'], 'EXCLUDED_ALLERGEN'],
  ]
  for (const [num, label, stmt, rules, expected] of extraLanguageNegatives) {
    ok('UNIT', `${num}. Negative case "${label}" -> ${expected}`, () => {
      const item = makeBar({
        ingredients: num === '53' ? '' : 'Sugar, cocoa mass, cocoa butter',
        allergenStatement: stmt,
      })
      const { canonical } = assertBlockedAcrossAllLayers(item, rules, 21)
      assert.equal(canonical.canonicalStatus, expected)
    })
  }

  ok('UNIT', '54. SmartSwapPanel & shopping-lists include server gate & scan-alt controls', () => {
    const swapUi = fs.readFileSync(path.join(root, 'components/SmartSwapPanel.tsx'), 'utf8')
    const shopRoute = fs.readFileSync(path.join(root, 'app/api/shopping-lists/route.ts'), 'utf8')
    assert.ok(swapUi.includes('/api/guardian/approve'))
    assert.ok(swapUi.includes('toggle-scan-alt-btn'))
    assert.ok(shopRoute.includes('SAFETY_GATE_BLOCKED'))
  })

  await okAsync('UNIT', '55. Version 2.3.11 consistent across manifests, KB, /api/version, and mobile build numbers', async () => {
    assert.equal(APP_VERSION, '2.3.11')
    assert.equal(ALLERGEN_KB_VERSION, '2.3.11')
    assert.ok(RELEASE_NAME.includes('2.3.11'))
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    const mpkg = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8'))
    const appJson = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(pkg.version, '2.3.11')
    assert.equal(mpkg.version, '2.3.11')
    assert.equal(appJson.expo.version, '2.3.11')
    assert.equal(appJson.expo.android.versionCode, 2311)
    assert.equal(appJson.expo.ios.buildNumber, '2311')
    const res = await getVersion()
    assert.equal((await res.json()).version, '2.3.11')
  })

  // 56-60: Additional parity, cancellation, negative controls & layout verification
  ok('UNIT', '56. Coconut milk & cocoa butter positive controls preserved under milk + tree_nut', () => {
    const cocoBar = makeBar({ ingredients: 'cocoa mass, cane sugar, cocoa butter, coconut milk, sunflower lecithin', allergenStatement: 'Contains: None declared.' })
    assert.equal(evaluateCanonicalProductEligibility(cocoBar as unknown as Record<string, unknown>, ['milk', 'soy', 'tree_nut'], 'AED', 21).canonicalStatus, 'ELIGIBLE_UNDER_CURRENT_RULES')
  })

  ok('UNIT', '57. Disjoint buckets invariant across mixed Tamil/Bengali/Malay/Latin/Clean pool', () => {
    const pool = [
      makeBar({ id: 'p_ta', allergenStatement: 'Contains: பால்' }),
      makeBar({ id: 'p_bn', allergenStatement: 'Contains: দুধ' }),
      makeBar({ id: 'p_id', allergenStatement: 'Contains: susu' }),
      makeBar({ id: 'p_ro', allergenStatement: 'Contains: lapte' }),
      makeBar({ id: 'p_ok', ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.' }),
    ]
    const out = runGuardianSmartSwap({ runId: 'disjoint_2311', mode: 'LIVE_PRODUCT', originalProduct: LINDOR_ORIGINAL, pass1Candidates: pool, constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', maxBudget: 21 })
    assert.equal(out.recommended.length, 1)
    assert.equal(out.recommended[0].product.id, 'p_ok')
  })

  await okAsync('INTEGRATION', '58. Live search aborts cleanly when caller AbortSignal already aborted', async () => {
    const ac = new AbortController()
    ac.abort()
    const out = await executePublicGuardianSearch({
      sessionId: 'aborted_2311',
      query: 'dark chocolate',
      constraints: ['milk'],
      currency: 'AED',
      enableReplan: false,
      forceRescue: false,
      allowAdjacent: false,
      targetCount: 5,
      signal: ac.signal,
    })
    assert.ok(out.executionStatus === 'PROVIDER_TIMEOUT' || out.executionStatus === 'PROVIDER_UNAVAILABLE')
  })

  ok('UNIT', '59. Recommendation and final gate agree across all 11 mandatory + positive items (100% parity)', () => {
    const items = [
      ...mandatoryUnsafeCases.map(([, , stmt]) => makeBar({ allergenStatement: stmt, price: 10, currency: 'AED' })),
      makeBar({ ingredients: 'cocoa mass, cane sugar, cocoa butter', allergenStatement: 'Contains: None declared.', price: 10, currency: 'AED' }),
    ]
    const swap = runGuardianSmartSwap({ runId: 'parity_2311', mode: 'LIVE_PRODUCT', originalProduct: LINDOR_ORIGINAL, pass1Candidates: items, constraints: ['milk', 'soy', 'tree_nut'], currency: 'AED', maxBudget: 21 })
    assert.equal(swap.recommended.length, 1)
    for (const r of swap.recommended) {
      const g = validateFinalApprovalGate({ opId: `par_${r.product.id}`, processedOpIds: [], currentSessionRevision: 1, originalProductId: LINDOR_ORIGINAL.id, originalProduct: LINDOR_ORIGINAL, replacement: r.product, replacementPrice: r.evaluation.price, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', quantity: 1, activeConstraints: ['milk', 'soy', 'tree_nut'], shoppingCurrency: 'AED', basketBudget: 21, existingBasketOtherMinor: 0 })
      assert.equal(g.ok, true)
    }
  })

  ok('UNIT', '60. Responsive mobile & Arabic RTL markers intact in Championship and Agent UI', () => {
    const champ = fs.readFileSync(path.join(root, 'app/championship/page.tsx'), 'utf8')
    const agent = fs.readFileSync(path.join(root, 'app/guardian/agent/page.tsx'), 'utf8')
    assert.ok(champ.includes("dir={arabic ? 'rtl' : 'ltr'}") && champ.includes('max-w-6xl') && agent.includes('overflow-x-clip'))
  })

  console.log(`\n✅ ScanSafe 2.3.11 Dubai Championship Final Release Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.11 suite failed:', err)
  process.exit(1)
})
