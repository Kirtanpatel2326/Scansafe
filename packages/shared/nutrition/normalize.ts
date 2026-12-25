export interface MeasurementQuantity {
  value: number | null;
  unit: string | null;
  dimension: 'mass' | 'volume' | 'count' | 'unknown';
  standardValue: number | null;
  standardUnit: 'g' | 'ml' | 'count' | null;
}

export interface NormalizedNutritionValues {
  calories: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  trans_fat_g: number | null;
  cholesterol_mg: number | null;
  sodium_mg: number | null;
  carbs_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  added_sugar_g: number | null;
  protein_g: number | null;
}

export interface NormalizedNutrientsResult {
  basis: 'per_100g' | 'per_100ml' | 'per_serving' | 'per_package' | 'unavailable';
  is_liquid: boolean;
  scale_factor: number | null;
  valid_nutrient_count: number;
  serving_size_label: string | null;
  serving_size_grams_or_ml: number | null;
  per_100g: NormalizedNutritionValues;
  per_serving: NormalizedNutritionValues;
}

export function cleanNumericValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  const str = String(val).trim();
  if (!str) return null;
  // Detect explicit trace / zero declarations only when clearly numeric or <0.1
  if (/^<\s*0\.[0-9]+/.test(str)) {
    const m = str.match(/0\.[0-9]+/);
    return m ? Number(m[0]) : null;
  }
  if (/^(?:n\/?a|na|unavailable|unknown|missing|none|-+|—)$/i.test(str)) {
    return null;
  }
  const cleaned = str.replace(/,/g, '');
  const match = cleaned.match(/(-?\d*\.?\d+)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function parseMeasurementQuantity(input?: string | null): MeasurementQuantity {
  const invalid: MeasurementQuantity = {
    value: null,
    unit: null,
    dimension: 'unknown',
    standardValue: null,
    standardUnit: null,
  };
  if (!input || typeof input !== 'string') return invalid;

  // Prefer explicit parenthetical gram/ml equivalence (e.g. "2 biscuits (25g)", "1 cup (240 ml)")
  const parenMatch = input.match(/\(([^)]*(?:kg|g|grams?|gm|mg|ml|milliliters?|millilitres?|l|liters?|litres?|fl\.?\s*oz\.?|oz\.?)[^)]*)\)/i);
  const target = (parenMatch ? parenMatch[1] : input).trim();

  // Reject clearly negative measurements
  if (/-\s*\d/.test(target)) return invalid;

  const numUnitMatch = target.match(/(?:^|\s)(\.\d+|\d+(?:\.\d+)?)\s*(fl\.?\s*oz\.?|kg|grams?|gm|g|mg|milliliters?|millilitres?|ml|liters?|litres?|l|oz\.?|servings?|pieces?|pcs?|tablets?|capsules?|bars?|biscuits?)(?=$|\s|[.,;/)])/i);
  if (!numUnitMatch) return invalid;

  const rawNum = numUnitMatch[1];
  const value = Number(rawNum);
  if (!Number.isFinite(value) || value <= 0) return invalid;

  const unitRaw = numUnitMatch[2].toLowerCase().replace(/\./g, '').replace(/\s+/g, '');

  if (unitRaw === 'g' || unitRaw === 'gm' || unitRaw === 'gram' || unitRaw === 'grams') {
    return { value, unit: 'g', dimension: 'mass', standardValue: value, standardUnit: 'g' };
  }
  if (unitRaw === 'kg') {
    return { value, unit: 'kg', dimension: 'mass', standardValue: value * 1000, standardUnit: 'g' };
  }
  if (unitRaw === 'mg') {
    return { value, unit: 'mg', dimension: 'mass', standardValue: value / 1000, standardUnit: 'g' };
  }
  if (unitRaw === 'oz') {
    return { value, unit: 'oz', dimension: 'mass', standardValue: Number((value * 28.349523125).toFixed(4)), standardUnit: 'g' };
  }
  if (unitRaw === 'ml' || unitRaw === 'milliliter' || unitRaw === 'milliliters' || unitRaw === 'millilitre' || unitRaw === 'millilitres') {
    return { value, unit: 'ml', dimension: 'volume', standardValue: value, standardUnit: 'ml' };
  }
  if (unitRaw === 'l' || unitRaw === 'liter' || unitRaw === 'liters' || unitRaw === 'litre' || unitRaw === 'litres') {
    return { value, unit: 'l', dimension: 'volume', standardValue: value * 1000, standardUnit: 'ml' };
  }
  if (unitRaw === 'floz') {
    return { value, unit: 'fl oz', dimension: 'volume', standardValue: Number((value * 29.5735295625).toFixed(4)), standardUnit: 'ml' };
  }

  return { value, unit: unitRaw, dimension: 'count', standardValue: value, standardUnit: 'count' };
}

function emptyValues(): NormalizedNutritionValues {
  return {
    calories: null,
    fat_g: null,
    saturated_fat_g: null,
    trans_fat_g: null,
    cholesterol_mg: null,
    sodium_mg: null,
    carbs_g: null,
    fiber_g: null,
    sugar_g: null,
    added_sugar_g: null,
    protein_g: null,
  };
}

function extractBucket(obj: Record<string, unknown> | null | undefined, flatObj?: Record<string, unknown> | null): NormalizedNutritionValues {
  const src = obj || {};
  const pick = (keys: string[]) => {
    for (const k of keys) {
      if (src[k] !== undefined && src[k] !== null) {
        const c = cleanNumericValue(src[k]);
        if (c !== null) return c;
      }
      if (flatObj && flatObj[k] !== undefined && flatObj[k] !== null) {
        const c = cleanNumericValue(flatObj[k]);
        if (c !== null) return c;
      }
    }
    return null;
  };
  return {
    calories: pick(['calories', 'energy_kcal', 'energy-kcal', 'energy-kcal_100g', 'kcal']),
    fat_g: pick(['fat_g', 'fat', 'total_fat', 'fat_100g']),
    saturated_fat_g: pick(['saturated_fat_g', 'saturated_fat', 'saturated-fat_100g']),
    trans_fat_g: pick(['trans_fat_g', 'trans_fat', 'trans-fat_100g']),
    cholesterol_mg: pick(['cholesterol_mg', 'cholesterol']),
    sodium_mg: pick(['sodium_mg', 'sodium', 'sodium_100g']),
    carbs_g: pick(['carbs_g', 'carbohydrates_g', 'carbs', 'carbohydrates', 'carbohydrates_100g']),
    fiber_g: pick(['fiber_g', 'fibre_g', 'fiber', 'fibre', 'fiber_100g']),
    sugar_g: pick(['sugar_g', 'sugars_g', 'sugar', 'sugars', 'sugars_100g']),
    added_sugar_g: pick(['added_sugar_g', 'added_sugars_g', 'added_sugar']),
    protein_g: pick(['protein_g', 'protein', 'proteins_100g']),
  };
}

function countPopulated(v: NormalizedNutritionValues): number {
  return Object.values(v).filter((x) => x !== null && Number.isFinite(x)).length;
}

function scaleBucket(v: NormalizedNutritionValues, factor: number): NormalizedNutritionValues {
  const scale = (x: number | null) => (x === null ? null : Number((x * factor).toFixed(2)));
  return {
    calories: scale(v.calories),
    fat_g: scale(v.fat_g),
    saturated_fat_g: scale(v.saturated_fat_g),
    trans_fat_g: scale(v.trans_fat_g),
    cholesterol_mg: scale(v.cholesterol_mg),
    sodium_mg: scale(v.sodium_mg),
    carbs_g: scale(v.carbs_g),
    fiber_g: scale(v.fiber_g),
    sugar_g: scale(v.sugar_g),
    added_sugar_g: scale(v.added_sugar_g),
    protein_g: scale(v.protein_g),
  };
}

export function normalizeCanonicalNutrition(nfRaw: Record<string, unknown> | null | undefined): NormalizedNutrientsResult {
  const nf = (nfRaw && typeof nfRaw === 'object' ? nfRaw : {}) as Record<string, unknown>;
  const servingLabel =
    (typeof nf.serving_size === 'string' && nf.serving_size) ||
    (typeof nf.serving_size_text === 'string' && nf.serving_size_text) ||
    null;

  const qty = parseMeasurementQuantity(servingLabel);
  const explicitGrams = cleanNumericValue(nf.serving_size_g);
  const explicitMl = cleanNumericValue(nf.serving_size_ml);

  const isLiquid =
    nf.basis === 'per_100ml' ||
    Boolean(nf.per_100ml && typeof nf.per_100ml === 'object' && Object.keys(nf.per_100ml as object).length > 0) ||
    qty.dimension === 'volume' ||
    (explicitMl !== null && explicitGrams === null);

  const servingStdVal =
    isLiquid
      ? explicitMl ?? (qty.dimension === 'volume' ? qty.standardValue : null)
      : explicitGrams ?? (qty.dimension === 'mass' ? qty.standardValue : null);

  const per100gRaw = nf.per_100g && typeof nf.per_100g === 'object' ? (nf.per_100g as Record<string, unknown>) : null;
  const per100mlRaw = nf.per_100ml && typeof nf.per_100ml === 'object' ? (nf.per_100ml as Record<string, unknown>) : null;
  const perServRaw = nf.per_serving && typeof nf.per_serving === 'object' ? (nf.per_serving as Record<string, unknown>) : null;

  const flat100Keys: Record<string, unknown> = {
    calories: nf.calories_100g,
    fat_g: nf.fat_100g,
    saturated_fat_g: nf.saturated_fat_100g,
    trans_fat_g: nf.trans_fat_100g,
    cholesterol_mg: nf.cholesterol_100g,
    sodium_mg: nf.sodium_100g,
    carbs_g: nf.carbs_100g,
    fiber_g: nf.fiber_100g,
    sugar_g: nf.sugar_100g,
    protein_g: nf.protein_100g,
  };

  let per100 = extractBucket(isLiquid ? per100mlRaw || per100gRaw : per100gRaw, flat100Keys);
  const perServingFromObj = extractBucket(
    perServRaw,
    nf.basis !== 'per_100g' && nf.basis !== 'per_100ml' ? nf : null
  );

  let basis: NormalizedNutrientsResult['basis'] = 'unavailable';
  let scaleFactor: number | null = null;
  let perServing = perServingFromObj;

  if (countPopulated(per100) > 0) {
    basis = isLiquid ? 'per_100ml' : 'per_100g';
    if (countPopulated(perServing) === 0 && servingStdVal && servingStdVal > 0) {
      perServing = scaleBucket(per100, servingStdVal / 100);
    }
  } else if (countPopulated(perServingFromObj) > 0) {
    if (servingStdVal && servingStdVal > 0) {
      scaleFactor = 100 / servingStdVal;
      per100 = scaleBucket(perServingFromObj, scaleFactor);
      basis = isLiquid ? 'per_100ml' : 'per_100g';
    } else if (nf.basis === 'per_package') {
      basis = 'per_package';
      per100 = emptyValues();
    } else {
      // Serving mass/volume is unknown — never copy per-serving values into per_100g
      basis = 'per_serving';
      per100 = emptyValues();
    }
  }

  const validCount = Math.max(countPopulated(per100), countPopulated(perServing));
  return {
    basis,
    is_liquid: isLiquid,
    scale_factor: scaleFactor,
    valid_nutrient_count: validCount,
    serving_size_label: servingLabel,
    serving_size_grams_or_ml: servingStdVal,
    per_100g: per100,
    per_serving: perServing,
  };
}
