import assert from 'node:assert/strict';
import {
  mapApiResponseToMobileProduct,
  evaluateProductForMobileFamily,
  formatMobileNutrient,
  INDIA_PLANS,
} from '../contracts';

// 1. Danger overrides high health score
const contradiction = mapApiResponseToMobileProduct({
  product_name: 'Sugary Nut Snack',
  health_score: 90,
  safety_level: 'danger',
  ingredients_text: 'Peanuts, sugar',
});
assert.equal(contradiction.safetyState, 'conflict_detected');
assert.equal(contradiction.score, 90);

// 2. Null health score stays null — never fabricated to 58
const missingScore = mapApiResponseToMobileProduct({
  product_name: 'Blurry Photo',
  health_score: null,
  safety_level: 'insufficient_evidence',
  ingredients_text: '',
});
assert.equal(missingScore.score, null);
assert.equal(missingScore.safetyState, 'insufficient_evidence');

// 3. Nutrition unavailable stays Unavailable while 0 stays 0
assert.equal(
  formatMobileNutrient({ value: null, unit: 'g', basis: 'per_100g' }),
  'Unavailable'
);
assert.equal(
  formatMobileNutrient({ value: 0, unit: 'g', explicitlyZero: true, basis: 'per_100g' }),
  '0 g'
);

// 4. Family Shield preserves tree_nut without converting to milk & fails closed on missing ingredients
const verdicts = evaluateProductForMobileFamily(contradiction, [
  {
    id: 'm1',
    name: 'Diya',
    relation: 'Child',
    allergies: ['peanut'],
    dietaryPreferences: ['Eggless'],
    customAvoid: [],
    strictReligiousRules: { excludeRootVeg: false },
  },
]);
assert.equal(verdicts[0].status, 'conflict_detected');

const missingVerdicts = evaluateProductForMobileFamily(missingScore, [
  {
    id: 'm1',
    name: 'Diya',
    relation: 'Child',
    allergies: ['tree_nut'],
    dietaryPreferences: [],
    customAvoid: [],
    strictReligiousRules: { excludeRootVeg: false },
  },
]);
assert.equal(missingVerdicts[0].status, 'insufficient_evidence');

// 5. Plans pricing parity
assert.equal(INDIA_PLANS.in_standard_monthly.priceInr, 49);
assert.equal(INDIA_PLANS.in_pro_monthly.priceInr, 149);
assert.equal(INDIA_PLANS.in_super_monthly.priceInr, 299);

console.log('mobile-app contract parity tests passed (5/5)');
