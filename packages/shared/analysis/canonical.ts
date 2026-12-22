import {
  cleanNumericValue,
  normalizeCanonicalNutrition,
  type NormalizedNutritionValues,
} from '../nutrition/normalize';
import {
  classifyAllergenStatements,
} from '../ingredients/allergens';
import { reportSchemaMismatches } from '../validation/analysis-schema';

export type CanonicalSafetyStatus = 'safe' | 'caution' | 'danger' | 'insufficient_evidence';

export type CanonicalDietaryStatus =
  | 'no_conflict_detected'
  | 'conflict_detected'
  | 'needs_review'
  | 'insufficient_evidence';

export type CanonicalNutritionBasis =
  | 'per_100g'
  | 'per_100ml'
  | 'per_serving'
  | 'per_package'
  | 'unavailable';

export interface CanonicalIngredientItem {
  name: string;
  status: 'SAFE' | 'CAUTION' | 'AVOID';
  note: string;
}

export interface CanonicalAdditiveItem {
  code: string;
  name: string;
  risk: 'LOW' | 'MODERATE' | 'HIGH';
  note: string;
}

export interface CanonicalSmartSwap {
  id: string;
  name: string;
  brand: string;
  score: number | null;
  priceInr: number | null;
  priceAed: number | null;
  whyBetter: string;
  source?: string;
  verifiedAt?: string;
}

export interface CanonicalAnalysisRecord {
  id: string;
  analysisVersion: string;
  scanId?: string;
  savedRecordId?: string;
  barcode: string;
  name: string;
  brand: string;
  imageUrl?: string;
  packageSize: string | null;
  servingSize: string | null;

  // Nutritional Quality (strictly separate from dietary compatibility)
  score: number | null;
  scoreUnavailableReason: string | null;
  healthScoreReason: string;
  rawSafetyLevel: 'safe' | 'moderate' | 'danger' | 'insufficient_evidence';

  // Separated Safety & Compatibility Verdicts
  safetyStatus: CanonicalSafetyStatus;
  safetyTitle: string;
  dietaryConflictStatus: CanonicalDietaryStatus;
  confirmedConflicts: string[];
  precautionaryWarnings: string[];
  labelCompleteness: 'complete' | 'partial' | 'unreadable' | 'missing';
  evidenceReliability: 'label_extracted' | 'crowdsourced' | 'incomplete';

  // Ingredients & Additives
  ingredients: CanonicalIngredientItem[];
  ingredientsRaw: string;
  additives: CanonicalAdditiveItem[];
  allergensDeclared: string[];
  precautionaryAllergens: string[];
  freeFromClaims: { certified: string[]; unverified: string[] };

  // Dietary & Lifestyle
  vegetarianStatus: 'vegetarian' | 'non_vegetarian' | 'unknown';
  religiousCompatibility: {
    jain: 'no_conflict_detected' | 'conflict_detected' | 'needs_review';
    swaminarayan: 'no_conflict_detected' | 'conflict_detected' | 'needs_review';
    halal: 'no_conflict_detected' | 'conflict_detected' | 'needs_review';
  };
  dietaryCompatibility: Record<string, unknown> | null;

  // Structured Nutrition
  nutritionBasis: CanonicalNutritionBasis;
  nutrition: {
    servingLabel: string;
    isLiquid: boolean;
    per100Unit: string;
    perServing: NormalizedNutritionValues;
    per100g: NormalizedNutritionValues;
  };

  // Processing & Intelligence
  novaLevel: number | null;
  novaLabel: string;
  upfReason: string | null;
  glycemicEstimate: 'low' | 'medium' | 'high' | null;
  glycemicReason: string | null;
  chemicalSynergies: Array<{ title: string; detail: string }>;
  greenwashingFlags: Array<{ claim: string; reality: string }>;
  smartSwaps: CanonicalSmartSwap[];
  recommendations: string[];
  marketingClaims: string[];

  // Provenance & Voice
  dataSource: string;
  evidenceLimitations: string[];
  evidenceTimestamp: string;
  voiceBrief: string;
  isDemoFixture: boolean;
  rawAnalysis: Record<string, unknown>;
}

function parseIngredientsFromAny(raw: Record<string, unknown>): {
  items: CanonicalIngredientItem[];
  rawText: string;
} {
  const arr = Array.isArray(raw.ingredients)
    ? raw.ingredients
    : Array.isArray(raw.ingredients_breakdown)
    ? raw.ingredients_breakdown
    : [];

  if (arr.length > 0) {
    const mapped: CanonicalIngredientItem[] = arr.map((entry: unknown) => {
      if (typeof entry === 'string') {
        return { name: entry.trim(), status: 'SAFE', note: 'Extracted from packaging label.' };
      }
      const row = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const st = String(row.status ?? row.flag ?? 'safe').toLowerCase();
      return {
        name: String(row.name ?? 'Ingredient').trim(),
        status:
          st === 'avoid' || st === 'danger'
            ? 'AVOID'
            : st === 'caution' || st === 'warn'
            ? 'CAUTION'
            : 'SAFE',
        note: String(row.reason ?? row.purpose ?? row.note ?? 'Declared packaging ingredient.'),
      };
    });
    const joined =
      typeof raw.ingredients_text === 'string' && raw.ingredients_text.trim()
        ? raw.ingredients_text.trim()
        : mapped.map((m) => m.name).join(', ');
    return { items: mapped, rawText: joined };
  }

  const rawText = String(raw.ingredients_text ?? raw.ingredientsRaw ?? '').trim();
  if (!rawText) return { items: [], rawText: '' };

  const split = rawText
    .split(/,(?![^(]*\))/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    items: split.map((name) => ({ name, status: 'SAFE', note: 'Extracted from ingredient text.' })),
    rawText,
  };
}

function deriveVegetarianAndReligious(rawText: string): {
  vegetarianStatus: CanonicalAnalysisRecord['vegetarianStatus'];
  religiousCompatibility: CanonicalAnalysisRecord['religiousCompatibility'];
} {
  if (!rawText.trim()) {
    return {
      vegetarianStatus: 'unknown',
      religiousCompatibility: {
        jain: 'needs_review',
        swaminarayan: 'needs_review',
        halal: 'needs_review',
      },
    };
  }
  const lower = rawText.toLowerCase();
  const nonVeg = /\b(meat|chicken|beef|pork|lamb|mutton|fish|prawn|shrimp|gelatin|lard|tallow|carmine|e120|rennet)\b/.test(lower);
  const hasEgg = /\b(egg|eggs|albumin|ovalbumin|mayonnaise|lysozyme)\b/.test(lower);
  const jainConflict = nonVeg || hasEgg || /\b(onion|garlic|potato|carrot|radish|ginger|beetroot|honey|yeast|mushroom)\b/.test(lower);
  const swamiConflict = nonVeg || hasEgg || /\b(onion|garlic|hing|asafoetida|masoor|alcohol|wine|beer|rum)\b/.test(lower);
  const halalConflict = /\b(pork|bacon|ham|lard|porcine|alcohol|ethanol|wine|beer|rum|whisky|carmine|e120|gelatin)\b/.test(lower);

  return {
    vegetarianStatus: nonVeg ? 'non_vegetarian' : 'vegetarian',
    religiousCompatibility: {
      jain: jainConflict ? 'conflict_detected' : 'no_conflict_detected',
      swaminarayan: swamiConflict ? 'conflict_detected' : 'no_conflict_detected',
      halal: halalConflict ? 'conflict_detected' : 'no_conflict_detected',
    },
  };
}

/**
 * Single Shared Canonical Normalizer for ScanSafe 2.1 (Website == Android == iPhone).
 */
export function normalizeToCanonicalAnalysis(
  rawInput: Record<string, unknown>,
  opts?: { barcode?: string; imageUrl?: string; scanId?: string; savedRecordId?: string }
): CanonicalAnalysisRecord {
  const unwrapped =
    rawInput?.result_json && typeof rawInput.result_json === 'object'
      ? ({ ...(rawInput.result_json as Record<string, unknown>), barcode: rawInput.barcode ?? (rawInput.result_json as Record<string, unknown>).barcode } as Record<string, unknown>)
      : rawInput;

  reportSchemaMismatches(unwrapped, 'normalizeToCanonicalAnalysis');

  const panelStatusRaw = String(
    unwrapped.panel_status ??
      (unwrapped.nutrition_facts as Record<string, unknown> | undefined)?.panel_status ??
      'extracted'
  ).toLowerCase();

  const panelStatus: 'extracted' | 'unreadable' | 'missing' =
    panelStatusRaw === 'unreadable' ? 'unreadable' : panelStatusRaw === 'missing' ? 'missing' : 'extracted';

  const { items: ingredients, rawText: ingredientsRaw } = parseIngredientsFromAny(unwrapped);

  // Gather ALL allergen & cross-contact fields across backend & legacy formats
  const rawAllergenList: string[] = Array.from(
    new Set([
      ...(Array.isArray(unwrapped.allergens_declared) ? unwrapped.allergens_declared.map(String) : []),
      ...(Array.isArray(unwrapped.allergens) ? unwrapped.allergens.map(String) : []),
      ...(Array.isArray(unwrapped.allergens_detected) ? unwrapped.allergens_detected.map(String) : []),
      ...(Array.isArray(unwrapped.may_contain) ? unwrapped.may_contain.map((m) => `May contain ${String(m)}`) : []),
    ])
  ).filter((s) => s.trim().length > 0);

  const frontClaims = [
    ...(Array.isArray(unwrapped.front_claims) ? unwrapped.front_claims.map(String) : []),
    ...(Array.isArray(unwrapped.marketing_claims) ? unwrapped.marketing_claims.map(String) : []),
  ];
  const allergenSep = classifyAllergenStatements(rawAllergenList, frontClaims);

  // Dietary compatibility & alerts inspection
  const compatObj =
    unwrapped.dietary_compatibility && typeof unwrapped.dietary_compatibility === 'object'
      ? (unwrapped.dietary_compatibility as Record<string, unknown>)
      : null;

  const alerts = Array.isArray(unwrapped.dietary_alerts)
    ? unwrapped.dietary_alerts
    : Array.isArray(compatObj?.dietary_alerts)
    ? (compatObj.dietary_alerts as unknown[])
    : [];

  const confirmedConflicts: string[] = [];
  const alertPrecautions: string[] = [];

  if (compatObj?.is_compatible === false && Array.isArray(compatObj.violations)) {
    for (const v of compatObj.violations as Array<Record<string, unknown>>) {
      const reason = String(v.reason ?? v.ingredient ?? 'Contains an ingredient you avoid.');
      if (reason) confirmedConflicts.push(reason);
    }
  }

  for (const a of alerts) {
    const item = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>;
    const st = String(item.state ?? '').toLowerCase();
    const sev = String(item.severity ?? '').toLowerCase();
    const msg = String(item.explanation ?? item.message ?? item.title ?? '').trim();
    if (sev === 'danger' || st === 'declared' || st === 'potential_match') {
      confirmedConflicts.push(msg || 'Contains an ingredient you avoid.');
    } else if (st === 'cross_contact') {
      alertPrecautions.push(msg || 'Potential cross-contact warning.');
    }
  }

  for (const ing of ingredients) {
    if (ing.status === 'AVOID') {
      confirmedConflicts.push(`${ing.name}: ${ing.note || 'Flagged as ingredient to avoid.'}`);
    } else if (ing.status === 'CAUTION') {
      alertPrecautions.push(`${ing.name}: ${ing.note || 'Flagged for review.'}`);
    }
  }

  const precautionaryWarnings = Array.from(
    new Set([...allergenSep.precautionaryStatements, ...alertPrecautions])
  );

  // Health Score: NEVER invent synthetic score when null or insufficient_evidence
  const rawSafetyStr = String(unwrapped.safety_level ?? unwrapped.safety_status ?? '').toLowerCase();
  if ((rawSafetyStr === 'danger' || rawSafetyStr === 'conflict_detected') && confirmedConflicts.length === 0) {
    confirmedConflicts.push(
      String(unwrapped.health_score_reason || 'Explicit danger warning flagged in product analysis.')
    );
  }
  const rawScore = cleanNumericValue(unwrapped.health_score ?? unwrapped.score);
  const isExplicitInsufficient =
    rawSafetyStr === 'insufficient_evidence' || panelStatus === 'unreadable' || panelStatus === 'missing';

  const score: number | null =
    isExplicitInsufficient
      ? rawScore !== null && rawSafetyStr !== 'insufficient_evidence'
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : null
      : rawScore !== null
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : null;

  const scoreUnavailableReason =
    score === null
      ? 'Unable to calculate a reliable score. Please provide a clearer photo showing complete nutrition facts and ingredients.'
      : null;

  // Authoritative dietary conflict status
  let dietaryConflictStatus: CanonicalDietaryStatus;
  if (
    rawSafetyStr === 'danger' ||
    rawSafetyStr === 'conflict_detected' ||
    confirmedConflicts.length > 0 ||
    compatObj?.status === 'incompatible'
  ) {
    dietaryConflictStatus = 'conflict_detected';
  } else if (isExplicitInsufficient || ingredients.length === 0) {
    dietaryConflictStatus = 'insufficient_evidence';
  } else if (
    precautionaryWarnings.length > 0 ||
    compatObj?.status === 'needs_review' ||
    rawSafetyStr === 'needs_review'
  ) {
    dietaryConflictStatus = 'needs_review';
  } else {
    dietaryConflictStatus = 'no_conflict_detected';
  }

  // Overall Safety Hierarchy (Phase 2.1 strict rules):
  // 1. Explicit danger / confirmed conflict ALWAYS wins over numeric score
  // 2. Explicit insufficient_evidence / unreadable / missing ingredients -> NEVER no_conflict_detected
  // 3. Explicit moderate / caution / precautionary review -> preserves caution
  let safetyStatus: CanonicalSafetyStatus;
  let safetyTitle: string;
  let rawSafetyLevel: CanonicalAnalysisRecord['rawSafetyLevel'];

  if (rawSafetyStr === 'danger' || rawSafetyStr === 'conflict_detected' || dietaryConflictStatus === 'conflict_detected') {
    safetyStatus = 'danger';
    rawSafetyLevel = 'danger';
    safetyTitle =
      confirmedConflicts.length > 0
        ? 'Contains an ingredient you avoid.'
        : 'High concern flagged in product analysis.';
  } else if (
    isExplicitInsufficient ||
    ingredients.length === 0 ||
    score === null
  ) {
    safetyStatus = 'insufficient_evidence';
    rawSafetyLevel = 'insufficient_evidence';
    safetyTitle = 'Unable to verify because the label is incomplete.';
  } else if (
    rawSafetyStr === 'moderate' ||
    rawSafetyStr === 'caution' ||
    rawSafetyStr === 'needs_review' ||
    dietaryConflictStatus === 'needs_review' ||
    score < 75
  ) {
    safetyStatus = score < 45 ? 'danger' : 'caution';
    rawSafetyLevel = score < 45 ? 'danger' : 'moderate';
    safetyTitle =
      precautionaryWarnings.length > 0
        ? 'Potential cross-contact warning — check physical packaging.'
        : 'Moderate nutritional profile — review panel details.';
  } else {
    safetyStatus = 'safe';
    rawSafetyLevel = 'safe';
    safetyTitle = 'No conflict found in the available label information.';
  }

  // Nutrition extraction supporting BOTH nutrition_facts.{per_serving, per_100g, per_100ml} & flat/legacy nutrition_per_100g
  const nfRaw =
    unwrapped.nutrition_facts && typeof unwrapped.nutrition_facts === 'object'
      ? ({ ...(unwrapped.nutrition_facts as Record<string, unknown>) } as Record<string, unknown>)
      : ({} as Record<string, unknown>);

  if (!nfRaw.per_100g && unwrapped.nutrition_per_100g && typeof unwrapped.nutrition_per_100g === 'object') {
    nfRaw.per_100g = unwrapped.nutrition_per_100g;
  }
  if (!nfRaw.per_100g && unwrapped.nutrition && typeof unwrapped.nutrition === 'object') {
    nfRaw.per_100g = unwrapped.nutrition;
  }
  if (!nfRaw.serving_size && typeof unwrapped.serving_size === 'string') {
    nfRaw.serving_size = unwrapped.serving_size;
  }
  if (!nfRaw.basis && typeof unwrapped.nutrition_basis === 'string') {
    nfRaw.basis = unwrapped.nutrition_basis;
  }

  const normalizedNutri = normalizeCanonicalNutrition(nfRaw);

  const additives: CanonicalAdditiveItem[] = Array.isArray(unwrapped.additives)
    ? unwrapped.additives.map((ad: unknown) => {
        const row = (ad && typeof ad === 'object' ? ad : {}) as Record<string, unknown>;
        const rk = String(row.risk ?? 'low').toLowerCase();
        return {
          code: String(row.code ?? 'ADD'),
          name: String(row.name ?? 'Additive'),
          risk: rk === 'high' ? 'HIGH' : rk === 'medium' || rk === 'moderate' ? 'MODERATE' : 'LOW',
          note: String(row.description ?? row.reason ?? row.note ?? 'Formulation additive.'),
        };
      })
    : [];

  const smartSwaps: CanonicalSmartSwap[] = Array.isArray(unwrapped.smart_swaps)
    ? unwrapped.smart_swaps.map((sw: unknown, i: number) => {
        const row = (sw && typeof sw === 'object' ? sw : {}) as Record<string, unknown>;
        return {
          id: String(row.id ?? `swap-${i}`),
          name: String(row.name ?? row.product_name ?? 'Alternative Product'),
          brand: String(row.brand ?? 'Verified Brand'),
          score: cleanNumericValue(row.health_score ?? row.score),
          priceInr: cleanNumericValue(row.estimated_price_inr ?? row.price_inr),
          priceAed: cleanNumericValue(row.price_aed),
          whyBetter: String(row.why_better ?? row.reason ?? 'Cleaner alternative.'),
          source: row.source ? String(row.source) : undefined,
          verifiedAt: row.verified_at ? String(row.verified_at) : undefined,
        };
      })
    : [];

  const novaNum = cleanNumericValue(unwrapped.upf_score);
  const novaLevel = novaNum !== null ? Math.max(1, Math.min(4, Math.round(novaNum))) : null;

  const giRaw = String(unwrapped.glycemic_index_estimate ?? '').toLowerCase();
  const glycemicEstimate =
    giRaw === 'low' || giRaw === 'medium' || giRaw === 'high' ? giRaw : null;

  const productName = String(unwrapped.product_name ?? unwrapped.name ?? 'Scanned Food Product');
  const brand = String(unwrapped.brand ?? 'Unverified Brand');
  const barcode = String(opts?.barcode ?? unwrapped.barcode ?? unwrapped.id ?? '');
  const servingSize = normalizedNutri.serving_size_label;
  const packageSize = unwrapped.pack_size ? String(unwrapped.pack_size) : unwrapped.variant ? String(unwrapped.variant) : null;

  const { vegetarianStatus, religiousCompatibility } = deriveVegetarianAndReligious(ingredientsRaw);

  const evidenceLimitations: string[] = [
    ...(panelStatus !== 'extracted' || ingredients.length === 0
      ? ['Packaging ingredients or nutrition table were incomplete or unreadable.']
      : []),
    'Please check the physical package before consuming. ScanSafe does not provide medical advice.',
  ];

  const voiceBrief =
    score === null
      ? `${productName} by ${brand}. Unable to calculate a reliable health score because label evidence is incomplete. ${safetyTitle}`
      : `${productName} by ${brand}. Health score ${score} out of 100. ${safetyTitle}`;

  return {
    id: String(opts?.scanId ?? unwrapped.id ?? `scan-${barcode || productName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
    analysisVersion: String(unwrapped.analysis_version ?? '2.1.0'),
    scanId: opts?.scanId ?? (unwrapped.scan_id ? String(unwrapped.scan_id) : undefined),
    savedRecordId: opts?.savedRecordId,
    barcode,
    name: productName,
    brand,
    imageUrl: opts?.imageUrl ?? (unwrapped.image_url ? String(unwrapped.image_url) : Array.isArray(unwrapped.evidence_images) && unwrapped.evidence_images[0] ? String(unwrapped.evidence_images[0]) : undefined),
    packageSize,
    servingSize,
    score,
    scoreUnavailableReason,
    healthScoreReason: String(unwrapped.health_score_reason ?? scoreUnavailableReason ?? unwrapped.description ?? ''),
    rawSafetyLevel,
    safetyStatus,
    safetyTitle,
    dietaryConflictStatus,
    confirmedConflicts,
    precautionaryWarnings,
    labelCompleteness:
      panelStatus === 'unreadable'
        ? 'unreadable'
        : panelStatus === 'missing'
        ? 'missing'
        : ingredients.length > 0 && normalizedNutri.valid_nutrient_count > 0
        ? 'complete'
        : 'partial',
    evidenceReliability:
      ingredients.length > 0 && panelStatus === 'extracted' ? 'label_extracted' : 'incomplete',
    ingredients,
    ingredientsRaw,
    additives,
    allergensDeclared: rawAllergenList,
    precautionaryAllergens: precautionaryWarnings,
    freeFromClaims: {
      certified: allergenSep.certifiedFreeFromClaims,
      unverified: allergenSep.unverifiedFreeFromClaims,
    },
    vegetarianStatus,
    religiousCompatibility,
    dietaryCompatibility: compatObj,
    nutritionBasis: normalizedNutri.basis,
    nutrition: {
      servingLabel: servingSize || 'Serving size unavailable',
      isLiquid: normalizedNutri.is_liquid,
      per100Unit: normalizedNutri.basis === 'per_100ml' ? '100ml' : normalizedNutri.basis === 'per_100g' ? '100g' : 'unavailable',
      perServing: normalizedNutri.per_serving,
      per100g: normalizedNutri.per_100g,
    },
    novaLevel,
    novaLabel: novaLevel ? `NOVA ${novaLevel}` : 'NOVA Unclassified',
    upfReason: unwrapped.upf_reason ? String(unwrapped.upf_reason) : null,
    glycemicEstimate,
    glycemicReason: unwrapped.glycemic_reason ? String(unwrapped.glycemic_reason) : null,
    chemicalSynergies: Array.isArray(unwrapped.chemical_synergies)
      ? unwrapped.chemical_synergies.map((s: unknown) => {
          const row = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return {
            title: String(row.title ?? row.combination ?? 'Ingredient Interaction'),
            detail: String(row.clinical_verdict ?? row.explanation ?? row.detail ?? ''),
          };
        })
      : [],
    greenwashingFlags: Array.isArray(unwrapped.greenwashing_flags)
      ? unwrapped.greenwashing_flags.map((g: unknown) => {
          const row = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>;
          return {
            claim: String(row.claim_detected ?? row.claim ?? 'Front-of-pack claim'),
            reality: String(row.reality_uncovered ?? row.reality ?? ''),
          };
        })
      : [],
    smartSwaps,
    recommendations: Array.isArray(unwrapped.recommendations) ? unwrapped.recommendations.map(String) : [],
    marketingClaims: frontClaims,
    dataSource: String(unwrapped.data_source ?? 'ScanSafe Authoritative API'),
    evidenceLimitations,
    evidenceTimestamp: String(unwrapped.analyzed_at ?? new Date().toISOString()),
    voiceBrief,
    isDemoFixture: Boolean(unwrapped.is_sample),
    rawAnalysis: unwrapped,
  };
}
