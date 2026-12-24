import {
  Constraint,
  Currency,
  BudgetStatus,
  ProductEvidence,
  EvaluatedProduct,
  AllergenStatus,
  GoalRelevanceStatus
} from './types'

const SUPPORTED_CURRENCIES = new Set<string>(['INR', 'AED', 'USD', 'GBP'])

export function toMinorCurrencyUnits(amount: number): number {
  return Math.round(amount * 100)
}

export const AMBIGUOUS_DISCLOSURE_PATTERNS: Array<{
  pattern: RegExp
  label: string
  affects: Constraint[]
  reason: string
}> = [
  {
    pattern: /\bspices?\s*(?:and|&)\s*condiments?\b/i,
    label: 'Spices & Condiments',
    affects: ['swaminarayan', 'jain', 'mustard', 'celery'],
    reason: 'Undisclosed spice blends can contain onion, garlic, or hing powder without separate listing.'
  },
  {
    pattern: /\bnatural\s+flavou?r(?:s|ing)?\b|\bnature[- ]identical\s+flavou?r(?:s|ing)?\b/i,
    label: 'Natural / Nature-Identical Flavours',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Flavour carriers or extracts may contain ethanol, dairy, allium, or animal-derived notes.'
  },
  {
    pattern: /\b(?:ins|e)\s*-?\s*(?:631|627|635)\b|disodium\s+(?:inosinate|guanylate|5'-?ribonucleotides)/i,
    label: 'Flavour Enhancer (INS/E 631, 627, 635)',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Origin (plant, yeast/microbial, or fish/meat) is unspecified on the label.'
  },
  {
    pattern: /\b(?:ins|e)\s*-?\s*471\b|mono[- ]?and\s+diglycerides/i,
    label: 'Emulsifier INS/E 471',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Mono- and diglycerides may be plant-based or animal-fat derived unless certified.'
  },
  {
    pattern: /(?<!\b(?:soy|soya|soybean|sunflower|rapeseed|canola|egg|tournesol|soja)\s)\blecithin\b|\be\s*-?\s*322\b(?!\s*\(?\s*(?:sunflower|tournesol))/i,
    label: 'Unspecified Lecithin / E322',
    affects: ['soy'],
    reason: 'Source of lecithin/E322 is not declared (may be soy, sunflower, or rapeseed). Verify physical packaging.'
  }
]

export const COMPREHENSIVE_ALLERGEN_ALIASES: Record<Constraint, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'arachis', 'monkey nut', 'goober', 'arachide', 'arachides', 'فول سوداني', 'الفول السوداني'],
  tree_nut: [
    'tree nut', 'tree nuts', 'tree-nut', 'tree-nuts', 'nuts', 'nut',
    'almond', 'almonds', 'cashew', 'cashews', 'walnut', 'walnuts',
    'hazelnut', 'hazelnuts', 'pistachio', 'pistachios', 'pecan', 'pecans',
    'macadamia', 'macadamias', 'brazil nut', 'brazil nuts', 'pine nut', 'pine nuts',
    'chestnut', 'chestnuts', 'praline', 'marzipan',
    'fruits à coque', 'noisette', 'noisettes', 'amande', 'amandes',
    'mandel', 'mandeln', 'haselnuss', 'haselnüsse', 'haselnusse', 'walnuss', 'walnüsse', 'pistazie', 'schalenfrüchte',
    'almendra', 'almendras', 'avellana', 'avellanas', 'frutos de cáscara',
    'مكسرات', 'لوز', 'كاجو', 'جوز', 'بندق', 'فستق'
  ],
  milk: [
    'milk', 'milkfat', 'milk fat', 'casein', 'caseinate', 'whey', 'butter', 'butterfat', 'ghee', 'paneer',
    'cheese', 'yogurt', 'curd', 'cream', 'lactose', 'lactalbumin', 'skim milk', 'skimmed milk',
    'whole milk', 'whole milk powder', 'buttermilk', 'milk solids', 'milk powder', 'dairy',
    'lait', 'beurre', 'lactosérum', 'crème',
    'milch', 'vollmilch', 'vollmilchpulver', 'magermilch', 'milchpulver', 'molkenpulver', 'sahne', 'butterreinfett',
    'leche', 'mantequilla', 'suero de leche',
    'حليب', 'لبن', 'زبدة', 'لاكتوز', 'جبن', 'كريمة', 'مصل اللبن'
  ],
  egg: ['egg', 'eggs', 'albumin', 'albumen', 'ovalbumin', 'mayonnaise', 'meringue', 'lysozyme', 'egg white', 'egg yolk', 'oeuf', 'oeufs', 'œuf', 'œufs', 'ei', 'eier', 'huevo', 'بيض', 'البيض', 'زلال البيض', 'صفار البيض', 'بياض البيض'],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'soy protein', 'soy flour', 'tofu', 'tempeh', 'edamame', 'soy lecithin', 'soya lecithin', 'soyalecithin', 'sojalecithin', 'sojalecithine', 'sojamehl', 'sojaeiweiß', 'textured vegetable protein', 'tvp', 'soja', 'lécithine de soja', 'lecitina de soja', 'صويا', 'فول الصويا', 'ليسيثين الصويا'],
  wheat: ['wheat', 'maida', 'semolina', 'durum', 'atta', 'spelt', 'farina', 'couscous', 'bulgur', 'graham', 'emmer', 'einkorn', 'blé', 'قمح', 'القمح', 'سميد'],
  gluten: ['gluten', 'wheat', 'barley', 'rye', 'malt', 'triticale', 'spelt', 'brewer\'s yeast', 'blé', 'orge', 'seigle', 'جلوتين', 'غلوتين', 'قمح', 'شعير'],
  sesame: ['sesame', 'sesames', 'sesame seed', 'sesame seeds', 'tahini', 'til seeds', 'gingelly', 'sesamum', 'sésame', 'سمسم', 'طحينة'],
  crustacean: ['crustacean', 'crustaceans', 'shellfish', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish', 'krill'],
  fish: ['fish', 'fishes', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'tilapia', 'halibut', 'trout', 'surimi'],
  mustard: ['mustard', 'mustard seed', 'mustard powder', 'mustard oil', 'dijon'],
  celery: ['celery', 'celeriac', 'celery seed', 'celery salt'],
  lupin: ['lupin', 'lupine', 'lupin flour', 'lupin bean'],
  mollusc: ['mollusc', 'molluscs', 'mollusk', 'mollusks', 'clam', 'mussel', 'oyster', 'squid', 'octopus', 'scallop', 'snail', 'calamari'],
  sulphite: [
    'sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulfur dioxide', 'sulphur dioxide',
    'sodium bisulphite', 'sodium bisulfite', 'potassium metabisulphite', 'potassium metabisulfite',
    'sodium metabisulphite', 'sodium metabisulfite',
    'e220', 'e221', 'e222', 'e223', 'e224', 'e225', 'e226', 'e227', 'e228'
  ],
  jain: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'potato', 'potatoes', 'potato starch', 'potato flour', 'potato solids', 'potato flakes', 'dehydrated potato',
    'carrot', 'carrots', 'radish', 'mooli', 'ginger', 'ginger powder', 'ginger extract',
    'beetroot', 'beet', 'turnip', 'sweet potato', 'tapioca', 'cassava', 'yam', 'yams', 'arrowroot', 'colocasia', 'taro', 'arbi', 'lotus stem',
    'honey', 'mushroom', 'mushrooms', 'yeast', 'yeast extract', 'vinegar', 'figs'
  ],
  swaminarayan: [
    'meat', 'meats', 'beef', 'chicken', 'pork', 'lamb', 'mutton', 'fish', 'prawn', 'prawns', 'shrimp', 'crab', 'seafood',
    'gelatin', 'lard', 'tallow', 'suet', 'carmine', 'cochineal', 'e120', 'e631', 'e627', 'e904', 'shellac', 'animal rennet', 'isinglass',
    'egg', 'eggs', 'egg white', 'egg yolk', 'albumin', 'albumen', 'lysozyme',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'rum', 'beer', 'whisky', 'brandy',
    'onion', 'onion powder', 'dehydrated onion', 'onion flakes', 'onion extract', 'fried onion',
    'garlic', 'garlic powder', 'dehydrated garlic', 'garlic flakes', 'garlic extract', 'minced garlic',
    'shallot', 'shallots', 'leek', 'leeks', 'chive', 'chives', 'scallion', 'scallions', 'spring onion', 'green onion', 'allium',
    'hing', 'asafoetida', 'asafetida', 'masoor', 'red lentil'
  ],
  halal: [
    'pork', 'bacon', 'ham', 'lard', 'porcine', 'swine', 'boar',
    'gelatin', 'gelatine', 'pork gelatin', 'animal shortening', 'tallow', 'suet',
    'alcohol', 'ethanol', 'ethyl alcohol', 'wine', 'beer', 'rum', 'whisky', 'whiskey',
    'brandy', 'vodka', 'gin', 'tequila', 'champagne', 'mirin', 'sake', 'cooking wine',
    'carmine', 'cochineal', 'e120', 'e441', 'e542', 'e904', 'shellac', 'e920', 'l-cysteine',
    'animal rennet', 'pepsin', 'isinglass', 'blood plasma'
  ]
}

function termIn(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Unicode-aware boundary so Arabic/French tokens match reliably (JS \b fails on non-ASCII)
  if (/[^\x00-\x7F]/.test(word)) {
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'iu').test(text)
  }
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text)
}

function matchesActiveIngredient(text: string, term: string): boolean {
  if (!termIn(text, term)) return false
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = /[^\x00-\x7F]/.test(term)
    ? new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'igu')
    : new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'ig')
  for (const match of text.matchAll(re)) {
    const preceding = text.slice(Math.max(0, (match.index ?? 0) - 35), match.index).toLowerCase()
    // Non-dairy plant/nut/fruit butters (e.g., cocoa butter, shea butter, peanut butter) are not milk butter
    if (
      term.toLowerCase() === 'butter' &&
      /(?:cocoa|cacao|shea|peanut|almond|cashew|hazelnut|walnut|pecan|pistachio|sunflower|sesame|pumpkin|soy|soya|coconut|apple|mango|kokum|illipe|sal|nut|seed|body)\s*$/i.test(preceding)
    ) {
      continue
    }
    // Avoid false-positiving "coconut" or "nutmeg" when matching generic tag "nut" / "nuts"
    if (
      (term.toLowerCase() === 'nut' || term.toLowerCase() === 'nuts') &&
      /(?:coco|shea|cola|kola|butter|chest|pea|wal|hazel|brazil|pine|macadamia|ground|monkey|betel|tiger|water|donut|dough)\s*$/i.test(preceding)
    ) {
      continue
    }
    // Check if directly preceded by English, French, or Arabic negative assertion (including "without soy lecithin")
    const isNegated = /(?:free from|no added|no|without|does not contain|contains no|0%|zero|sans|بدون|خال[ٍي]?\s+من)\s*$/.test(preceding)
    // Check if hyphenated -free / -less suffix (e.g. egg-free, eggless)
    const afterText = text.slice(match.index ?? 0, (match.index ?? 0) + match[0].length + 12)
    const isFreeSuffix = /[- ]?free\b|less\b/i.test(afterText)
    if (!isNegated && !isFreeSuffix) return true
  }
  return false
}

export function evaluateDeterministicSafety(
  product: ProductEvidence,
  constraints: Constraint[],
  budget?: number,
  requestedCurrency?: Currency,
  budgetOperator: 'lt' | 'lte' = 'lte'
): EvaluatedProduct {
  const ingredients = product.ingredients || ''
  const allergenStatement = product.allergenStatement || ''
  const combined = `${ingredients} ${allergenStatement}`.toLowerCase()

  // 1. Direct active allergen hits (exclude precautionary segments so "Peut contenir / May contain"
  //    is accurately classified as MAY_CONTAIN in step 2 rather than direct CONTAINS)
  const precautionaryRegex = /(?:may contain|traces of|peut contenir|traces éventuelles|قد يحتوي|آثار من|shared (?:equipment|facility|line)|(?:manufactured|processed|made|produced|packaged|handled) (?:on|in)|cross.contact)/i
  const directIngredients = ingredients
    .split(/[.;\n]/)
    .filter(seg => !precautionaryRegex.test(seg))
    .join('. ')
  const directAllergenStmt = allergenStatement
    .split(/[.;\n]/)
    .filter(seg => !precautionaryRegex.test(seg))
    .join('. ')

  const allergenHits: string[] = []
  for (const constraint of constraints) {
    const aliases = COMPREHENSIVE_ALLERGEN_ALIASES[constraint] || [constraint]
    for (const alias of aliases) {
      if (matchesActiveIngredient(directIngredients, alias) || matchesActiveIngredient(directAllergenStmt, alias)) {
        allergenHits.push(`${constraint}: ${alias}`)
      }
    }
  }
  // Check soy-specific ambiguous lecithin / E322 conservatively without false-positiving sunflower lecithin
  const hasExplicitSoyHit = allergenHits.some((h) => h.startsWith('soy:'))
  const hasUnspecifiedLecithin =
    constraints.includes('soy') &&
    !hasExplicitSoyHit &&
    /(?<!\b(?:soy|soya|soybean|sunflower|rapeseed|canola|egg|tournesol|soja)\s)\blecithin\b/i.test(directIngredients) &&
    !/sunflower\s+lecithin|rapeseed\s+lecithin|canola\s+lecithin|lécithine\s+de\s+tournesol/i.test(directIngredients)

  // 2. Precautionary cross-contact screening (English, French & Arabic)
  const precautionarySegments = `${ingredients}\n${allergenStatement}`.split(/[.;\n]/).filter(segment =>
    precautionaryRegex.test(segment)
  )
  let precautionaryNotice = false
  let precautionarySpecific = false
  for (const seg of precautionarySegments) {
    const mentionedTypes = (Object.keys(COMPREHENSIVE_ALLERGEN_ALIASES) as Constraint[]).filter(c =>
      COMPREHENSIVE_ALLERGEN_ALIASES[c].some(alias => termIn(seg, alias))
    )
    if (!mentionedTypes.length) {
      // Unspecified cross-contact ("made in facility with allergens") -> conservative NEEDS_REVIEW
      precautionaryNotice = true
      continue
    }
    if (mentionedTypes.some(t => constraints.includes(t))) {
      precautionaryNotice = true
      precautionarySpecific = true
      break
    }
  }

  // 3. Contradictory vs unverified "free-from" claim analysis
  let conflictingClaims = false
  const unverifiedClaims: string[] = []
  for (const constraint of constraints) {
    const aliases = COMPREHENSIVE_ALLERGEN_ALIASES[constraint] || [constraint]
    const hasFreeFromClaim = aliases.some(alias => {
      const safeTerm = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(`(?:free from|does not contain|contains no|without|no added|no)\\s+${safeTerm}(?:s)?\\b|\\b${safeTerm}[- ]?free\\b|\\b${safeTerm}less\\b`, 'i').test(combined)
    })
    const hasDirectIngredient = aliases.some(alias => matchesActiveIngredient(ingredients, alias))
    if (hasFreeFromClaim && hasDirectIngredient) {
      // True high-risk contradiction: packaging claims "free from X" yet lists X in ingredients
      conflictingClaims = true
    } else if (hasFreeFromClaim && !hasDirectIngredient) {
      // Unverified free-from claim: still conservative (needs review) & explicitly distinguished
      conflictingClaims = true
      unverifiedClaims.push(`Unverified free-from claim for ${constraint}`)
    }
  }

  // 3b. Ambiguous FSSAI / GCC ingredient disclosures
  const ambiguousDisclosures: string[] = []
  for (const amb of AMBIGUOUS_DISCLOSURE_PATTERNS) {
    if (amb.pattern.test(ingredients) && amb.affects.some(a => constraints.includes(a))) {
      ambiguousDisclosures.push(`${amb.label}: ${amb.reason}`)
    }
  }

  // 4. Evidence Freshness & Provenance Audit
  const reasons: string[] = []
  let isStale = false
  if (product.retrievedAt) {
    const retrievedTime = new Date(product.retrievedAt).getTime()
    if (!isNaN(retrievedTime)) {
      const ageDays = (Date.now() - retrievedTime) / (1000 * 60 * 60 * 24)
      if (ageDays > 180) {
        isStale = true
        reasons.push(`Needs Review: Evidence record is ${Math.round(ageDays)} days old (> 180 days). Manufacturing lines and product formulations may have changed.`)
      }
    }
  }

  const limitations = [...(product.evidenceLimitations || [])]
  if (product.sourceType === 'OPEN_FOOD_FACTS_CROWDSOURCED' || product.verificationStatus === 'CROWDSOURCED_COMMUNITY') {
    if (!limitations.some(l => l.includes('Crowdsourced'))) {
      limitations.push('Crowdsourced community data: Volunteer submitted; not verified by manufacturer or laboratory testing.')
    }
  } else if (product.sourceType === 'INTERNAL_CACHE_OCR' || product.verificationStatus === 'UNVERIFIED_COMMUNITY_OCR') {
    if (!limitations.some(l => l.includes('OCR'))) {
      limitations.push('Internal community OCR cache: Extracted from user packaging photos; unverified against manufacturer registry.')
    }
  }

  // 4b. Canonical Budget & Currency Enforcement (integer minor units, zero silent relabeling)
  let budgetStatus: BudgetStatus = 'NOT_APPLICABLE'
  if (budget !== undefined) {
    if (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0) {
      throw new Error('Invalid budget constraint: budget must be a positive finite number.')
    }
    if (product.price === undefined || product.price === null) {
      budgetStatus = 'PRICE_MISSING'
    } else if (typeof product.price !== 'number' || !Number.isFinite(product.price) || product.price < 0) {
      budgetStatus = 'PRICE_INVALID'
    } else if (!product.currency || !SUPPORTED_CURRENCIES.has(product.currency)) {
      budgetStatus = 'CURRENCY_UNVERIFIED'
    } else if (requestedCurrency && product.currency !== requestedCurrency) {
      budgetStatus = 'CURRENCY_MISMATCH'
    } else if (
      budgetOperator === 'lt'
        ? toMinorCurrencyUnits(product.price) >= toMinorCurrencyUnits(budget)
        : toMinorCurrencyUnits(product.price) > toMinorCurrencyUnits(budget)
    ) {
      budgetStatus = 'OVER_BUDGET'
    } else {
      budgetStatus = 'WITHIN_BUDGET'
    }
  }

  // 5. Determine Allergen Classification Status
  let allergenStatus: AllergenStatus = 'NO_RESTRICTED_TOKENS_DETECTED'
  if (allergenHits.length > 0) {
    allergenStatus = 'CONTAINS'
  } else if (conflictingClaims) {
    allergenStatus = 'CONFLICTING'
  } else if (precautionaryNotice) {
    allergenStatus = 'MAY_CONTAIN'
  } else if (!product.labelComplete || !ingredients.trim() || !allergenStatement.trim() || hasUnspecifiedLecithin) {
    allergenStatus = 'UNKNOWN'
  }

  if (allergenHits.length > 0) {
    reasons.push(`Excluded (CONTAINS): Detected explicit restricted allergens: ${[...new Set(allergenHits)].join(', ')}.`)
  }
  if (precautionaryNotice) {
    reasons.push('Excluded (MAY CONTAIN): Precautionary cross-contact warning detected for restricted dietary criteria.')
  }
  if (conflictingClaims) {
    if (unverifiedClaims.length > 0 && allergenHits.length === 0) {
      reasons.push(`Needs Review (UNVERIFIED FREE-FROM): ${unverifiedClaims.join('; ')}. Negative claims do not prove safety without verified evidence.`)
    } else {
      reasons.push('Needs Review (CONFLICTING): Unverified or contradictory "free-from" marketing claim detected. Negative claims do not prove safety.')
    }
  }
  for (const ambReason of ambiguousDisclosures) {
    reasons.push(`Needs Review (AMBIGUOUS INGREDIENT): ${ambReason}`)
  }
  if (!product.labelComplete || !ingredients.trim() || !allergenStatement.trim()) {
    reasons.push('Needs Review (UNKNOWN): Packaging label or allergen declaration is incomplete or partially unreadable. Absence of declarations does not prove safety.')
  }
  if (budgetStatus === 'PRICE_MISSING') {
    reasons.push('Needs Review (PRICE_MISSING): Product price is unavailable; budget constraint cannot be verified.')
  } else if (budgetStatus === 'PRICE_INVALID') {
    reasons.push('Excluded (PRICE_INVALID): Negative or non-finite price rejected.')
  } else if (budgetStatus === 'CURRENCY_UNVERIFIED') {
    reasons.push('Needs Review (CURRENCY_UNVERIFIED): Product currency is missing or unsupported; budget cannot be verified.')
  } else if (budgetStatus === 'CURRENCY_MISMATCH') {
    reasons.push(`Needs Review (CURRENCY_MISMATCH): Product is priced in ${product.currency}, not requested currency ${requestedCurrency}. ScanSafe never silently relabels currencies.`)
  } else if (budgetStatus === 'OVER_BUDGET') {
    reasons.push(`Excluded (OVER_BUDGET): Price (${product.price} ${product.currency}) exceeds user budget constraint (${budget} ${requestedCurrency || product.currency}).`)
  }

  // Compute canonical safety status & uncertainty score
  let status: 'candidate' | 'excluded' | 'needs_review'
  let uncertaintyScore = 0

  if (
    allergenHits.length > 0 ||
    precautionarySpecific ||
    budgetStatus === 'OVER_BUDGET' ||
    budgetStatus === 'PRICE_INVALID'
  ) {
    status = 'excluded'
    uncertaintyScore = 0.05
  } else if (
    precautionaryNotice ||
    conflictingClaims ||
    isStale ||
    ambiguousDisclosures.length > 0 ||
    !product.labelComplete ||
    !ingredients.trim() ||
    !allergenStatement.trim() ||
    budgetStatus === 'PRICE_MISSING' ||
    budgetStatus === 'CURRENCY_MISMATCH' ||
    budgetStatus === 'CURRENCY_UNVERIFIED'
  ) {
    status = 'needs_review'
    uncertaintyScore = !product.labelComplete
      ? 0.85
      : conflictingClaims
      ? 0.80
      : ambiguousDisclosures.length > 0
      ? 0.72
      : isStale
      ? 0.70
      : precautionaryNotice
      ? 0.65
      : 0.45
  } else {
    status = 'candidate'
    if (product.sourceType === 'OPEN_FOOD_FACTS_CROWDSOURCED' || product.verificationStatus === 'CROWDSOURCED_COMMUNITY') {
      uncertaintyScore = 0.40
      reasons.push('Crowdsourced Candidate: No restricted allergen tokens found in community dataset. Unverified by manufacturer.')
    } else if (product.sourceType === 'INTERNAL_CACHE_OCR' || product.verificationStatus === 'UNVERIFIED_COMMUNITY_OCR') {
      uncertaintyScore = 0.35
      reasons.push('Community OCR Candidate: No restricted allergen tokens found in scanned packaging text. Requires visual label inspection.')
    } else {
      uncertaintyScore = 0.15
      reasons.push('Unverified Comparison Candidate: No restricted allergen tokens detected in supplied label text. Does not constitute medical allergy certification.')
    }
  }

  const safePrice =
    typeof product.price === 'number' && Number.isFinite(product.price) && product.price >= 0
      ? product.price
      : null

  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    price: safePrice,
    currency: (product.currency && SUPPORTED_CURRENCIES.has(product.currency) ? product.currency : requestedCurrency || 'INR') as Currency,
    evidenceSource: product.evidenceSource,
    sourceType: product.sourceType,
    verificationStatus: product.verificationStatus,
    allergenStatus,
    budgetStatus,
    status,
    reasons,
    allergenHits: [...new Set(allergenHits)],
    precautionaryNotice,
    conflictingClaims,
    unverifiedClaims: unverifiedClaims.length > 0 ? unverifiedClaims : undefined,
    ambiguousDisclosures: ambiguousDisclosures.length > 0 ? ambiguousDisclosures : undefined,
    uncertaintyScore,
    evidenceLimitations: limitations,
    sourceUrl: product.sourceUrl,
    gtin: product.gtin,
    retrievedAt: product.retrievedAt
  }
}

/**
 * Single Canonical Decision Merger used by orchestrator, browser fallback, API, and /championship.
 * Strictly forbids overwriting a deterministic verifier rejection or needs_review with 'candidate'.
 */
export function combineSafetyAndGoalStatus(
  safetyEval: EvaluatedProduct,
  goalStatus: GoalRelevanceStatus | undefined,
  hasSourceConflict: boolean,
  budget?: number
): 'candidate' | 'excluded' | 'needs_review' {
  // 1. Source conflicts or conflicting free-from claims always stay conservative
  if (hasSourceConflict || safetyEval.allergenStatus === 'CONFLICTING') {
    return 'needs_review'
  }
  // 2. Hard exclusions from EITHER deterministic safety OR budget/price OR goal relevance
  // Note: unspecified precautionary statements set safetyEval.status = 'needs_review' (NOT excluded),
  // whereas specific restricted allergen cross-contact sets safetyEval.status = 'excluded'.
  if (
    safetyEval.allergenStatus === 'CONTAINS' ||
    safetyEval.budgetStatus === 'OVER_BUDGET' ||
    safetyEval.budgetStatus === 'PRICE_INVALID' ||
    safetyEval.status === 'excluded' ||
    goalStatus === 'EXCLUDED'
  ) {
    return 'excluded'
  }
  // 3. Any unresolved uncertainty / missing evidence / missing price / currency mismatch
  if (
    safetyEval.status === 'needs_review' ||
    goalStatus === 'NEEDS_REVIEW' ||
    (budget !== undefined && safetyEval.budgetStatus !== 'WITHIN_BUDGET')
  ) {
    return 'needs_review'
  }
  // 4. Candidacy requires explicit verifier pass AND goal match
  if (
    safetyEval.status === 'candidate' &&
    safetyEval.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' &&
    (budget === undefined || safetyEval.budgetStatus === 'WITHIN_BUDGET') &&
    (goalStatus === undefined || goalStatus === 'MATCH')
  ) {
    return 'candidate'
  }
  return 'needs_review'
}

/**
 * Detects conflicts between multiple evidence sources for identical or matching products.
 * E.g., if one source says contains milk and another says dairy free or omits milk.
 */
export function detectEvidenceConflicts(
  evidenceList: ProductEvidence[],
  constraints: Constraint[]
): Map<string, string> {
  const conflicts = new Map<string, string>()
  const byName = new Map<string, ProductEvidence[]>()

  for (const item of evidenceList) {
    const normKey = (item.gtin || item.name).toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!byName.has(normKey)) byName.set(normKey, [])
    byName.get(normKey)!.push(item)
  }

  for (const [, items] of byName.entries()) {
    if (items.length > 1) {
      for (const constraint of constraints) {
        const aliases = COMPREHENSIVE_ALLERGEN_ALIASES[constraint] || [constraint]
        const presence = items.map(it => {
          const text = `${it.ingredients} ${it.allergenStatement}`.toLowerCase()
          return aliases.some(alias => matchesActiveIngredient(text, alias))
        })
        const hasPresence = presence.some(p => p === true)
        const hasAbsence = presence.some(p => p === false)
        if (hasPresence && hasAbsence) {
          const conflictMsg = `Conflicting allergen declarations detected across multiple sources for ${constraint}.`
          for (const it of items) conflicts.set(it.id, conflictMsg)
        }
      }
    }
  }

  return conflicts
}
