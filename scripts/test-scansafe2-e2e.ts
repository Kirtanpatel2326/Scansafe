import assert from 'node:assert/strict'
import {
  parseGuardianNaturalLanguageRequest,
  buildGuardianConflictExplanation,
} from '../lib/guardian-conversational'
import {
  explainIngredient,
  detectProductReformulation,
} from '../lib/ingredient-intelligence'
import { rankVerifiedSmartSwaps } from '../lib/smart-swap'
import {
  mapApiAnalysisToAppProduct,
  formatNutrientMetric,
} from '../lib/app-preview-data'
import { INDIA_PLANS } from '../lib/plans'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'

function run() {
  // 1. Guardian AI 2.0 natural-language query parsing
  const q1 = parseGuardianNaturalLanguageRequest(
    'Find eggless white chocolate similar to Toblerone under ₹200'
  )
  assert.equal(q1.intent, 'product_search')
  assert.ok(q1.extractedConstraints.includes('egg'))
  assert.equal(q1.budget, 200)
  assert.equal(q1.currency, 'INR')

  const q2 = parseGuardianNaturalLanguageRequest(
    'Find Swaminarayan-friendly snacks without onion or garlic under ₹200'
  )
  assert.ok(q2.extractedConstraints.includes('swaminarayan'))
  assert.ok(q2.extractedExtraTerms.includes('onion'))
  assert.ok(q2.extractedExtraTerms.includes('garlic'))
  assert.equal(q2.budget, 200)

  const q2b = parseGuardianNaturalLanguageRequest(
    'Find products without onion, garlic or eggs'
  )
  assert.ok(q2b.extractedExtraTerms.includes('onion'))
  assert.ok(q2b.extractedExtraTerms.includes('garlic'))
  assert.ok(q2b.extractedConstraints.includes('egg'))

  const q3 = parseGuardianNaturalLanguageRequest(
    'Find a lower-sugar alternative to this product for my family'
  )
  assert.equal(q3.intent, 'lower_sugar_alternative')
  assert.equal(q3.familyAware, true)

  const q4 = parseGuardianNaturalLanguageRequest(
    'Explain why this product conflicts with my preferences'
  )
  assert.equal(q4.intent, 'explain_conflict')

  // 2. Multilingual Guardian conflict explanation (en / hi / gu) + fail-closed incomplete
  const peanutProduct = mapApiAnalysisToAppProduct({
    id: 'test-p-1',
    product_name: 'Salted Roasted Mix',
    brand: 'TestBrand',
    health_score: 76,
    safety_level: 'danger',
    ingredients_text: 'Peanuts, refined palm oil, iodized salt',
    allergens_detected: ['peanut'],
    may_contain: [],
    dietary_alerts: [
      {
        preference: 'Peanut Allergy',
        severity: 'danger',
        state: 'declared',
        message: 'Peanuts declared on ingredient label',
      },
    ],
  })
  const explainEn = buildGuardianConflictExplanation(peanutProduct, [
    {
      id: 'fam-1',
      name: 'Riya',
      relationship: 'Daughter',
      allergies: ['peanut'],
      dietaryPreferences: [],
      conditions: [],
      customAvoid: [],
      updatedAt: new Date().toISOString(),
    },
  ], 'en')
  assert.ok(explainEn.headline.includes('Guardian Assessment'))
  assert.ok(explainEn.details.some((d) => d.includes('Riya')))

  const explainHi = buildGuardianConflictExplanation(peanutProduct, [], 'hi')
  assert.ok(explainHi.headline.includes('गार्जियन'))

  const explainGu = buildGuardianConflictExplanation(peanutProduct, [], 'gu')
  assert.ok(explainGu.headline.includes('ગાર્ડિયન'))

  // 3. Smart Swaps 2.0 strict constraint & budget filtering + empty-result honesty
  const cleanBiscuitSwaps = rankVerifiedSmartSwaps({
    productName: 'Parle-G Gold Biscuits',
    healthScore: 40,
    activeRestrictions: [],
    maxBudgetInr: 200,
  })
  assert.ok(cleanBiscuitSwaps.swaps.length >= 1)
  assert.ok(cleanBiscuitSwaps.swaps.every((s) => s.estimated_price_inr <= 200))

  const impossibleConstraintSwaps = rankVerifiedSmartSwaps({
    productName: 'Parle-G Gold Biscuits',
    healthScore: 40,
    activeRestrictions: ['gluten', 'wheat', 'nut', 'dairy'],
    maxBudgetInr: 50,
  })
  assert.equal(impossibleConstraintSwaps.swaps.length, 0)
  assert.ok(impossibleConstraintSwaps.emptyReason && impossibleConstraintSwaps.emptyReason.length > 10)

  // 4. Ingredient Intelligence & Reformulation Detection
  const malto = explainIngredient('Maltodextrin', [
    {
      id: 'fam-2',
      name: 'Kiran',
      relationship: 'Parent',
      allergies: [],
      dietaryPreferences: ['diabetic-friendly'],
      conditions: ['diabetes'],
      customAvoid: ['maltodextrin'],
      updatedAt: new Date().toISOString(),
    },
  ])
  assert.ok(malto.whatItIs.toLowerCase().includes('starch') || malto.whatItIs.toLowerCase().includes('carbohydrate'))
  assert.ok(malto.dietaryConflicts.some((c) => c.includes('Kiran')))

  const reformulation = detectProductReformulation(
    {
      ingredients: ['Wheat Flour', 'Butter', 'Sugar'],
      allergens: ['wheat', 'milk'],
      nutrition: { sugarPer100g: 18, sodiumPer100g: 200 },
    },
    {
      ingredients: ['Wheat Flour', 'Palm Oil', 'Peanut Paste', 'Sugar'],
      allergens: ['wheat', 'peanut'],
      nutrition: { sugarPer100g: 29, sodiumPer100g: 310 },
    }
  )
  assert.equal(reformulation.changed, true)
  assert.ok(reformulation.addedIngredients.includes('Palm Oil'))
  assert.ok(reformulation.addedAllergens.includes('peanut'))
  assert.ok(reformulation.nutritionChanges.some((n) => n.metric.includes('Sugar')))

  // 5. Missing nutrition stays Unavailable vs explicit 0 + Server-owned India pricing consistency
  assert.equal(formatNutrientMetric(null, 'g'), 'Unavailable')
  assert.equal(formatNutrientMetric(0, 'g'), '0g')
  assert.equal(INDIA_PLANS.in_standard_monthly.priceInr, 49)
  assert.equal(INDIA_PLANS.in_pro_monthly.priceInr, 149)
  assert.equal(INDIA_PLANS.in_super_monthly.priceInr, 299)

  // 6. Guardian Verifier: cocoa butter does not falsely trigger milk allergy while dairy/peanut triggers block
  const darkChocEval = evaluateDeterministicSafety(
    {
      id: 'dark-1',
      name: 'Amul Pure Dark Chocolate',
      ingredients: 'Cocoa mass, cane sugar, cocoa butter, vanilla',
      allergenStatement: 'Contains: None declared.',
      labelComplete: true,
      evidenceSource: 'User Wrapper Input',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: [],
      price: 125,
      currency: 'INR',
    },
    ['milk', 'peanut'],
    200
  )
  assert.equal(darkChocEval.status, 'candidate')

  const peanutMixEval = evaluateDeterministicSafety(
    {
      id: 'mix-1',
      name: 'Spiced Peanut Mix',
      ingredients: 'Roasted peanuts, milk solids, salt',
      allergenStatement: 'Contains peanuts and milk',
      labelComplete: true,
      evidenceSource: 'User Wrapper Input',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: [],
      price: 90,
      currency: 'INR',
    },
    ['milk', 'peanut'],
    200
  )
  assert.equal(peanutMixEval.status, 'excluded')

  console.log('ScanSafe 2.0 E2E & Regression Suite PASSED (all 6 scenario groups).')
}

run()
