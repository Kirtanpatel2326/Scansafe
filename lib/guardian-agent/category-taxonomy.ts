/**
 * ScanSafe Guardian AI 2.3.6 — Structured Product Taxonomy & Semantic Category Relevance
 *
 * Replaces fragile substring matching with structured categories, parent categories,
 * subcategories, product formats, multilingual aliases, and explicit incompatible-category
 * rules across all supported food categories.
 *
 * Key invariants:
 * - Chocolate truffle (confectionery) != culinary truffle (fungus/deli/oil/cheese/pasta).
 * - Chocolate drink (beverage) != solid chocolate truffle (Tier 3 Adjacent, opt-in only).
 * - Plain nuts, protein bars, spreads, meat substitutes, and cosmetics are INCOMPATIBLE
 *   for chocolate confectionery searches.
 * - Insufficient metadata classifies as CATEGORY_UNVERIFIED (never blindly claims match).
 * - General architecture: works across chocolate, biscuits, cereals, beverages, snacks, etc.
 */

export type ProductCategoryId =
  | 'chocolate_truffle_confectionery'
  | 'chocolate_bar_solid'
  | 'chocolate_biscuit'
  | 'chocolate_spread'
  | 'chocolate_beverage'
  | 'chocolate_dessert'
  | 'protein_supplement'
  | 'culinary_truffle_savoury'
  | 'savoury_meat_substitute'
  | 'plain_nuts'
  | 'cereal_oats'
  | 'dairy_milk'
  | 'plant_milk'
  | 'savoury_snack'
  | 'non_food_cosmetic'
  | 'unknown'

export type RelevanceTier =
  | 'TIER_1_DIRECT'
  | 'TIER_2_RELATED'
  | 'TIER_3_ADJACENT'
  | 'INCOMPATIBLE'
  | 'CATEGORY_UNVERIFIED'

export interface ProductTaxonomyInput {
  name?: string
  brand?: string
  ingredients?: string
  categoriesDeclared?: string[]
  quantityText?: string
}

export interface ProductTaxonomyClassification {
  categoryId: ProductCategoryId
  parentCategory: string
  subcategory: string
  productFormat: string
  consumptionType: string
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNVERIFIED'
  evidenceBasis: string[]
}

export interface CategoryRelevanceResult {
  originalTaxonomy: ProductTaxonomyClassification
  candidateTaxonomy: ProductTaxonomyClassification
  tier: RelevanceTier
  relevanceScore: number
  allowed: boolean
  explanation: string
}

const COSMETIC_RE = /\b(deodorant|shampoo|conditioner|body\s+lotion|face\s+cream|soap|shower\s+gel|perfume|toothpaste|lip\s+balm|cosmetic|skincare|serum|sunscreen|cleanser)\b/i
const CULINARY_TRUFFLE_RE = /\b(deli\s+slice|deli\s+slices|plant[- ]based\s+slice|vegan\s+slice|truffle\s+slice|truffle\s+oil|olive\s+oil|truffle\s+cheese|truffle\s+pasta|truffle\s+butter|truffle\s+salt|truffle\s+sauce|truffle\s+mayo|truffle\s+risotto|truffle\s+chips|truffle\s+crisps|black\s+truffle\s+fungus|white\s+truffle\s+oil|summer\s+truffle|tuber\s+melanosporum|mushroom|mushrooms|fungi|champignon|tartufo|truffe\s+noire|trüffelöl|salami|mortadella|ham|bacon|sausage|charcuterie|meat\s+substitute|cold\s+cut|cheese\s+slice|pâté|pate)\b|كمأة|فطر/i
const SAVOURY_DELI_TAG_RE = /\b(meat\s+substitutes|plant\s+based\s+meat|deli\s+meat|cold\s+cuts|sausages|charcuterie|cheeses|oils|olive\s+oils|pasta|sauces|condiments|mushrooms|fungi|seasonings|salts|savoury)\b/i
const PROTEIN_SUPP_RE = /\b(protein\s+bar|protein\s+bars|protein\s+powder|whey\s+protein|mass\s+gainer|supplement|meal\s+replacement|creatine|bcaa|electrolyte|energy\s+gel|sports\s+nutrition|barre\s+protéinée|barres\s+protéinées|eiweißriegel)\b/i
const BEVERAGE_RE = /\b(oat\s+drink|oat\s+milk|chocolate\s+drink|chocolate\s+milk|hot\s+chocolate\s+drink|milkshake|smoothie|beverage|boisson|lait\s+au\s+chocolat|cocoa\s+drink|almond\s+drink|soy\s+drink|rice\s+drink|juice|soda|tea|coffee|drink\s+pack|ready[- ]to[- ]drink|rtd|kombucha|water|infused\s+water)\b|مشروب|حليب\s+بالشوكولاتة|شراب/i
const SPREAD_RE = /\b(spread|spreads|nutella|hazelnut\s+spread|chocolate\s+spread|pâte\s+à\s+tartiner|pate\s+a\s+tartiner|crema\s+de\s+cacao|crema\s+spalmabile|peanut\s+butter|almond\s+butter|aufstrich|schokoaufstrich)\b|قابلة\s+للفرد|كريمة\s+شوكولاتة/i
const DESSERT_RE = /\b(pudding|mousse|crème\s+dessert|creme\s+dessert|ice\s+cream|gelato|sorbet|yogurt|yoghurt|cake|brownie|muffin|donut|doughnut|crêpe|crepe|waffle|pastry|tart|pie|cheesecake|dessert|tiramisu|cupcake)\b|بودينغ|موس|آيس\s+كريم|كيك/i
const BISCUIT_RE = /\b(biscuit|biscuits|cookie|cookies|wafer|wafers|cracker|crackers|digestive|shortbread|sab[lĺ]é|sable|galette|keks|kekse|galleta|galletas|biscotti|fourr[ée]s\s+chocolat|go[uû]ter|avoine\s+chocolat)\b|بسكويت|كوكيز|ويفر/i
const CHOC_TRUFFLE_RE = /\b(chocolate\s+truffles?|truffles?\s+chocolate|lindor|pralines?|filled\s+chocolates?|bonbons?\s+de\s+chocolat|truffes?\s+(?:au\s+)?chocolat|truffes?\s+fantaisie|truffels|trufas?\s+de\s+chocolate|schokoladentrüffel|tartufi\s+di\s+cioccolato|truffle\s+balls?|chocolate\s+balls?)\b|ترافل\s+الشوكولاتة|برالين/i
const CHOC_BAR_RE = /\b(chocolate|chocolat|schokolade|cioccolato|cacao|cocoa|čokoláda|шоколад|dark\s+chocolate|milk\s+chocolate|bitter\s+chocolate|baking\s+chocolate|chocolate\s+bar|tablette|edelbitter|coverture|couverture|70%|74%|75%|78%|80%|85%|90%|95%|99%|100%\s+cocoa)\b|شوكولاتة|كاكاو/i
const PLAIN_NUTS_RE = /^(?:whole\s+|raw\s+|natural\s+|roasted\s+|unsalted\s+|salted\s+)?(?:almonds?|cashews?|hazelnuts?|walnuts?|pistachios?|pecans?|peanuts?|mixed\s+nuts?)(?:\s+(?:natural|raw|roasted|salted|unsalted))?$/i
const CEREAL_RE = /\b(oats|rolled\s+oats|oatmeal|porridge|granola|muesli|cereal|corn\s*flakes|flocons\s+d'avoine|haferflocken)\b|شوفان|حبوب\s+الإفطار/i
const SAVOURY_SNACK_RE = /\b(chips|crisps|popcorn|pretzel|nachos|tortilla\s+chips|rice\s+cakes|namkeen|bhujia|mixture|sev|savory|savoury)\b|شيبس|مقرمشات/i
const LIQUID_QTY_RE = /^\s*(?:\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(ml|l|ltr|litre|liter|cl|fl\s*oz|مل|لتر)\s*$/i

export function classifyProductTaxonomy(input: ProductTaxonomyInput): ProductTaxonomyClassification {
  const name = (input.name || '').trim()
  const cats = (input.categoriesDeclared || []).join(' ').toLowerCase()
  const ingredients = (input.ingredients || '').toLowerCase()
  const qty = (input.quantityText || '').trim()
  const titleAndCats = `${name} ${cats}`.toLowerCase()
  const basis: string[] = []

  if (!name && !cats && !ingredients) {
    return {
      categoryId: 'unknown',
      parentCategory: 'unknown',
      subcategory: 'unknown',
      productFormat: 'unknown',
      consumptionType: 'unknown',
      confidence: 'UNVERIFIED',
      evidenceBasis: ['No name, category metadata, or ingredients available.'],
    }
  }

  // 1. Non-food cosmetics (hard reject for food queries)
  if (COSMETIC_RE.test(titleAndCats)) {
    basis.push('Matched non-food/cosmetic terminology')
    return {
      categoryId: 'non_food_cosmetic',
      parentCategory: 'non_food',
      subcategory: 'cosmetic_personal_care',
      productFormat: 'non_food',
      consumptionType: 'non_edible',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 2. Savoury meat substitute / deli slice (including culinary truffle deli slice!)
  if (
    SAVOURY_DELI_TAG_RE.test(cats) ||
    (CULINARY_TRUFFLE_RE.test(titleAndCats) && !/\b(cocoa|cacao|chocolate|chocolat|schokolade|cioccolato|lindor|praline)\b/i.test(name)) ||
    /\b(deli\s+slice|plant[- ]based\s+slice|vegan\s+slice|meat\s+substitute|cold\s+cut|salami|mortadella|ham|bacon|sausage)\b/i.test(name)
  ) {
    // Wait: double check "truffle" inside "dark chocolate truffle" isn't caught by mushroom tag
    const explicitlyChocolate = /\b(chocolate|chocolat|schokolade|cioccolato|čokoláda|lindor)\b/i.test(name) && !/\b(deli|slice|salami|ham|cheese|pasta|oil|sauce|risotto|chips|crisps|salt|butter|mushroom|meat|plant[- ]based\s+slice)\b/i.test(name)
    if (!explicitlyChocolate) {
      const isMeatSub = /\b(slice|salami|ham|bacon|sausage|meat\s+substitute|cold\s+cut|mortadella|deli|plant[- ]based\s+meat)\b/i.test(titleAndCats)
      basis.push(isMeatSub ? 'Matched savoury deli/meat-substitute metadata' : 'Matched culinary truffle/savoury food metadata (not confectionery)')
      return {
        categoryId: isMeatSub ? 'savoury_meat_substitute' : 'culinary_truffle_savoury',
        parentCategory: 'savoury_food',
        subcategory: isMeatSub ? 'deli_slice_meat_substitute' : 'culinary_truffle_fungus_or_flavouring',
        productFormat: 'savoury_solid_or_condiment',
        consumptionType: 'meal_or_condiment',
        confidence: 'HIGH',
        evidenceBasis: basis,
      }
    }
  }

  // 3. Protein bars & supplements (explicitly distinct from chocolate confectionery!)
  if (PROTEIN_SUPP_RE.test(titleAndCats)) {
    basis.push('Matched protein bar / sports supplement category')
    return {
      categoryId: 'protein_supplement',
      parentCategory: 'supplement',
      subcategory: 'protein_bar_or_powder',
      productFormat: 'supplement',
      consumptionType: 'sports_nutrition',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 4. Plain nuts (e.g., "Almonds natural")
  if (PLAIN_NUTS_RE.test(name) || (/\bnuts?\b/i.test(cats) && !/\b(chocolate|chocolat|spread|biscuit|cookie|bar)\b/i.test(name))) {
    basis.push('Matched plain whole nuts/seeds category')
    return {
      categoryId: 'plain_nuts',
      parentCategory: 'nuts_seeds',
      subcategory: 'whole_nuts',
      productFormat: 'whole_nuts',
      consumptionType: 'snack',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 5. Beverages (chocolate oat drinks, plant milks, dairy milk, etc.)
  const isLiquidQty = Boolean(qty && LIQUID_QTY_RE.test(qty))
  if (BEVERAGE_RE.test(titleAndCats) || (isLiquidQty && /\b(milk|drink|oat|cocoa|chocolate|soy|almond)\b/i.test(titleAndCats))) {
    const isChocDrink = /\b(chocolate|chocolat|cocoa|cacao|شوكولاتة|كاكاو)\b/i.test(titleAndCats)
    const isPlantMilk = /\b(oat|almond|soy|soya|rice|coconut|plant)\b/i.test(titleAndCats)
    basis.push(isChocDrink ? 'Matched chocolate/cocoa beverage metadata' : isPlantMilk ? 'Matched plant-based beverage metadata' : 'Matched dairy/beverage metadata')
    if (isLiquidQty) basis.push(`Liquid package volume (${qty})`)
    return {
      categoryId: isChocDrink ? 'chocolate_beverage' : isPlantMilk ? 'plant_milk' : 'dairy_milk',
      parentCategory: 'beverage',
      subcategory: isChocDrink ? 'chocolate_drink' : isPlantMilk ? 'plant_milk' : 'milk_drink',
      productFormat: 'liquid_drink',
      consumptionType: 'beverage',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 6. Spreads (e.g., Nutella Plant-Based, chocolate hazelnut spread)
  if (SPREAD_RE.test(titleAndCats)) {
    basis.push('Matched spread / hazelnut-cocoa paste category')
    return {
      categoryId: 'chocolate_spread',
      parentCategory: 'spread',
      subcategory: 'chocolate_or_nut_spread',
      productFormat: 'spread',
      consumptionType: 'topping_spread',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 7. Desserts (pudding, mousse, crêpes, ice cream, cake)
  if (DESSERT_RE.test(titleAndCats) && !/\b(truffles?|lindor|pralines?)\b/i.test(name)) {
    basis.push('Matched dessert / pastry / pudding category')
    return {
      categoryId: 'chocolate_dessert',
      parentCategory: 'dessert',
      subcategory: 'dessert_pastry_or_pudding',
      productFormat: 'dessert',
      consumptionType: 'dessert',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 8. Biscuits / cookies / wafers
  if (BISCUIT_RE.test(titleAndCats) && !/\b(chocolate\s+truffles?|lindor|pralines?)\b/i.test(name)) {
    basis.push('Matched biscuit / cookie / wafer category')
    return {
      categoryId: 'chocolate_biscuit',
      parentCategory: 'baked_snack',
      subcategory: 'biscuit_or_cookie',
      productFormat: 'baked_biscuit',
      consumptionType: 'baked_snack',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 9. Breakfast cereal / rolled oats
  if (CEREAL_RE.test(titleAndCats) && !/\b(chocolate\s+truffle|chocolate\s+bar|dark\s+chocolate|biscuit|cookie|drink)\b/i.test(name)) {
    basis.push('Matched breakfast cereal / oats category')
    return {
      categoryId: 'cereal_oats',
      parentCategory: 'breakfast',
      subcategory: 'cereal_or_oats',
      productFormat: 'dry_grain_cereal',
      consumptionType: 'breakfast',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 10. Savoury snacks
  if (SAVOURY_SNACK_RE.test(titleAndCats)) {
    basis.push('Matched savoury snack category')
    return {
      categoryId: 'savoury_snack',
      parentCategory: 'savoury_snack',
      subcategory: 'crisps_or_popcorn',
      productFormat: 'dry_snack',
      consumptionType: 'snack',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 11. Chocolate truffles / pralines / filled chocolate confectionery (Tier 1 for truffle searches!)
  if (
    CHOC_TRUFFLE_RE.test(titleAndCats) ||
    (/\b(truffles?|truffes?|truffels|trufas?)\b/i.test(name) && /\b(cocoa|cacao|sugar|chocolate|chocolat|cocoa butter)\b/i.test(ingredients))
  ) {
    basis.push('Matched chocolate truffle / praline / filled chocolate confectionery')
    if (/\b(cocoa|cacao)\b/i.test(ingredients)) basis.push('Confirmed cocoa/chocolate ingredient evidence')
    return {
      categoryId: 'chocolate_truffle_confectionery',
      parentCategory: 'confectionery',
      subcategory: 'chocolate_truffles_and_pralines',
      productFormat: 'solid_filled_chocolate',
      consumptionType: 'confectionery',
      confidence: 'HIGH',
      evidenceBasis: basis,
    }
  }

  // 12. Solid chocolate bars / dark chocolate / cocoa bars (Tier 2 for truffle searches!)
  if (
    CHOC_BAR_RE.test(titleAndCats) ||
    (/\b(cocoa mass|cocoa butter|pâte de cacao|kakaomasse)\b/i.test(ingredients) && !/\b(flour|wheat|oats|milk drink)\b/i.test(ingredients))
  ) {
    basis.push('Matched solid chocolate / dark chocolate confectionery')
    return {
      categoryId: 'chocolate_bar_solid',
      parentCategory: 'confectionery',
      subcategory: 'solid_chocolate_bar',
      productFormat: 'solid_chocolate_bar',
      consumptionType: 'confectionery',
      confidence: cats.includes('chocolate') || cats.includes('chocolates') || CHOC_BAR_RE.test(name) ? 'HIGH' : 'MEDIUM',
      evidenceBasis: basis,
    }
  }

  // Ambiguous single word "truffle" without confectionery or savoury evidence -> UNVERIFIED!
  return {
    categoryId: 'unknown',
    parentCategory: 'unknown',
    subcategory: 'unknown',
    productFormat: 'unknown',
    consumptionType: 'unknown',
    confidence: 'UNVERIFIED',
    evidenceBasis: ['Insufficient category metadata, title specificity, or ingredient evidence to classify safely.'],
  }
}

export function evaluateCategoryRelevance(
  original: ProductTaxonomyInput,
  candidate: ProductTaxonomyInput,
  allowAdjacentFormats: boolean = false
): CategoryRelevanceResult {
  const oTax = classifyProductTaxonomy(original)
  const cTax = classifyProductTaxonomy(candidate)

  // Always reject non-food cosmetics
  if (cTax.categoryId === 'non_food_cosmetic') {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'INCOMPATIBLE',
      relevanceScore: 0,
      allowed: false,
      explanation: 'Incompatible non-food/cosmetic product rejected.',
    }
  }

  // Insufficient evidence on either side -> CATEGORY_UNVERIFIED (fail closed!)
  if (cTax.categoryId === 'unknown') {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'CATEGORY_UNVERIFIED',
      relevanceScore: 0.2,
      allowed: false,
      explanation: 'CATEGORY_UNVERIFIED: Insufficient category metadata or ingredient evidence to verify format match.',
    }
  }

  if (oTax.categoryId === 'unknown') {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'CATEGORY_UNVERIFIED',
      relevanceScore: 0.35,
      allowed: false,
      explanation: `Candidate classified as ${cTax.subcategory.replace(/_/g, ' ')}, but original product category is unverified.`,
    }
  }

  // Exact same category -> Tier 1 Direct!
  if (oTax.categoryId === cTax.categoryId) {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'TIER_1_DIRECT',
      relevanceScore: 1.0,
      allowed: true,
      explanation: `Direct category match (${cTax.subcategory.replace(/_/g, ' ')}).`,
    }
  }

  // Chocolate confectionery family (truffles <-> solid chocolate bars)
  const isOrigChocConf = oTax.categoryId === 'chocolate_truffle_confectionery' || oTax.categoryId === 'chocolate_bar_solid'
  if (isOrigChocConf) {
    if (cTax.categoryId === 'chocolate_truffle_confectionery' || cTax.categoryId === 'chocolate_bar_solid') {
      return {
        originalTaxonomy: oTax,
        candidateTaxonomy: cTax,
        tier: 'TIER_2_RELATED',
        relevanceScore: 0.82,
        allowed: true,
        explanation: `Related confectionery format (${cTax.subcategory.replace(/_/g, ' ')}) comparable to ${oTax.subcategory.replace(/_/g, ' ')}.`,
      }
    }
    if (
      cTax.categoryId === 'chocolate_biscuit' ||
      cTax.categoryId === 'chocolate_dessert' ||
      cTax.categoryId === 'chocolate_beverage'
    ) {
      return {
        originalTaxonomy: oTax,
        candidateTaxonomy: cTax,
        tier: 'TIER_3_ADJACENT',
        relevanceScore: 0.45,
        allowed: allowAdjacentFormats,
        explanation: `Adjacent format (${cTax.subcategory.replace(/_/g, ' ')}) — different consumption format from ${oTax.subcategory.replace(/_/g, ' ')}.${
          allowAdjacentFormats ? '' : ' Shown separately only when broader product formats are enabled.'
        }`,
      }
    }
    // Explicitly reject culinary truffles, deli slices, protein supplements, spreads, plain nuts, cereals, savoury snacks
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'INCOMPATIBLE',
      relevanceScore: 0.05,
      allowed: false,
      explanation: `Incompatible category: ${cTax.subcategory.replace(/_/g, ' ')} is not a ${oTax.subcategory.replace(/_/g, ' ')} alternative.`,
    }
  }

  // Chocolate biscuit family
  if (oTax.categoryId === 'chocolate_biscuit') {
    if (cTax.categoryId === 'chocolate_bar_solid' || cTax.categoryId === 'chocolate_dessert' || cTax.categoryId === 'chocolate_truffle_confectionery') {
      return {
        originalTaxonomy: oTax,
        candidateTaxonomy: cTax,
        tier: 'TIER_3_ADJACENT',
        relevanceScore: 0.48,
        allowed: allowAdjacentFormats,
        explanation: `Adjacent sweet format (${cTax.subcategory.replace(/_/g, ' ')}) compared to baked biscuits.`,
      }
    }
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'INCOMPATIBLE',
      relevanceScore: 0.05,
      allowed: false,
      explanation: `Incompatible category: ${cTax.subcategory.replace(/_/g, ' ')} is not a biscuit/cookie alternative.`,
    }
  }

  // Beverage family (dairy_milk <-> plant_milk <-> chocolate_beverage)
  if (oTax.parentCategory === 'beverage' && cTax.parentCategory === 'beverage') {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'TIER_2_RELATED',
      relevanceScore: 0.78,
      allowed: true,
      explanation: `Related beverage alternative (${cTax.subcategory.replace(/_/g, ' ')}).`,
    }
  }

  // Same parent category fallback -> Tier 2 Related
  if (oTax.parentCategory === cTax.parentCategory) {
    return {
      originalTaxonomy: oTax,
      candidateTaxonomy: cTax,
      tier: 'TIER_2_RELATED',
      relevanceScore: 0.7,
      allowed: true,
      explanation: `Same parent category (${cTax.parentCategory}).`,
    }
  }

  return {
    originalTaxonomy: oTax,
    candidateTaxonomy: cTax,
    tier: 'INCOMPATIBLE',
    relevanceScore: 0.1,
    allowed: false,
    explanation: `Incompatible category: ${cTax.subcategory.replace(/_/g, ' ')} does not match ${oTax.subcategory.replace(/_/g, ' ')}.`,
  }
}
