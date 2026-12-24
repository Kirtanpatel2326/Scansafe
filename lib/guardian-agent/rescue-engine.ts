/**
 * ScanSafe Guardian AI 2.3.2 — Guardian Rescue Mode (Bounded 8-Pass Recovery Engine)
 *
 * Activates automatically whenever POST-VERIFICATION eligible candidate count
 * is below targetCount (NOT merely based on raw search count).
 *
 * Never weakens allergy, religious, dietary, or hard budget constraints.
 * Never fabricates alternatives when no verified match exists.
 */

import { evaluateDeterministicSafety } from './orchestrator/verifier'
import { classifyProductTaxonomy } from './category-taxonomy'
import type { Constraint } from './orchestrator/types'
import { isLocallyConfirmedPriceStatus, type PriceEvidence } from './price-evidence'

export type CanonicalEligibilityBucket =
  | 'ELIGIBLE'
  | 'NEEDS_PRICE'
  | 'NEEDS_LABEL_VERIFICATION'
  | 'CURRENCY_MISMATCH'
  | 'OVER_BUDGET'
  | 'ALLERGEN_CONFLICT'
  | 'UNAVAILABLE'
  | 'INSUFFICIENT_EVIDENCE'

export function classifyCanonicalEligibility(
  item: Record<string, unknown>,
  constraints: Constraint[],
  currency: 'INR' | 'AED' | 'USD' | 'GBP',
  maxBudget: number | undefined
): CanonicalEligibilityBucket {
  const pe = (item.priceEvidence && typeof item.priceEvidence === 'object' ? item.priceEvidence : null) as PriceEvidence | null
  const hasLocalConfirmedPrice =
    typeof item.price === 'number' &&
    Number.isFinite(item.price) &&
    item.currency === currency &&
    (!pe || (pe.status !== 'CURRENCY_MISMATCH' && pe.status !== 'FOREIGN_PRICE' && pe.status !== 'PRICE_EXPIRED')) &&
    (!pe || isLocallyConfirmedPriceStatus(pe.status) || pe.status === 'HISTORICAL_PRICE')

  const ev = evaluateDeterministicSafety(
    {
      id: String(item.id || ''),
      name: String(item.name || ''),
      ingredients: String(item.ingredients || ''),
      allergenStatement: String(item.allergenStatement || ''),
      labelComplete: Boolean(item.labelComplete),
      evidenceSource: String(item.evidenceSource || ''),
      sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
      verificationStatus: 'CROWDSOURCED_COMMUNITY',
      evidenceLimitations: [],
      price: hasLocalConfirmedPrice ? (item.price as number) : undefined,
      currency: hasLocalConfirmedPrice ? currency : undefined,
    },
    constraints,
    maxBudget,
    currency,
    'lte'
  )

  if (ev.allergenStatus === 'CONTAINS' || ev.allergenStatus === 'MAY_CONTAIN') {
    return 'ALLERGEN_CONFLICT'
  }
  if (!item.labelComplete || ev.allergenStatus === 'UNKNOWN' || ev.allergenStatus === 'CONFLICTING') {
    return 'NEEDS_LABEL_VERIFICATION'
  }
  if (pe?.status === 'CURRENCY_MISMATCH' || (typeof item.price === 'number' && item.currency && item.currency !== currency)) {
    return 'CURRENCY_MISMATCH'
  }
  if (pe?.status === 'PRICE_EXPIRED') {
    return 'NEEDS_PRICE'
  }
  if (maxBudget !== undefined) {
    if (!hasLocalConfirmedPrice) return 'NEEDS_PRICE'
    if (ev.budgetStatus === 'OVER_BUDGET') return 'OVER_BUDGET'
  }
  if (!hasLocalConfirmedPrice) return 'NEEDS_PRICE'
  return ev.status === 'candidate' ? 'ELIGIBLE' : 'INSUFFICIENT_EVIDENCE'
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
    if (active.has('milk')) restrictionAwareQueries.push('dairy free chocolate', 'milk free chocolate')
    if (active.has('soy')) restrictionAwareQueries.push('soy free chocolate', 'dark chocolate sunflower lecithin', 'chocolate without soy lecithin')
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
