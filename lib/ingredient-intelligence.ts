/**
 * ScanSafe 2.0 — Ingredient Intelligence & Product Reformulation Versioning
 * 1) Tap-any-ingredient educational lookup (origin, purpose, aliases, conflicts, uncertainty)
 * 2) Product reformulation change detector across versioned label records
 */

import type { FamilyMemberProfile } from './family-shield'

export interface IngredientIntelligenceDetail {
  ingredient: string
  whatItIs: string
  whyAdded: string
  alternativeNames: string[]
  possibleOrigin: string
  dietaryConflicts: string[]
  uncertaintyNote: string
}

const KNOWN_INGREDIENT_PROFILES: Array<{
  patterns: RegExp[]
  whatItIs: string
  whyAdded: string
  alternativeNames: string[]
  possibleOrigin: string
  conflicts: string[]
  uncertainty: string
}> = [
  {
    patterns: [/\bmaltodextrin\b/i],
    whatItIs: 'Rapidly digested polysaccharide carbohydrate manufactured via partial starch hydrolysis.',
    whyAdded: 'Thickener, bulking carrier, texture enhancer, and low-cost calorie filler that carries high glycemic load.',
    alternativeNames: ['Corn Maltodextrin', 'Modified Corn Starch', 'Tapioca Maltodextrin'],
    possibleOrigin: 'Plant starch (commonly corn, wheat, potato, or tapioca — exact botanical source is rarely stated unless certified).',
    conflicts: ['High Glycemic / Diabetic caution', 'Wheat origin possible if unlisted under allergen statement'],
    uncertainty: 'Source crop (corn vs wheat vs potato) cannot be determined from "maltodextrin" alone unless specified on the label.',
  },
  {
    patterns: [/\b(palm|palm olein|vegetable fat|palmolein)\b/i],
    whatItIs: 'Tropical vegetable oil rich in saturated palmitic fatty acids.',
    whyAdded: 'Provides crispiness, shelf stability, and creamy melt texture at lower cost than cocoa butter or dairy butter.',
    alternativeNames: ['Refined Palm Olein', 'Palmolein Oil', 'Edible Vegetable Oil (Palm)', 'RBD Palm Oil'],
    possibleOrigin: 'Plant-derived (Oil palm fruit); may undergo industrial refining.',
    conflicts: ['Heart-Conscious / Saturated Fat monitoring', 'Often used as cocoa butter / olive oil cost substitute'],
    uncertainty: 'When listed generically as "Vegetable Fat", exact saturation profile and blend percentage are not disclosed.',
  },
  {
    patterns: [/\b(lecithin|e322|soy lecithin)\b/i],
    whatItIs: 'Phospholipid emulsifier that allows fat and water to blend smoothly.',
    whyAdded: 'Prevents cocoa butter separation and improves dough uniformity.',
    alternativeNames: ['E322', 'Soya Lecithin', 'Sunflower Lecithin'],
    possibleOrigin: 'Soybean, sunflower seed, rapeseed, or occasionally egg yolk (E322 without source may be plant or egg).',
    conflicts: ['Soy Allergy (if Soy Lecithin)', 'Vegan / Egg check when unspecified E322'],
    uncertainty: 'If printed simply as "Emulsifier (E322)", botanical or egg source requires manufacturer confirmation.',
  },
  {
    patterns: [/\b(e471|mono.?and.?diglycerides|e472|e476)\b/i],
    whatItIs: 'Synthetic glycerol ester fatty acid emulsifiers.',
    whyAdded: 'Stabilizes crumb softness, viscosity, and emulsion texture in bakery & chocolate items.',
    alternativeNames: ['E471', 'E476 (PGPR)', 'Mono- & Diglycerides of Fatty Acids'],
    possibleOrigin: 'Could be derived from vegetable oils OR animal fats (porcine/bovine tallow) unless marked Vegan / Vegetarian / Halal.',
    conflicts: ['Halal (animal vs plant fat ambiguity)', 'Vegan / Vegetarian / Jain / Swaminarayan check'],
    uncertainty: 'Chemical E-codes E471/E472/E476 alone do not reveal whether fatty acids are plant- or animal-sourced.',
  },
  {
    patterns: [/\b(sugar|sucrose|invert sugar|liquid glucose|fructose|corn syrup|hfcs)\b/i],
    whatItIs: 'Refined free sugars and monosaccharide/disaccharide syrups.',
    whyAdded: 'Sweetness, browning, moisture retention, and preservative osmotic stability.',
    alternativeNames: ['Added Sugar', 'Sucrose', 'Liquid Glucose', 'Invert Sugar Syrup', 'High Fructose Corn Syrup'],
    possibleOrigin: 'Plant-derived (sugarcane, sugar beet, corn); occasional bone-char refining in certain jurisdictions.',
    conflicts: ['Diabetic / Low-Glycemic monitoring', 'PCOD / Metabolic tracking'],
    uncertainty: 'Ingredient lists rarely break down free added sugar vs naturally occurring milk/fruit sugar; check the Nutrition panel.',
  },
  {
    patterns: [/\b(milk|whey|casein|caseinate|milk solids|skimmed milk|butter|ghee|lactose)\b/i],
    whatItIs: 'Dairy protein, fat, or lactose fractions derived from bovine or buffalo milk.',
    whyAdded: 'Creamy texture, milk flavor, browning, and structural protein binding.',
    alternativeNames: ['Milk Solids', 'Whey Powder', 'Sodium Caseinate', 'Butterfat', 'Milk Fat'],
    possibleOrigin: 'Animal dairy secretion.',
    conflicts: ['Milk Protein Allergy', 'Lactose Intolerance', 'Vegan / Strict Dairy-Free'],
    uncertainty: 'Lactose-free dairy isolates may still retain milk proteins (casein/whey) hazardous for milk allergies.',
  },
  {
    patterns: [/\b(maida|refined wheat|wheat flour|wheat|gluten|semolina|suji)\b/i],
    whatItIs: 'Cereal grain flour or gluten protein complex from Triticum wheat species.',
    whyAdded: 'Structure, elasticity, and crispy expansion in baked or extruded snacks.',
    alternativeNames: ['Refined Wheat Flour (Maida)', 'Enriched Flour', 'Semolina', 'Durum', 'Vital Wheat Gluten'],
    possibleOrigin: 'Plant cereal grain (Wheat).',
    conflicts: ['Wheat Allergy', 'Gluten Sensitivity / Celiac Screen'],
    uncertainty: 'Does not automatically satisfy gluten-free even in trace carriers; always check Allergen "Contains: Wheat" box.',
  },
  {
    patterns: [/\b(e150d|caramel colou?r|e102|tartrazine|e110|e129|e120|carmine)\b/i],
    whatItIs: 'Industrial coloring pigment added purely for cosmetic appearance.',
    whyAdded: 'Maintains uniform bright or dark visual color across shelf life.',
    alternativeNames: ['Sulphite Ammonia Caramel (E150d)', 'Tartrazine (E102)', 'Sunset Yellow (E110)', 'Cochineal (E120)'],
    possibleOrigin: 'E150d & azo dyes are synthetic petrochemical pigments; E120 (Carmine) is insect-derived.',
    conflicts: ['Kids Clean Screen (Southampton dyes)', 'Halal / Vegetarian / Jain (if E120 Carmine)'],
    uncertainty: 'Exact pigment concentration per serving is proprietary and undisclosed on standard retail labels.',
  },
  {
    patterns: [/\b(e211|sodium benzoate|tbhq|e319|bha|bht|phosphoric acid|e338)\b/i],
    whatItIs: 'Synthetic preservative, antioxidant, or acidulant extending shelf longevity.',
    whyAdded: 'Prevents fat rancidity and microbial spoilage in stored products.',
    alternativeNames: ['Sodium Benzoate (E211)', 'TBHQ (E319)', 'Phosphoric Acid (E338)'],
    possibleOrigin: 'Synthetic chemical formulation.',
    conflicts: ['Kids Clean Screen', 'Additive-minimal / Whole-food preference', 'Benzene/Synergy check if combined with Vitamin C'],
    uncertainty: 'Permitted within regulatory limits, though cumulative intake across multiple daily snacks is unquantified.',
  },
]

export function explainIngredient(
  ingredientName: string,
  memberProfiles: FamilyMemberProfile[] = [],
  activeUserPrefs: string[] = []
): IngredientIntelligenceDetail {
  const clean = ingredientName.trim()
  const matched = KNOWN_INGREDIENT_PROFILES.find((entry) => entry.patterns.some((p) => p.test(clean)))

  const dynamicConflicts: string[] = matched ? [...matched.conflicts] : []
  const lower = clean.toLowerCase()

  for (const m of memberProfiles) {
    for (const avoided of [...m.allergies, ...m.customAvoid]) {
      if (avoided && lower.includes(avoided.toLowerCase())) {
        dynamicConflicts.push(`Conflicts with ${m.name}'s restriction (${avoided})`)
      }
    }
  }
  for (const pref of activeUserPrefs) {
    if (pref === 'vegan' && /\b(milk|whey|casein|egg|honey|gelatin|butter|ghee)\b/i.test(lower)) {
      dynamicConflicts.push('Conflicts with Vegan preference')
    }
  }

  if (matched) {
    return {
      ingredient: clean,
      whatItIs: matched.whatItIs,
      whyAdded: matched.whyAdded,
      alternativeNames: matched.alternativeNames,
      possibleOrigin: matched.possibleOrigin,
      dietaryConflicts: Array.from(new Set(dynamicConflicts)),
      uncertaintyNote: matched.uncertainty,
    }
  }

  return {
    ingredient: clean,
    whatItIs: `Packaged food ingredient declared on the label as "${clean}".`,
    whyAdded: 'Contributes flavor, nutritional composition, preservation, or texture as formulated by the manufacturer.',
    alternativeNames: [],
    possibleOrigin: 'Origin not independently specified beyond printed label wording.',
    dietaryConflicts: Array.from(new Set(dynamicConflicts)),
    uncertaintyNote:
      'Detailed botanical source, processing aids, and trace sub-ingredients are verified only if explicitly printed on the package.',
  }
}

export interface ReformulationDiff {
  changed: boolean
  summary: string
  addedIngredients: string[]
  removedIngredients: string[]
  addedAllergens: string[]
  nutritionChanges: Array<{ metric: string; previous: number | null; current: number | null }>
}

export function detectProductReformulation(
  previous: {
    ingredients: string[]
    allergens?: string[]
    nutrition?: { sugarPer100g?: number | null; sodiumPer100g?: number | null; proteinPer100g?: number | null; caloriesPer100g?: number | null }
  },
  current: {
    ingredients: string[]
    allergens?: string[]
    nutrition?: { sugarPer100g?: number | null; sodiumPer100g?: number | null; proteinPer100g?: number | null; caloriesPer100g?: number | null }
  }
): ReformulationDiff {
  const prevIngSet = new Set(previous.ingredients.map((s) => s.trim().toLowerCase()).filter(Boolean))
  const currIngSet = new Set(current.ingredients.map((s) => s.trim().toLowerCase()).filter(Boolean))

  const addedIngredients = current.ingredients.filter((s) => !prevIngSet.has(s.trim().toLowerCase()))
  const removedIngredients = previous.ingredients.filter((s) => !currIngSet.has(s.trim().toLowerCase()))

  const prevAllergens = new Set((previous.allergens || []).map((a) => a.trim().toLowerCase()))
  const addedAllergens = (current.allergens || []).filter((a) => !prevAllergens.has(a.trim().toLowerCase()))

  const nutritionChanges: ReformulationDiff['nutritionChanges'] = []
  const metrics: Array<['sugarPer100g' | 'sodiumPer100g' | 'proteinPer100g' | 'caloriesPer100g', string]> = [
    ['sugarPer100g', 'Sugar / 100g'],
    ['sodiumPer100g', 'Sodium / 100g'],
    ['proteinPer100g', 'Protein / 100g'],
    ['caloriesPer100g', 'Calories / 100g'],
  ]

  for (const [key, label] of metrics) {
    const pVal = previous.nutrition?.[key] ?? null
    const cVal = current.nutrition?.[key] ?? null
    if (pVal !== null && cVal !== null && Math.abs(pVal - cVal) > 0.5) {
      nutritionChanges.push({ metric: label, previous: pVal, current: cVal })
    }
  }

  const changed =
    addedIngredients.length > 0 ||
    removedIngredients.length > 0 ||
    addedAllergens.length > 0 ||
    nutritionChanges.length > 0

  const parts: string[] = []
  if (addedIngredients.length > 0) parts.push(`+${addedIngredients.length} ingredient(s) added`)
  if (removedIngredients.length > 0) parts.push(`-${removedIngredients.length} ingredient(s) removed`)
  if (addedAllergens.length > 0) parts.push(`NEW allergen(s): ${addedAllergens.join(', ')}`)
  if (nutritionChanges.length > 0) parts.push(`${nutritionChanges.length} nutrition shift(s)`)

  return {
    changed,
    summary: changed ? `Formulation shift detected: ${parts.join(' · ')}` : 'No changes detected vs previous version.',
    addedIngredients,
    removedIngredients,
    addedAllergens,
    nutritionChanges,
  }
}
