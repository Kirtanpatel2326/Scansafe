import type { Constraint } from '@/lib/guardian-agent/orchestrator/types'
import { cleanNumericValue, normalizeNutrientsTo100g } from '@/lib/claude'
import { normalizeToCanonicalAnalysis } from '@scansafe/shared/analysis/canonical'

export type SafetyStatus = 'safe' | 'caution' | 'danger' | 'insufficient_evidence'

export type DietaryConflictState =
  | 'conflict_detected'
  | 'needs_review'
  | 'insufficient_evidence'
  | 'no_conflict_detected'

export type NutritionBasisType =
  | 'per_100g'
  | 'per_100ml'
  | 'per_serving'
  | 'per_package'
  | 'normalized_from_serving'
  | 'unavailable'

export interface IngredientItem {
  name: string
  status: 'SAFE' | 'CAUTION' | 'AVOID'
  note: string
}

export interface AdditiveItem {
  code: string
  name: string
  risk: 'LOW' | 'MODERATE' | 'HIGH'
  note: string
}

export interface CleanSwapItem {
  id: string
  name: string
  brand: string
  score: number | null
  priceInr: number | null
  priceAed: number | null
  whyBetter: string
  source?: string
  verifiedAt?: string
}

export interface NutritionMetrics {
  servingLabel: string
  basis: NutritionBasisType
  isLiquid: boolean
  per100Unit: '100g' | '100ml' | 'unavailable'
  calories: number | null
  caloriesPer100g: number | null
  sugar: number | null
  sugarPer100g: number | null
  protein: number | null
  proteinPer100g: number | null
  sodium: number | null
  sodiumPer100g: number | null
  fiber: number | null
  fiberPer100g: number | null
  saturatedFat: number | null
  saturatedFatPer100g: number | null
  transFat: number | null
  transFatPer100g: number | null
  perPackageCalories?: number | null
  perPackageSugar?: number | null
}

export interface AppProductRecord {
  id: string
  scanId?: string
  savedRecordId?: string
  barcode: string
  brand: string
  name: string
  category: string
  score: number | null
  scoreUnavailableReason: string | null
  status: SafetyStatus
  statusTitle: string
  dietaryConflictStatus: DietaryConflictState
  novaLevel: number | null
  novaLabel: string
  summaryReason: string
  description: string
  allergensDeclared: string[]
  priceInr: number | null
  priceAed: number | null
  imageUrl?: string
  isDemoFixture?: boolean
  isLiveResult?: boolean
  panelStatus?: 'extracted' | 'unreadable' | 'missing'
  rawAnalysis?: Record<string, unknown>
  chemicalSynergies?: Array<{ title: string; detail: string }>
  greenwashingFlags?: Array<{ claim: string; reality: string }>
  nutrition: NutritionMetrics
  ingredients: IngredientItem[]
  additives: AdditiveItem[]
  cleanSwaps: CleanSwapItem[]
  voiceBrief: string
}

export function formatNutrientMetric(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(1))
  return `${rounded}${unit}`
}

/**
 * Explicit DEMO-ONLY fixtures used exclusively when a user activates Demo Mode
 * or runs the guest Sample Demo preview. Never auto-loaded as real user data.
 */
export const DEMO_PRODUCT_REGISTRY: Record<string, AppProductRecord> = {
  'dairy-milk-winter': {
    id: 'dairy-milk-winter',
    barcode: '7622201758295',
    brand: 'CADBURY (DEMO)',
    name: 'Dairy Milk Winter Wonderland',
    category: 'Festive Milk & White Chocolate',
    score: 32,
    scoreUnavailableReason: null,
    status: 'danger',
    statusTitle: 'High Health Concern',
    dietaryConflictStatus: 'needs_review',
    novaLevel: 4,
    novaLabel: 'NOVA 4 • Ultra-Processed',
    summaryReason: 'ScanSafe nutritional heuristic based on ultra-processed NOVA 4 formulation, trans fats detected, high sugar (54.0g/100g).',
    description: 'Demonstration product record for Cadbury Dairy Milk Winter Wonderland.',
    allergensDeclared: ['Milk', 'Vegetable Fats (Palm, Shea)', 'Emulsifiers (E442, E476)'],
    priceInr: 180,
    priceAed: 12,
    isDemoFixture: true,
    panelStatus: 'extracted',
    nutrition: {
      servingLabel: '1 bar (25g)',
      basis: 'per_100g',
      isLiquid: false,
      per100Unit: '100g',
      calories: 133,
      caloriesPer100g: 532,
      sugar: 13.5,
      sugarPer100g: 54.0,
      protein: 1.9,
      proteinPer100g: 7.5,
      sodium: 25,
      sodiumPer100g: 100,
      fiber: 0.6,
      fiberPer100g: 2.3,
      saturatedFat: 4.6,
      saturatedFatPer100g: 18.5,
      transFat: 0.1,
      transFatPer100g: 0.4,
    },
    ingredients: [
      { name: 'Milk', status: 'SAFE', note: 'Standard dairy ingredient providing texture and flavor' },
      { name: 'Sugar', status: 'CAUTION', note: 'Added sweetener, high glycemic impact (54.0g/100g)' },
      { name: 'Cocoa Butter', status: 'SAFE', note: 'Natural fat from cocoa bean' },
      { name: 'Cocoa Mass', status: 'SAFE', note: 'Primary chocolate component' },
      { name: 'Vegetable Fats (Palm, Shea)', status: 'CAUTION', note: 'Processed fats added for texture' },
      { name: 'Emulsifiers (E442, E476)', status: 'SAFE', note: 'Standard food grade emulsifiers used to maintain texture' },
    ],
    additives: [
      { code: 'E442', name: 'Ammonium Phosphatides', risk: 'LOW', note: 'Cocoa butter emulsifier.' },
      { code: 'E476', name: 'Polyglycerol Polyricinoleate', risk: 'MODERATE', note: 'Synthetic viscosity modifier commonly used with chocolate blends.' },
    ],
    cleanSwaps: [
      {
        id: 'amul-dark-chocolate',
        name: 'Amul 75% Single Origin Dark Chocolate',
        brand: 'AMUL (DEMO)',
        score: 86,
        priceInr: 125,
        priceAed: 9,
        whyBetter: 'Less than half the sugar, zero vegetable/palm fat fillers, and high flavanol cocoa.',
        source: 'Demonstration Pantry Catalog',
      },
    ],
    voiceBrief: 'Demo record: Dairy Milk Winter Wonderland scored 32 out of 100 due to 54 grams sugar per 100 grams and ultra-processed formulation.',
  },
  'amul-dark-chocolate': {
    id: 'amul-dark-chocolate',
    barcode: '8901262150118',
    brand: 'AMUL (DEMO)',
    name: 'Amul 75% Single Origin Dark Chocolate',
    category: 'Dark Chocolate',
    score: 86,
    scoreUnavailableReason: null,
    status: 'safe',
    statusTitle: 'No Conflict Detected • Favorable Nutrition',
    dietaryConflictStatus: 'no_conflict_detected',
    novaLevel: 2,
    novaLabel: 'NOVA 2 • Minimal Ingredients',
    summaryReason: 'Clean high-cocoa dark chocolate with zero palm oil fillers and moderate sugar.',
    description: 'Demonstration product record for Amul 75% Dark Chocolate.',
    allergensDeclared: ['Processed in facility handling nuts and milk'],
    priceInr: 125,
    priceAed: 9,
    isDemoFixture: true,
    panelStatus: 'extracted',
    nutrition: {
      servingLabel: '1 portion (25g)',
      basis: 'per_100g',
      isLiquid: false,
      per100Unit: '100g',
      calories: 142,
      caloriesPer100g: 568,
      sugar: 5.5,
      sugarPer100g: 22.0,
      protein: 2.3,
      proteinPer100g: 9.2,
      sodium: 8,
      sodiumPer100g: 32,
      fiber: 2.4,
      fiberPer100g: 9.5,
      saturatedFat: 6.2,
      saturatedFatPer100g: 24.8,
      transFat: 0,
      transFatPer100g: 0,
    },
    ingredients: [
      { name: 'Cocoa Solids', status: 'SAFE', note: 'Rich in antioxidants and natural cocoa mass' },
      { name: 'Cocoa Butter', status: 'SAFE', note: 'Pure cocoa fat with zero palm oil blend' },
      { name: 'Sugar', status: 'CAUTION', note: 'Declared moderate sugar (22g/100g)' },
      { name: 'Permitted Emulsifier (E322 Soy Lecithin)', status: 'SAFE', note: 'Plant-derived lecithin' },
    ],
    additives: [{ code: 'E322', name: 'Soy Lecithin', risk: 'LOW', note: 'Common plant emulsifier.' }],
    cleanSwaps: [],
    voiceBrief: 'Demo record: Amul 75% Dark Chocolate scored 86 out of 100 with zero palm oil and zero trans fats.',
  },
  'olive-makhana': {
    id: 'olive-makhana',
    barcode: '8906001245781',
    brand: 'SATVIK ROAST (DEMO)',
    name: 'Olive Roasted Fox Nuts (Makhana)',
    category: 'Swaminarayan & Jain Friendly Snack',
    score: 91,
    scoreUnavailableReason: null,
    status: 'safe',
    statusTitle: 'No Conflict Detected • Favorable Nutrition',
    dietaryConflictStatus: 'no_conflict_detected',
    novaLevel: 1,
    novaLabel: 'NOVA 1 • Unprocessed Whole Food',
    summaryReason: 'Whole roasted lotus seeds in extra virgin olive oil with rock salt. No onion, garlic, hing, root veg, or additives.',
    description: 'Demonstration Swaminarayan and Jain-friendly roasted fox nuts.',
    allergensDeclared: ['No major allergens declared'],
    priceInr: 120,
    priceAed: 12,
    isDemoFixture: true,
    panelStatus: 'extracted',
    nutrition: {
      servingLabel: '1 bowl (30g)',
      basis: 'per_100g',
      isLiquid: false,
      per100Unit: '100g',
      calories: 108,
      caloriesPer100g: 360,
      sugar: 0.4,
      sugarPer100g: 1.4,
      protein: 2.9,
      proteinPer100g: 9.7,
      sodium: 85,
      sodiumPer100g: 283,
      fiber: 2.1,
      fiberPer100g: 7.1,
      saturatedFat: 0.4,
      saturatedFatPer100g: 1.4,
      transFat: 0,
      transFatPer100g: 0,
    },
    ingredients: [
      { name: 'Popped Lotus Seeds (Makhana)', status: 'SAFE', note: 'High-protein popped whole seed' },
      { name: 'Extra Virgin Olive Oil', status: 'SAFE', note: 'Heart-healthy monounsaturated fat' },
      { name: 'Rock Salt (Sendha Namak)', status: 'SAFE', note: 'Unrefined culinary mineral salt' },
      { name: 'Black Pepper', status: 'SAFE', note: 'Natural whole spice, root-free' },
    ],
    additives: [],
    cleanSwaps: [],
    voiceBrief: 'Demo record: Olive Roasted Fox Nuts scored 91 out of 100 with zero artificial additives.',
  },
}

// Strict alias only kept if explicitly imported under demo mode; production code MUST start empty
export const APP_PRODUCT_REGISTRY = DEMO_PRODUCT_REGISTRY

export const SCAN_DIET_PROFILE_OPTIONS = [
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'eggless', label: 'Eggless' },
  { id: 'jain', label: 'Jain Diet (No Roots)' },
  { id: 'swaminarayan', label: 'Swaminarayan Safe' },
  { id: 'halal', label: 'Halal' },
  { id: 'dairy-free', label: 'Dairy-Free' },
  { id: 'gluten-free', label: 'Gluten-Free' },
  { id: 'nut-free', label: 'Nut-Free' },
  { id: 'diabetic', label: 'Low Sugar / Diabetic' },
  { id: 'hypertension', label: 'Hypertension' },
  { id: 'pregnancy', label: 'Pregnancy-Safe' },
  { id: 'cardiovascular', label: 'Heart-Conscious' },
  { id: 'pcod-pcos', label: 'PCOD / PCOS Care' },
  { id: 'kids-safe', label: 'Kids Clean Screen' },
  { id: 'renal-kidney', label: 'Renal / Kidney Care' },
] as const

export const COMPARE_HEALTH_PROFILES = [
  { id: 'diabetic', label: 'Diabetic-Friendly (Low Glycemic)' },
  { id: 'hypertension', label: 'Hypertension (Low Sodium)' },
  { id: 'gluten_free', label: 'Gluten-Free' },
  { id: 'dairy_free', label: 'Dairy-Free (Milk Protein Allergy)' },
  { id: 'lactose_free', label: 'Lactose Intolerant' },
  { id: 'soy_free', label: 'Soy-Free' },
  { id: 'nut_free', label: 'Nut-Allergy (Peanut & Tree Nut)' },
  { id: 'weight_loss', label: 'Weight Loss (Low Cal/Fat)' },
  { id: 'high_protein', label: 'High Protein (Fitness Goal)' },
  { id: 'vegan', label: 'Vegan / Plant-Based' },
  { id: 'kid_safe', label: 'Kid-Safe (No Harmful Colors/Preservatives)' },
] as const

export const APP_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'gu', label: 'ગુજરાતી (Gujarati)' },
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'te', label: 'తెలుగు (Telugu)' },
  { code: 'bn', label: 'বাংলা (Bengali)' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml', label: 'മലയാളം (Malayalam)' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ (Punjabi)' },
  { code: 'ur', label: 'اردو (Urdu)' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'pt', label: 'Português' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
] as const

function determineDietaryConflictState(raw: Record<string, any>, ingredientsCount: number, panelStatus: string): DietaryConflictState {
  const compat = raw?.dietary_compatibility
  const alerts: Array<{ state?: string }> = Array.isArray(compat?.dietary_alerts) ? compat.dietary_alerts : []

  if (
    compat?.is_compatible === false ||
    (Array.isArray(compat?.violations) && compat.violations.length > 0) ||
    (Array.isArray(compat?.allergen_warnings) && compat.allergen_warnings.length > 0) ||
    alerts.some((a) => a?.state === 'declared' || a?.state === 'declared_allergen' || a?.state === 'potential_match')
  ) {
    return 'conflict_detected'
  }

  if (
    panelStatus === 'unreadable' ||
    panelStatus === 'missing' ||
    ingredientsCount === 0 ||
    alerts.some((a) => a?.state === 'insufficient_info' || a?.state === 'insufficient_evidence')
  ) {
    return 'insufficient_evidence'
  }

  if (
    alerts.some((a) => a?.state === 'cross_contact' || a?.state === 'may_contain') ||
    (Array.isArray(compat?.unsupported_preferences) && compat.unsupported_preferences.length > 0)
  ) {
    return 'needs_review'
  }

  return 'no_conflict_detected'
}

/**
 * Normalizes any raw backend product analysis / DB scan row / barcode lookup payload
 * into an AppProductRecord with strict safety precedence, null preservation,
 * and dimension-safe nutrition normalization.
 */
export function mapApiAnalysisToAppProduct(
  raw: Record<string, any>,
  opts?: { scanId?: string; savedRecordId?: string; barcode?: string; imageUrl?: string }
): AppProductRecord {
  const c = normalizeToCanonicalAnalysis(raw, opts)
  const nf = (c.rawAnalysis?.nutrition_facts || {}) as Record<string, any>
  const perPkg = (nf?.per_package || {}) as Record<string, any>
  const normalized = normalizeNutrientsTo100g(nf)

  const pickVal = (sharedVal: number | null, normFallback: number | null): number | null => {
    const chosen = sharedVal !== null && sharedVal !== undefined ? sharedVal : normFallback
    return chosen !== null && Number.isFinite(chosen) ? Number(chosen.toFixed(1)) : null
  }

  return {
    id: c.id,
    scanId: c.scanId,
    savedRecordId: c.savedRecordId,
    barcode: c.barcode || `scan_${Date.now()}`,
    brand: c.brand,
    name: c.name,
    category: c.packageSize || 'Packaged Food',
    score: c.score,
    scoreUnavailableReason: c.scoreUnavailableReason,
    status: c.safetyStatus,
    statusTitle: c.safetyTitle,
    dietaryConflictStatus: c.dietaryConflictStatus,
    novaLevel: c.novaLevel,
    novaLabel: c.novaLabel,
    summaryReason: c.healthScoreReason || c.safetyTitle,
    description: String(c.rawAnalysis?.description || c.healthScoreReason || `${c.name} label analysis.`),
    allergensDeclared: c.allergensDeclared,
    priceInr: typeof c.rawAnalysis?.price_inr === 'number' ? c.rawAnalysis.price_inr : null,
    priceAed: typeof c.rawAnalysis?.price_aed === 'number' ? c.rawAnalysis.price_aed : null,
    imageUrl: c.imageUrl,
    isDemoFixture: c.isDemoFixture,
    isLiveResult: !c.isDemoFixture,
    panelStatus: c.labelCompleteness === 'unreadable' ? 'unreadable' : c.labelCompleteness === 'missing' ? 'missing' : 'extracted',
    rawAnalysis: c.rawAnalysis,
    chemicalSynergies: c.chemicalSynergies.length > 0 ? c.chemicalSynergies : undefined,
    greenwashingFlags: c.greenwashingFlags.length > 0 ? c.greenwashingFlags : undefined,
    nutrition: {
      servingLabel: c.nutrition.servingLabel,
      basis: c.nutritionBasis,
      isLiquid: c.nutrition.isLiquid || normalized.is_liquid,
      per100Unit: (c.nutrition.per100Unit === '100ml' ? '100ml' : c.nutrition.per100Unit === 'unavailable' ? 'unavailable' : '100g') as NutritionMetrics['per100Unit'],
      calories: pickVal(c.nutrition.perServing.calories, null),
      caloriesPer100g: pickVal(c.nutrition.per100g.calories, normalized.calories_100g),
      sugar: pickVal(c.nutrition.perServing.sugar_g, null),
      sugarPer100g: pickVal(c.nutrition.per100g.sugar_g, normalized.sugar_100g),
      protein: pickVal(c.nutrition.perServing.protein_g, null),
      proteinPer100g: pickVal(c.nutrition.per100g.protein_g, normalized.protein_100g),
      sodium: pickVal(c.nutrition.perServing.sodium_mg, null),
      sodiumPer100g: pickVal(c.nutrition.per100g.sodium_mg, normalized.sodium_100g),
      fiber: pickVal(c.nutrition.perServing.fiber_g, null),
      fiberPer100g: pickVal(c.nutrition.per100g.fiber_g, normalized.fiber_100g),
      saturatedFat: pickVal(c.nutrition.perServing.saturated_fat_g, null),
      saturatedFatPer100g: pickVal(c.nutrition.per100g.saturated_fat_g, normalized.saturated_fat_100g),
      transFat: pickVal(c.nutrition.perServing.trans_fat_g, null),
      transFatPer100g: pickVal(c.nutrition.per100g.trans_fat_g, normalized.trans_fat_100g),
      perPackageCalories: cleanNumericValue(perPkg?.calories),
      perPackageSugar: cleanNumericValue(perPkg?.sugar_g),
    },
    ingredients: c.ingredients,
    additives: c.additives,
    cleanSwaps: c.smartSwaps,
    voiceBrief: c.voiceBrief,
  }
}

export const PRICING_TIERS = {
  monthly: [
    {
      id: 'in_standard_monthly',
      name: 'Standard',
      badge: 'STUDENT FRIENDLY',
      price: '₹49',
      cadence: '/mo',
      sub: '20 SCANS / MONTH • NO GUARDIAN AGENT',
      highlight: false,
      gold: false,
      features: [
        { ok: true, text: '20 Food Label Scans / month' },
        { ok: true, text: 'Allergen & Additive Screening' },
        { ok: false, text: 'No Guardian AI Agent' },
      ],
    },
    {
      id: 'in_pro_monthly',
      name: 'Pro',
      badge: 'MOST POPULAR ★',
      price: '₹149',
      cadence: '/mo',
      sub: '40 SCANS / MONTH • WITH GUARDIAN AGENT',
      highlight: true,
      gold: false,
      features: [
        { ok: true, text: '40 Food Label Scans / month' },
        { ok: true, text: 'Guardian AI Autonomous Agent' },
        { ok: true, text: 'Family Shield & PDF Reports' },
      ],
    },
    {
      id: 'in_super_monthly',
      name: 'Super',
      badge: 'UNLIMITED ♛',
      price: '₹299',
      cadence: '/mo',
      sub: 'UNLIMITED SCANS • UNLIMITED GUARDIAN AGENT',
      highlight: false,
      gold: true,
      features: [
        { ok: true, text: 'Unlimited Food Scans & Guardian AI' },
        { ok: true, text: 'Unlimited Family Profiles & Exports' },
      ],
    },
  ],
} as const
