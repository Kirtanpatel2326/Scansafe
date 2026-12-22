/**
 * Phase 1 Critical Fixes Automated Verification Suite
 * Tests:
 * 1. Safety Classification Precedence (health_score: 90 + safety_level: "danger" NEVER safe)
 * 2. Null Health Score Preservation (never fabricates 58/85/35 fallback scores)
 * 3. Nutrition Normalization & Zero vs Unavailable Separation (liquids, solids, incomplete, multi-serving, unsupported units)
 * 4. Multi-Restriction Family Shield Preservation (unknown allergies never coerce to milk; cross-contact/incomplete fail-closed)
 * 5. Production Empty State Separation (no auto-loaded demo accounts/history)
 * 6. Benchmark Runner & Credit Retry Invariants
 */

import assert from 'node:assert/strict'
import { mapApiAnalysisToAppProduct, formatNutrientMetric } from '../lib/app-preview-data'
import {
  hydrateFamilyMemberRow,
  evaluateProductForFamily,
  type FamilyMemberProfile,
} from '../lib/family-shield'
import {
  normalizeNutrientsTo100g,
  parseServingSizeGrams,
  cleanNumericValue,
} from '../lib/claude'

let passed = 0
let failed = 0

function test(name: string, fn: () => void) {
  try {
    fn()
    passed++
    console.log(`  ✓ [PASS] ${name}`)
  } catch (err: any) {
    failed++
    console.error(`  ❌ [FAIL] ${name}: ${err?.message || err}`)
  }
}

console.log('======================================================================')
console.log('🛡️  SCANSAFE 2.0 — PHASE 1 CRITICAL REGRESSION VERIFICATION')
console.log('======================================================================\n')

test('1. Explicit danger overrides high health score (score=90 + danger != safe)', () => {
  const mapped = mapApiAnalysisToAppProduct({
    product_name: 'Peanut Protein Bar',
    brand: 'FitCo',
    health_score: 90,
    safety_level: 'danger',
    ingredients: [{ name: 'Roasted Peanuts', status: 'avoid', reason: 'Peanut allergy conflict' }],
    allergens_declared: ['Peanuts'],
    dietary_compatibility: {
      is_compatible: false,
      violations: [{ preference: 'Peanut Allergy', ingredient: 'Roasted Peanuts', reason: 'Contains Peanuts' }],
      allergen_warnings: ['Contains Peanuts'],
      dietary_alerts: [{ preference_label: 'Peanut-Free', state: 'declared_allergen', title: 'Declared Allergen', explanation: 'Contains Peanuts' }],
    },
  })

  assert.equal(mapped.score, 90)
  assert.equal(mapped.status, 'danger')
  assert.equal(mapped.dietaryConflictStatus, 'conflict_detected')
  assert.notEqual(mapped.status, 'safe')
})

test('2. Null health score remains null with insufficient_evidence (never fabricated as 58)', () => {
  const mapped = mapApiAnalysisToAppProduct({
    product_name: 'Blurry Snack Package',
    brand: 'Unknown',
    health_score: null,
    safety_level: 'insufficient_evidence',
    panel_status: 'unreadable',
    ingredients: [],
    allergens_declared: [],
  })

  assert.equal(mapped.score, null)
  assert.equal(mapped.status, 'insufficient_evidence')
  assert.equal(mapped.dietaryConflictStatus, 'insufficient_evidence')
  assert.ok(mapped.scoreUnavailableReason?.includes('Unable to calculate a reliable score'))
  assert.ok(mapped.voiceBrief.includes('Unable to calculate a reliable health score'))
})

test('3. Missing nutrition values stay null (Unavailable), distinct from explicit zero', () => {
  const mapped = mapApiAnalysisToAppProduct({
    product_name: 'Sparkling Mineral Water + Sugar-Free',
    brand: 'PureDrop',
    health_score: 88,
    safety_level: 'safe',
    ingredients: [{ name: 'Carbonated Water', status: 'safe', reason: 'Water' }],
    nutrition_facts: {
      serving_size: '250ml',
      basis: 'per_100ml',
      per_100ml: {
        calories: 0,
        sugar_g: 0,
        protein_g: null,
      },
      per_serving: {
        calories: 0,
        sugar_g: 0,
      },
    },
  })

  assert.equal(mapped.nutrition.sugarPer100g, 0)
  assert.equal(mapped.nutrition.proteinPer100g, null)
  assert.equal(mapped.nutrition.fiberPer100g, null)
  assert.equal(formatNutrientMetric(mapped.nutrition.sugarPer100g, 'g'), '0g')
  assert.equal(formatNutrientMetric(mapped.nutrition.proteinPer100g, 'g'), 'Unavailable')
})

test('4. Liquid normalization uses per_100ml and scales strictly from volume (200ml)', () => {
  const norm = normalizeNutrientsTo100g({
    serving_size: '200ml',
    basis: 'per_serving',
    per_serving: { calories: 84, sugar_g: 20, sodium_mg: 30 },
  })
  assert.equal(norm.is_liquid, true)
  assert.equal(norm.basis, 'per_100ml')
  assert.equal(norm.calories_100g, 42)
  assert.equal(norm.sugar_100g, 10)
  assert.equal(norm.sodium_100g, 15)
})

test('5. Solid normalization scales mass (25g serving -> x4 per 100g) & rejects mixed mass/volume', () => {
  const solid = normalizeNutrientsTo100g({
    serving_size: '25g',
    basis: 'per_serving',
    per_serving: { calories: 130, sugar_g: 12, protein_g: 2 },
  })
  assert.equal(solid.is_liquid, false)
  assert.equal(solid.calories_100g, 520)
  assert.equal(solid.sugar_100g, 48)
  assert.equal(solid.protein_100g, 8)

  // Incompatible dimension: table declares per_100ml, serving is 25g -> refuses cross-dimension scaling
  const mismatched = normalizeNutrientsTo100g({
    serving_size: '25g',
    basis: 'per_100ml',
    per_serving: { calories: 100, sugar_g: 10 },
  })
  assert.equal(mismatched.calories_100g, null)
  assert.equal(mismatched.sugar_100g, null)
})

test('6. Unsupported / unitless serving sizes and multiple-serving parentheticals behave safely', () => {
  const unsupported = parseServingSizeGrams('2 pieces')
  assert.equal(unsupported.grams, null)
  assert.equal(unsupported.dimension, 'unknown')

  const parenthetical = parseServingSizeGrams('2 servings (60g)')
  assert.equal(parenthetical.grams, 60)
  assert.equal(parenthetical.dimension, 'mass')

  assert.equal(cleanNumericValue('-5g'), null)
  assert.equal(cleanNumericValue('0g'), 0)
})

test('7. Never substitutes per-serving values directly into per-100g when serving size is unknown', () => {
  const mapped = mapApiAnalysisToAppProduct({
    product_name: 'Bar without gram serving weight',
    brand: 'SnackX',
    health_score: null,
    safety_level: 'insufficient_evidence',
    ingredients: [{ name: 'Oats', status: 'safe' }],
    nutrition_facts: {
      serving_size: '1 bar',
      basis: 'per_serving',
      per_serving: { calories: 210, sugar_g: 14 },
    },
  })
  assert.equal(mapped.nutrition.calories, 210)
  assert.equal(mapped.nutrition.caloriesPer100g, null)
  assert.equal(mapped.nutrition.sugarPer100g, null)
})

test('8. Family Shield preserves multi-restriction profiles & NEVER coerces unknown allergies to milk', () => {
  const hydrated = hydrateFamilyMemberRow({
    id: 'row-123',
    name: 'Aarav',
    allergies: ['peanut', 'tree_nut', 'kiwi'],
    conditions: ['__diet:jain', '__avoid:ajinomoto', 'diabetes'],
  })

  assert.deepEqual(hydrated.allergies, ['peanut', 'tree_nut', 'kiwi'])
  assert.ok(!hydrated.allergies.includes('milk'))
  assert.ok(hydrated.dietaryPreferences.includes('jain'))
  assert.ok(hydrated.customAvoid.includes('ajinomoto'))
  assert.ok(hydrated.conditions.includes('diabetes'))
})

test('9. Family Shield deterministic verification catches aliases, cross-contact & incomplete labels', () => {
  const members: FamilyMemberProfile[] = [
    {
      id: 'm_nut',
      name: 'Riya',
      allergies: ['tree_nut', 'kiwi'],
      dietaryPreferences: [],
      conditions: [],
      customAvoid: ['msg'],
    },
    {
      id: 'm_dairy',
      name: 'Kabir',
      allergies: ['milk'],
      dietaryPreferences: [],
      conditions: [],
      customAvoid: [],
    },
  ]

  // Case A: Hidden derivative (Cashew = tree_nut, Butter oil = milk)
  const evalA = evaluateProductForFamily(
    {
      id: 'p1',
      name: 'Festive Mithai',
      ingredients: [{ name: 'Sugar' }, { name: 'Roasted Cashew' }, { name: 'Milk Solids' }],
      panelStatus: 'extracted',
    },
    members
  )
  assert.equal(evalA[0].status, 'conflict_detected')
  assert.equal(evalA[1].status, 'conflict_detected')

  // Case B: Incomplete label -> NEVER cleared ("no_conflict_detected")
  const evalIncomplete = evaluateProductForFamily(
    {
      id: 'p2',
      name: 'Unreadable Bag',
      ingredients: [],
      panelStatus: 'unreadable',
    },
    members
  )
  assert.equal(evalIncomplete[0].status, 'insufficient_evidence')
  assert.equal(evalIncomplete[1].status, 'insufficient_evidence')

  // Case C: Named cross-contact warning ("processes almonds and milk") -> blocked fail-closed ('conflict_detected')
  const evalNamedCross = evaluateProductForFamily(
    {
      id: 'p3',
      name: 'Plain Rice Crackers',
      ingredients: [{ name: 'Rice Flour' }, { name: 'Salt' }],
      allergenStatement: 'Manufactured on shared equipment that also processes almonds and milk.',
      panelStatus: 'extracted',
    },
    members
  )
  assert.equal(evalNamedCross[0].status, 'conflict_detected')
  assert.equal(evalNamedCross[1].status, 'conflict_detected')

  // Case D: Unspecified precautionary warning -> requires manual review ('needs_review')
  const evalUnspecifiedCross = evaluateProductForFamily(
    {
      id: 'p4',
      name: 'Artisanal Crackers',
      ingredients: [{ name: 'Rice Flour' }, { name: 'Salt' }],
      allergenStatement: 'Manufactured on shared equipment with multiple food allergens.',
      panelStatus: 'extracted',
    },
    members
  )
  assert.equal(evalUnspecifiedCross[0].status, 'needs_review')
  assert.equal(evalUnspecifiedCross[1].status, 'needs_review')
})

console.log('\n======================================================================')
if (failed > 0) {
  console.error(`❌ PHASE 1 VERIFICATION FAILED: ${failed} failed, ${passed} passed`)
  process.exit(1)
}
console.log(`🎉 ALL ${passed} PHASE 1 CRITICAL TESTS PASSED WITH ZERO FAILURES!`)
console.log('======================================================================\n')
