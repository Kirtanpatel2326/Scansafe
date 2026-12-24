/**
 * ScanSafe Guardian AI 2.3.8 — Unified Canonical Product Eligibility & Guardian Rescue Engine
 *
 * Implements ONE canonical pure eligibility decision function shared across:
 * - Public Search (/api/guardian/public-search)
 * - Autonomous Agent & Guardian Rescue
 * - Smart Swap Engine & Smart Swap UI
 * - Smart Basket & Championship Workbench
 *
 * Guarantee: A product NEVER appears as a verified recommendation if it would
 * fail product-level verification at the final approval gate under the same rules.
 *
 * Never weakens allergy, religious, dietary, or hard budget constraints.
 * Never fabricates alternatives or treats placeholder metadata as verified safety.
 */

import { evaluateDeterministicSafety } from './orchestrator/verifier'
import {
  classifyProductTaxonomy,
  evaluateCategoryRelevance,
  type CategoryRelevanceResult,
  type ProductTaxonomyInput,
} from './category-taxonomy'
import {
  isPlaceholderAllergenStatement,
  isPlaceholderIngredientsText,
  isTruncatedIngredientsText,
  isTruncatedStatementText,
} from './multilingual-allergens'
import type { Constraint, Currency, EvaluatedProduct } from './orchestrator/types'
import { isLocallyConfirmedPriceStatus, type PriceEvidence } from './price-evidence'

/** All 11 explicit canonical product-level statuses required across all ScanSafe workflows. */
export type CanonicalProductStatus =
  | 'ELIGIBLE_UNDER_CURRENT_RULES'
  | 'REQUIRES_PRICE'
  | 'REQUIRES_LABEL_REVIEW'
  | 'REQUIRES_LANGUAGE_REVIEW'
  | 'REQUIRES_CATEGORY_REVIEW'
  | 'EXCLUDED_ALLERGEN'
  | 'EXCLUDED_PRECAUTIONARY_WARNING'
  | 'EXCLUDED_BUDGET'
  | 'EXCLUDED_CATEGORY'
  | 'EXCLUDED_STALE_EVIDENCE'
  | 'CONFLICTING_EVIDENCE'

export type CanonicalEligibilityBucket =
  | 'ELIGIBLE'
  | 'NEEDS_PRICE'
  | 'NEEDS_LABEL_VERIFICATION'
  | 'CURRENCY_MISMATCH'
  | 'OVER_BUDGET'
  | 'ALLERGEN_CONFLICT'
  | 'UNAVAILABLE'
  | 'INSUFFICIENT_EVIDENCE'

export interface CanonicalEligibilityDecision {
  canonicalStatus: CanonicalProductStatus
  bucket: CanonicalEligibilityBucket
  evaluation: EvaluatedProduct
  categoryRelevance: CategoryRelevanceResult | null
  eligibleForRecommendation: boolean
  reasons: string[]
}

export function mapCanonicalStatusToBucket(
  status: CanonicalProductStatus,
  budgetStatus?: EvaluatedProduct['budgetStatus']
): CanonicalEligibilityBucket {
  switch (status) {
    case 'ELIGIBLE_UNDER_CURRENT_RULES':
      return 'ELIGIBLE'
    case 'EXCLUDED_ALLERGEN':
    case 'EXCLUDED_PRECAUTIONARY_WARNING':
      return 'ALLERGEN_CONFLICT'
    case 'EXCLUDED_BUDGET':
      return 'OVER_BUDGET'
    case 'REQUIRES_PRICE':
      return budgetStatus === 'CURRENCY_MISMATCH' ? 'CURRENCY_MISMATCH' : 'NEEDS_PRICE'
    case 'EXCLUDED_CATEGORY':
      return 'UNAVAILABLE'
    case 'REQUIRES_LABEL_REVIEW':
    case 'REQUIRES_LANGUAGE_REVIEW':
    case 'REQUIRES_CATEGORY_REVIEW':
    case 'EXCLUDED_STALE_EVIDENCE':
    case 'CONFLICTING_EVIDENCE':
      return 'NEEDS_LABEL_VERIFICATION'
  }
}

/**
 * Single Canonical Pure Product Eligibility Evaluator.
 * Evaluates allergen rules, precautionary statements, placeholder/truncated evidence,
 * unsupported languages, category relevance, price provenance/freshness/currency, and budget
 * using identical rules to validateFinalApprovalGate().
 */
export function evaluateCanonicalProductEligibility(
  item: Record<string, unknown>,
  constraints: Constraint[],
  currency: Currency,
  maxBudget: number | undefined,
  options?: {
    originalProduct?: ProductTaxonomyInput | null
    allowAdjacentFormats?: boolean
    precomputedEvaluation?: EvaluatedProduct
    precomputedCategoryRelevance?: CategoryRelevanceResult | null
    nowMs?: number
  }
): CanonicalEligibilityDecision {
  const pe = (item.priceEvidence && typeof item.priceEvidence === 'object' ? item.priceEvidence : null) as PriceEvidence | null
  const hasPriceNum = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0
  const hasLocalConfirmedPrice =
    hasPriceNum &&
    item.currency === currency &&
    (!pe ||
      (pe.status !== 'CURRENCY_MISMATCH' &&
        pe.status !== 'FOREIGN_PRICE' &&
        pe.status !== 'CURRENCY_UNKNOWN' &&
        pe.status !== 'PRICE_EXPIRED')) &&
    (!pe || isLocallyConfirmedPriceStatus(pe.status) || pe.status === 'HISTORICAL_PRICE')

  const ev: EvaluatedProduct =
    options?.precomputedEvaluation ??
    evaluateDeterministicSafety(
      {
        id: String(item.id || ''),
        name: String(item.name || ''),
        brand: item.brand ? String(item.brand) : undefined,
        ingredients: String(item.ingredients || ''),
        translatedIngredients: item.translatedIngredients ? String(item.translatedIngredients) : undefined,
        allergenStatement: String(item.allergenStatement || ''),
        precautionaryStatement: item.precautionaryStatement ? String(item.precautionaryStatement) : undefined,
        ocrText: item.ocrText ? String(item.ocrText) : undefined,
        manufacturerAllergenInfo: item.manufacturerAllergenInfo ? String(item.manufacturerAllergenInfo) : undefined,
        userConfirmedEvidence: item.userConfirmedEvidence ? String(item.userConfirmedEvidence) : undefined,
        additionalSafetyEvidence: item.additionalSafetyEvidence ? String(item.additionalSafetyEvidence) : undefined,
        labelComplete: Boolean(item.labelComplete),
        evidenceSource: String(item.evidenceSource || ''),
        sourceType: (item.sourceType as EvaluatedProduct['sourceType']) || 'OPEN_FOOD_FACTS_CROWDSOURCED',
        verificationStatus: (item.verificationStatus as EvaluatedProduct['verificationStatus']) || 'CROWDSOURCED_COMMUNITY',
        evidenceLimitations: Array.isArray(item.evidenceLimitations) ? item.evidenceLimitations.map(String) : [],
        price: hasLocalConfirmedPrice ? (item.price as number) : undefined,
        currency: hasLocalConfirmedPrice ? currency : undefined,
        retrievedAt: item.retrievedAt ? String(item.retrievedAt) : undefined,
      } as Parameters<typeof evaluateDeterministicSafety>[0],
      constraints,
      maxBudget,
      currency,
      'lte'
    )

  const categoryRelevance: CategoryRelevanceResult | null =
    options?.precomputedCategoryRelevance !== undefined
      ? options.precomputedCategoryRelevance
      : options?.originalProduct
      ? evaluateCategoryRelevance(
          options.originalProduct,
          {
            name: String(item.name || ''),
            brand: item.brand ? String(item.brand) : undefined,
            ingredients: String(item.ingredients || ''),
            categoriesDeclared: Array.isArray(item.categoriesDeclared) ? item.categoriesDeclared.map(String) : undefined,
            quantityText: item.quantityText ? String(item.quantityText) : undefined,
          },
          Boolean(options.allowAdjacentFormats)
        )
      : (item.categoryRelevance as CategoryRelevanceResult | undefined) ?? null

  const reasons = [...ev.reasons]
  const rawIng = String(item.ingredients || '')
  const rawStmt = String(item.allergenStatement || '')

  const finish = (canonicalStatus: CanonicalProductStatus): CanonicalEligibilityDecision => ({
    canonicalStatus,
    bucket: mapCanonicalStatusToBucket(canonicalStatus, ev.budgetStatus),
    evaluation: ev,
    categoryRelevance,
    eligibleForRecommendation: canonicalStatus === 'ELIGIBLE_UNDER_CURRENT_RULES',
    reasons,
  })

  // 1. Hard allergen & precautionary cross-contact exclusions always come first
  if (ev.allergenStatus === 'CONTAINS') {
    return finish('EXCLUDED_ALLERGEN')
  }
  if (ev.allergenStatus === 'MAY_CONTAIN') {
    return finish('EXCLUDED_PRECAUTIONARY_WARNING')
  }

  // 2. Category incompatibility comes before review/price prompts
  if (categoryRelevance?.tier === 'INCOMPATIBLE') {
    reasons.push(`Excluded (INCOMPATIBLE_CATEGORY): ${categoryRelevance.explanation}`)
    return finish('EXCLUDED_CATEGORY')
  }

  // 3. Unsupported / partial-coverage language check BEFORE generic label/conflicting review
  if (ev.reasons.some((r) => r.includes('UNSUPPORTED_LANGUAGE'))) {
    return finish('REQUIRES_LANGUAGE_REVIEW')
  }

  // 4. Conflicting free-from claims or multi-source translation conflicts
  if (ev.allergenStatus === 'CONFLICTING' || ev.conflictingClaims) {
    return finish('CONFLICTING_EVIDENCE')
  }

  // 5. Missing, blank, placeholder, truncated, or unconfirmed label evidence
  const labelMissingOrPlaceholder =
    !item.labelComplete ||
    !ev.labelComplete ||
    ev.allergenStatus === 'UNKNOWN' ||
    isPlaceholderIngredientsText(rawIng) ||
    isTruncatedIngredientsText(rawIng) ||
    isPlaceholderAllergenStatement(rawStmt) ||
    isTruncatedStatementText(rawStmt)

  if (labelMissingOrPlaceholder) {
    return finish('REQUIRES_LABEL_REVIEW')
  }

  // 6. Foreign currency mismatch (always non-eligible until confirmed in shopping currency)
  const isCurrencyMismatch = Boolean(
    pe?.status === 'CURRENCY_MISMATCH' || (hasPriceNum && item.currency && item.currency !== currency)
  )
  if (isCurrencyMismatch) {
    return {
      canonicalStatus: 'REQUIRES_PRICE',
      bucket: 'CURRENCY_MISMATCH',
      evaluation: ev,
      categoryRelevance,
      eligibleForRecommendation: false,
      reasons,
    }
  }

  // 7. Stale evidence (> 180d label OR > 365d price observation)
  const nowMs = options?.nowMs ?? Date.now()
  const labelStale = ev.reasons.some((r) => r.includes('days old (> 180 days)'))
  const obsMs = pe?.observedAt ? Date.parse(pe.observedAt) : NaN
  const priceExpiredByAge = Number.isFinite(obsMs) && nowMs - obsMs > 365 * 24 * 60 * 60 * 1000
  if (labelStale || pe?.status === 'PRICE_EXPIRED' || priceExpiredByAge) {
    return finish('EXCLUDED_STALE_EVIDENCE')
  }

  // 8. Category unverified or unpermitted Tier 3 adjacent format
  if (categoryRelevance) {
    if (categoryRelevance.tier === 'CATEGORY_UNVERIFIED') {
      reasons.push(`Needs Review (REQUIRES_CATEGORY_REVIEW): ${categoryRelevance.explanation}`)
      return finish('REQUIRES_CATEGORY_REVIEW')
    }
    if (categoryRelevance.tier === 'TIER_3_ADJACENT' && !options?.allowAdjacentFormats) {
      reasons.push(`Needs Review (ADJACENT_FORMAT): ${categoryRelevance.explanation}`)
      return finish('REQUIRES_CATEGORY_REVIEW')
    }
  }

  // 9. Local price & budget checks
  if (!hasLocalConfirmedPrice) {
    return finish('REQUIRES_PRICE')
  }
  if (maxBudget !== undefined && ev.budgetStatus === 'OVER_BUDGET') {
    return finish('EXCLUDED_BUDGET')
  }

  if (ev.status !== 'candidate') {
    return finish('REQUIRES_LABEL_REVIEW')
  }

  return finish('ELIGIBLE_UNDER_CURRENT_RULES')
}

export function classifyCanonicalEligibility(
  item: Record<string, unknown>,
  constraints: Constraint[],
  currency: 'INR' | 'AED' | 'USD' | 'GBP',
  maxBudget: number | undefined
): CanonicalEligibilityBucket {
  return evaluateCanonicalProductEligibility(item, constraints, currency, maxBudget).bucket
}

export interface GuardianEventRecord {
  eventId: string
  sessionId: string
  passNumber?: number
  tool: string
  timestamp: string
  durationMs: number
  action: string
  explanation: string
  resultCount: number
  evidenceSource: string
  outcome: 'ok' | 'partial' | 'empty' | 'blocked' | 'failed' | 'rescue_activated'
  recoveryStatus: 'none' | 'replanning' | 'recovered' | 'evidence_requested' | 'exhausted'
}

export interface RescuePassDefinition {
  passNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  name: string
  strategy:
    | 'EXACT_CATEGORY'
    | 'SEMANTIC_SYNONYM'
    | 'ALTERNATIVE_BRANDS'
    | 'ALTERNATIVE_PACKAGE_SIZES'
    | 'ADDITIONAL_PROVIDERS'
    | 'EVIDENCE_RECOVERY'
    | 'BASKET_OPTIMIZATION'
    | 'FINAL_DECISION'
  description: string
}

export const RESCUE_PASS_DEFINITIONS: RescuePassDefinition[] = [
  { passNumber: 1, name: 'Exact Category Search', strategy: 'EXACT_CATEGORY', description: 'Search comparable products in the exact same category.' },
  { passNumber: 2, name: 'Semantic & Synonym Search', strategy: 'SEMANTIC_SYNONYM', description: 'Expand with category synonyms without relaxing restrictions.' },
  { passNumber: 3, name: 'Alternative Brands', strategy: 'ALTERNATIVE_BRANDS', description: 'Check alternative brands with comparable formulations.' },
  { passNumber: 4, name: 'Alternative Package Sizes', strategy: 'ALTERNATIVE_PACKAGE_SIZES', description: 'Evaluate smaller/larger packs comparing total and normalized unit price.' },
  { passNumber: 5, name: 'Additional Authorized Providers', strategy: 'ADDITIONAL_PROVIDERS', description: 'Consult Open Prices, internal reviewed catalog, and regional sources.' },
  { passNumber: 6, name: 'Evidence Recovery Request', strategy: 'EVIDENCE_RECOVERY', description: 'Request missing shelf-price photos, barcodes, or back-panel labels.' },
  { passNumber: 7, name: 'Basket Optimization', strategy: 'BASKET_OPTIMIZATION', description: 'Check compatible basket substitutions within remaining budget.' },
  { passNumber: 8, name: 'Final Decision', strategy: 'FINAL_DECISION', description: 'Return strongest eligible matches or explain exact blocking constraint.' },
]

export function generateRescueQueries(originalQuery: string, originalBrand?: string, constraints?: Constraint[]): {
  exact: string
  categoryTags: string[]
  synonyms: string[]
  brandAlternatives: string[]
  restrictionAwareQueries: string[]
  multilingualQueries: string[]
  packageVariants: string[]
  adjacentQueries: string[]
} {
  const q = (originalQuery || '').toLowerCase().trim()
  const tax = classifyProductTaxonomy({ name: originalQuery, brand: originalBrand })
  const active = new Set((constraints || []).map((c) => c.toLowerCase()))
  const categoryTags: string[] = []
  const synonyms: string[] = []
  const brandAlternatives: string[] = []
  const restrictionAwareQueries: string[] = []
  const multilingualQueries: string[] = []
  const packageVariants: string[] = []
  const adjacentQueries: string[] = []

  if (tax.categoryId === 'chocolate_truffle_confectionery' || tax.categoryId === 'chocolate_bar_solid' || (/chocolate|choco|cocoa|lindor|praline|truffle/.test(q) && !/biscuit|cookie|wafer|drink|milk|spread|protein/.test(q))) {
    categoryTags.push('en:chocolate-truffles', 'en:dark-chocolates', 'en:chocolates')
    synonyms.push('dark chocolate', 'plain dark chocolate', 'chocolate truffles', 'dark chocolate confectionery')
    brandAlternatives.push('vegan dark chocolate', 'cocoa bar', 'dark chocolate bar', 'allergy-friendly chocolate')
    if (active.has('milk')) restrictionAwareQueries.push('dairy free chocolate', 'milk free chocolate', 'vegan solid chocolate')
    if (active.has('soy')) restrictionAwareQueries.push('soy free chocolate', 'chocolate with sunflower lecithin')
    if (active.has('tree_nut')) restrictionAwareQueries.push('nut free dark chocolate')
    if (restrictionAwareQueries.length === 0) restrictionAwareQueries.push('dairy free chocolate', 'soy free chocolate', 'vegan dark chocolate')
    multilingualQueries.push('chocolat noir sans lait', 'شوكولاتة داكنة')
    packageVariants.push('small dark chocolate bar')
    adjacentQueries.push('dark chocolate biscuit', 'chocolate oat drink')
  } else if (tax.categoryId === 'chocolate_biscuit' || /biscuit|cookie|wafer|cracker/.test(q)) {
    categoryTags.push('en:chocolate-biscuits', 'en:biscuits', 'en:oat-biscuits')
    synonyms.push('oat biscuit', 'digestive biscuit', 'wholegrain biscuit')
    brandAlternatives.push('plain cocoa cookie', 'oat cookie')
    if (active.has('milk')) restrictionAwareQueries.push('dairy free biscuit')
    if (active.has('egg')) restrictionAwareQueries.push('egg free biscuit')
    if (active.has('peanut') || active.has('tree_nut')) restrictionAwareQueries.push('nut free oat biscuit')
    multilingualQueries.push('biscuit avoine chocolat', 'بسكويت الشوفان')
    packageVariants.push('mini biscuit pack')
    adjacentQueries.push('dark chocolate bar')
  } else if (/cereal|oat|granola|muesli/.test(q)) {
    categoryTags.push('en:rolled-oats', 'en:breakfast-cereals')
    synonyms.push('rolled oats', 'breakfast cereal')
    brandAlternatives.push('plain oat flakes')
    multilingualQueries.push('flocons avoine', 'شوفان')
    packageVariants.push('oats 500g')
  } else if (/milk|drink|beverage|juice/.test(q)) {
    categoryTags.push('en:plant-based-beverages', 'en:oat-drinks')
    synonyms.push('oat milk', 'plant drink')
    brandAlternatives.push('rice drink', 'coconut drink')
    multilingualQueries.push('boisson avoine')
    packageVariants.push('mini drink pack')
  } else if (/chip|crisp|snack|popcorn/.test(q)) {
    categoryTags.push('en:salty-snacks', 'en:popcorn')
    synonyms.push('baked crisps', 'roasted snacks')
    brandAlternatives.push('rice cakes', 'plain popcorn')
    packageVariants.push('single serve snack')
  } else {
    const words = q.split(/\s+/).filter((w) => w.length >= 3)
    if (words.length > 1) synonyms.push(words.slice(-2).join(' '))
    if (words.length > 0) brandAlternatives.push(`plain ${words[words.length - 1]}`)
  }

  const brandClean = (originalBrand || '').toLowerCase().trim()
  const filterDup = (list: string[], cap: number = 4) =>
    [...new Set(list)]
      .filter((x) => x && x !== q && (!brandClean || !x.includes(brandClean)))
      .slice(0, cap)

  return {
    exact: q || 'chocolate biscuit',
    categoryTags: [...new Set(categoryTags)].slice(0, 3),
    synonyms: filterDup(synonyms, 4),
    brandAlternatives: filterDup(brandAlternatives, 4),
    restrictionAwareQueries: filterDup(restrictionAwareQueries, 6),
    multilingualQueries: filterDup(multilingualQueries, 2),
    packageVariants: filterDup(packageVariants, 2),
    adjacentQueries: filterDup(adjacentQueries, 2),
  }
}

let eventCounter = 0
export function createGuardianEvent(
  params: Omit<GuardianEventRecord, 'eventId' | 'timestamp'>
): GuardianEventRecord {
  eventCounter += 1
  return {
    ...params,
    eventId: `evt_${Date.now()}_${eventCounter}`,
    timestamp: new Date().toISOString(),
  }
}
