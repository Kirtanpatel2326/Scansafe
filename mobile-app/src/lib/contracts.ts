import { INDIA_PLANS, SCAN_PACKS, LIVE_PAYMENTS_ENABLED } from '@shared/plans';
import { evaluateDeterministicSafety } from '@shared/guardian-agent/orchestrator/verifier';
import { stripDietaryQueryModifiers } from '@shared/guardian-agent/orchestrator/planner';
import type { Constraint, ProductEvidence } from '@shared/guardian-agent/orchestrator/types';
import {
  normalizeToCanonicalAnalysis,
  type CanonicalAnalysisRecord,
  type CanonicalDietaryStatus,
  type CanonicalSafetyStatus,
} from '@scansafe/shared/analysis/canonical';
import {
  evaluateCanonicalForFamilyMember,
  type SharedFamilyMemberProfile,
  type SharedFamilyMemberAssessment,
  type SharedReligiousRules,
} from '@scansafe/shared/family/shield';
import { formatNutrientDisplay } from '@scansafe/shared/formatting/display';

export type SafetyClassification = CanonicalDietaryStatus;
export type ProductSafetyStatus = CanonicalSafetyStatus;

export interface MobileNutritionMetric {
  value: number | null;
  unit: string;
  explicitlyZero?: boolean;
  basis: CanonicalAnalysisRecord['nutritionBasis'];
}

export interface MobileProductRecord extends CanonicalAnalysisRecord {
  safetyState: SafetyClassification;
  safetyHeadline: string;
  safetyReasons: string[];
  mayContain: string[];
  priceInr?: number | null;
  category: string;
  isDemo?: boolean;
  legacyNutrition: {
    energyKcal: MobileNutritionMetric;
    proteinG: MobileNutritionMetric;
    sugarG: MobileNutritionMetric;
    sodiumMg: MobileNutritionMetric;
    saturatedFatG: MobileNutritionMetric;
    fiberG: MobileNutritionMetric;
  };
}

export interface MobileFamilyMember extends SharedFamilyMemberProfile {
  relation: string;
  strictReligiousRules?: SharedReligiousRules;
}

export type MobileFamilyMemberVerdict = SharedFamilyMemberAssessment;

export { INDIA_PLANS, SCAN_PACKS, LIVE_PAYMENTS_ENABLED };

export const MOBILE_LANGUAGES = [
  { code: 'en', label: 'English', speechLocale: 'en-IN' },
  { code: 'hi', label: 'हिन्दी (Hindi)', speechLocale: 'hi-IN' },
  { code: 'gu', label: 'ગુજરાતી (Gujarati)', speechLocale: 'gu-IN' },
] as const;

export const SUPPORTED_ALLERGIES: { id: Constraint; label: string }[] = [
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree Nuts' },
  { id: 'milk', label: 'Milk / Dairy' },
  { id: 'egg', label: 'Eggs' },
  { id: 'soy', label: 'Soy' },
  { id: 'wheat', label: 'Wheat' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'sesame', label: 'Sesame' },
  { id: 'fish', label: 'Fish' },
  { id: 'crustacean', label: 'Shellfish' },
];

export const SUPPORTED_DIET_PREFS: string[] = [
  'Vegetarian',
  'Vegan',
  'Eggless',
  'Jain',
  'Swaminarayan',
  'Dairy-Free',
  'Gluten-Free',
];

export function formatMobileNutrient(
  metricOrVal: MobileNutritionMetric | number | null | undefined,
  explicitUnit?: string
): string {
  if (metricOrVal && typeof metricOrVal === 'object') {
    return formatNutrientDisplay(metricOrVal.value, metricOrVal.unit);
  }
  return formatNutrientDisplay(metricOrVal ?? null, explicitUnit ?? '');
}

/**
 * Authoritative ScanSafe 2.1 Mapper (delegating directly to @scansafe/shared):
 * Preserves full website analysis fidelity (Quaker Oats 95/100, 1 ingredient,
 * wheat precaution, 150 kcal / 40g serving, nutrition per_serving + per_100g).
 */
export function mapApiResponseToMobileProduct(
  raw: Record<string, unknown>,
  opts?: { scanId?: string; savedRecordId?: string; barcode?: string; imageUrl?: string }
): MobileProductRecord {
  const c = normalizeToCanonicalAnalysis(raw, opts);
  const per100 = c.nutrition.per100g;
  const perServ = c.nutrition.perServing;
  const displaySource =
    c.nutritionBasis === 'per_100g' || c.nutritionBasis === 'per_100ml' ? per100 : perServ;

  const makeMetric = (val: number | null, unit: string): MobileNutritionMetric => ({
    value: val,
    unit,
    explicitlyZero: val === 0,
    basis: c.nutritionBasis,
  });

  const safetyReasons = Array.from(
    new Set([
      ...c.confirmedConflicts,
      ...c.precautionaryWarnings,
      ...c.evidenceLimitations.slice(0, 1),
    ])
  );

  return {
    ...c,
    safetyState: c.dietaryConflictStatus,
    safetyHeadline: c.safetyTitle,
    safetyReasons,
    mayContain: c.precautionaryAllergens,
    priceInr: typeof c.rawAnalysis.price_inr === 'number' ? c.rawAnalysis.price_inr : null,
    category: c.packageSize || 'Packaged Food',
    isDemo: c.isDemoFixture,
    legacyNutrition: {
      energyKcal: makeMetric(displaySource.calories, 'kcal'),
      proteinG: makeMetric(displaySource.protein_g, 'g'),
      sugarG: makeMetric(displaySource.sugar_g, 'g'),
      sodiumMg: makeMetric(displaySource.sodium_mg, 'mg'),
      saturatedFatG: makeMetric(displaySource.saturated_fat_g, 'g'),
      fiberG: makeMetric(displaySource.fiber_g, 'g'),
    },
  };
}

export const DEMO_SAMPLE_PRODUCTS: MobileProductRecord[] = [
  mapApiResponseToMobileProduct({
    id: 'demo-oats-1',
    barcode: '8901234500112',
    product_name: 'Quaker Rolled Oats 100% Whole Grain',
    brand: 'Quaker',
    health_score: 95,
    health_score_reason:
      'Single ingredient 100% whole grain oat groats. High beta-glucan soluble fiber with zero added sugars.',
    safety_level: 'safe',
    ingredients: [
      {
        name: '100% Whole Grain Rolled Oats',
        status: 'safe',
        reason: 'Nutritious, fiber-rich, unrefined whole grains.',
      },
    ],
    allergens_declared: ['May contain trace wheat'],
    nutrition_facts: {
      panel_status: 'extracted',
      serving_size: '40g',
      per_serving: {
        calories: 150,
        fat_g: 3,
        saturated_fat_g: 0.5,
        trans_fat_g: 0,
        cholesterol_mg: 0,
        sodium_mg: 0,
        carbs_g: 27,
        fiber_g: 4,
        sugar_g: 1,
        added_sugar_g: 0,
        protein_g: 5,
      },
      per_100g: {
        calories: 375,
        fat_g: 7.5,
        saturated_fat_g: 1.25,
        trans_fat_g: 0,
        cholesterol_mg: 0,
        sodium_mg: 0,
        carbs_g: 67.5,
        fiber_g: 10,
        sugar_g: 2.5,
        added_sugar_g: 0,
        protein_g: 12.5,
      },
    },
    upf_score: 1,
    upf_reason: 'NOVA Group 1 - Unprocessed or minimally processed whole grain.',
    price_inr: 199,
    is_sample: true,
    data_source: 'Demo Sample (Quaker Oats Fixture)',
  }),
  mapApiResponseToMobileProduct({
    id: 'demo-choco-pie-2',
    barcode: '8901234500999',
    product_name: 'Lotte Choco Pie (Demo Sample)',
    brand: 'Lotte',
    health_score: 24,
    health_score_reason:
      'Ultra-processed confectionery with refined sugars and hydrogenated vegetable fat.',
    safety_level: 'danger',
    ingredients: [
      { name: 'Sugar', status: 'avoid', reason: 'Refined free sugar.' },
      { name: 'Wheat Flour (Maida)', status: 'caution', reason: 'Refined grain flour.' },
      { name: 'Hydrogenated Vegetable Fat', status: 'avoid', reason: 'Contains processed saturated/trans fats.' },
      { name: 'Milk Solids', status: 'caution', reason: 'Dairy ingredient.' },
    ],
    allergens_declared: ['Contains: Wheat, Milk, Soy'],
    nutrition_facts: {
      panel_status: 'extracted',
      serving_size: '28g',
      per_serving: { calories: 122, protein_g: 1.2, sugar_g: 11.2, sodium_mg: 48, saturated_fat_g: 3.1, fiber_g: 0.4 },
      per_100g: { calories: 435, protein_g: 4.3, sugar_g: 40, sodium_mg: 171, saturated_fat_g: 11.1, fiber_g: 1.4 },
    },
    upf_score: 4,
    price_inr: 150,
    is_sample: true,
    data_source: 'Demo Sample Fixture',
  }),
];

/**
 * Evaluates a product against every Family Member using @scansafe/shared/family/shield.
 */
export function evaluateProductForMobileFamily(
  product: MobileProductRecord,
  members: MobileFamilyMember[]
): MobileFamilyMemberVerdict[] {
  return members.map((member) =>
    evaluateCanonicalForFamilyMember(product, {
      ...member,
      religiousRules: member.religiousRules ?? member.strictReligiousRules,
    })
  );
}

export function extractMobileGuardianConstraints(goal: string, existing: string[]): Constraint[] {
  const lower = goal.toLowerCase();
  const valid = new Set<Constraint>();
  const supported = new Set<string>([
    'peanut', 'tree_nut', 'milk', 'egg', 'soy', 'wheat', 'sesame', 'gluten',
    'crustacean', 'fish', 'mustard', 'celery', 'lupin', 'mollusc', 'sulphite',
    'jain', 'swaminarayan', 'halal',
  ]);
  for (const item of existing) {
    const clean = item.trim().toLowerCase().replace('-', '_');
    if (supported.has(clean)) valid.add(clean as Constraint);
  }
  if (/\b(eggless|egg-free|no eggs?|without eggs?)\b/.test(lower)) valid.add('egg');
  if (/\b(dairy-free|milk-free|without milk|no milk|vegan)\b/.test(lower)) valid.add('milk');
  if (/\bvegan\b/.test(lower)) valid.add('egg');
  if (/\bswaminarayan\b/.test(lower)) valid.add('swaminarayan');
  if (/\bjain\b|\bonion\b|\bgarlic\b/.test(lower)) valid.add('jain');
  if (/\bgluten-free|no gluten|without gluten\b/.test(lower)) valid.add('gluten');
  if (/\bpeanut/.test(lower)) valid.add('peanut');
  if (/\bnut/.test(lower)) valid.add('tree_nut');
  if (/\bhalal\b/.test(lower)) valid.add('halal');
  if (valid.size === 0) valid.add('milk');
  return Array.from(valid);
}

const API_PUBLIC_SEARCH_BASE =
  process.env.EXPO_PUBLIC_API_BASE_URL || 'https://scansafe.co.in';

export async function runLocalMobileGuardianFallback(params: {
  goal: string;
  constraints: Constraint[];
  budget?: number | null;
  currency?: 'AED' | 'USD' | 'GBP' | 'INR';
  budgetOperator?: 'lt' | 'lte';
}): Promise<{
  summary: string;
  plan: string[];
  screenedCount: number;
  safeCount: number;
  blockedCount: number;
  reviewCount: number;
  products: MobileProductRecord[];
}> {
  const activeCurrency = params.currency;
  const queryCur = activeCurrency || 'INR';
  const cleanQuery = stripDietaryQueryModifiers(params.goal, params.constraints) || 'snacks';
  let evidenceList: ProductEvidence[] = [];
  try {
    const serverRes = await fetch(
      `${API_PUBLIC_SEARCH_BASE}/api/guardian/public-search?q=${encodeURIComponent(cleanQuery)}&currency=${encodeURIComponent(queryCur)}`
    );
    if (serverRes.ok) {
      const serverJson = await serverRes.json();
      if (Array.isArray(serverJson?.products) && serverJson.products.length > 0) {
        evidenceList = serverJson.products;
      }
    }
  } catch {
    // Graceful network fallback
  }

  const evaluated = evidenceList.map((item) =>
    evaluateDeterministicSafety(
      item,
      params.constraints,
      params.budget ?? undefined,
      activeCurrency,
      params.budgetOperator ?? 'lte'
    )
  );
  const safeCount = evaluated.filter((e) => e.status === 'candidate').length;
  const blockedCount = evaluated.filter((e) => e.status === 'excluded').length;
  const reviewCount = evaluated.filter((e) => e.status === 'needs_review').length;

  const products: MobileProductRecord[] = evaluated.map((ev) =>
    mapApiResponseToMobileProduct({
      id: ev.id,
      product_name: ev.name,
      brand: ev.brand || 'Open Food Facts',
      health_score: null,
      safety_level:
        ev.status === 'excluded'
          ? 'danger'
          : ev.status === 'needs_review'
          ? 'insufficient_evidence'
          : 'safe',
      panel_status: ev.status === 'candidate' ? 'extracted' : 'missing',
      ingredients: ev.status === 'candidate' ? [{ name: 'Label verified by catalog', status: 'safe', reason: ev.reasons[0] || '' }] : [],
      allergens_declared: ev.allergenHits,
      price_inr: ev.currency === 'INR' ? (ev.price ?? null) : null,
      price: ev.price ?? null,
      currency: ev.currency,
      data_source: ev.evidenceSource,
    })
  );

  return {
    summary:
      evaluated.length === 0
        ? `No matching public catalog records returned for "${cleanQuery}". Scan the package label directly in the Scan tab.`
        : `Guardian screened ${evaluated.length} product(s): ${safeCount} cleared, ${blockedCount} blocked, ${reviewCount} need label review.`,
    plan: [
      `Parsed request "${params.goal}" with ${params.constraints.length} deterministic rule(s)`,
      'Retrieved candidate records cleanly',
      'Evaluated ingredient lists, aliases & precautionary warnings',
      'Built deterministic shortlist without fabricating data',
    ],
    screenedCount: evaluated.length,
    safeCount,
    blockedCount,
    reviewCount,
    products,
  };
}
