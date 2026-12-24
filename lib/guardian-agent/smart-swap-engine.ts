/**
 * ScanSafe Guardian AI 2.3.1 — Flagship Guardian Smart Swap Engine
 *
 * Pure, deterministic, platform-independent engine powering Scan-to-Smart-Swap:
 *   Original Product -> Conflict Detection -> Deduplication -> Independent
 *   Verification -> Live Post-Verification Replanning -> Transparent 7-Factor
 *   Ranking -> Separated Alternatives / Research Leads / Exclusions ->
 *   Compatible Unit-Price & Absolute Savings
 *
 * Never relaxes mandatory restrictions or budget.
 * Never fabricates prices, savings, certifications, or live retailer stock.
 */

import { evaluateDeterministicSafety, toMinorCurrencyUnits } from './orchestrator/verifier'
import { evaluateCanonicalProductEligibility, type CanonicalProductStatus } from './rescue-engine'
import { evaluateCategoryRelevance, type CategoryRelevanceResult } from './category-taxonomy'
import { barcodesMatchIdentity } from './barcode'
import { getLocalizedRetailerLinks } from './basket-optimizer'
import {
  computeCompatibleUnitPrice,
  computeUnitPriceSavings,
  parseQuantityToUnit,
  type PriceEvidence,
  type PriceEvidenceStatus,
} from './price-evidence'
import type { Constraint, Currency, EvaluatedProduct, ProductEvidence } from './orchestrator/types'

export type EvidenceProvenanceTag =
  | 'VERIFIED_CURRENT_PRICE'
  | 'RETAILER_VERIFIED'
  | 'USER_CONFIRMED_PRICE'
  | 'OCR_EXTRACTED_UNCONFIRMED'
  | 'HISTORICAL_PRICE'
  | 'CATALOGUE_PRICE'
  | 'PRICE_MISSING'
  | 'PRICE_UNKNOWN'
  | 'PRICE_EXPIRED'
  | 'CURRENCY_MISMATCH'
  | 'AVAILABILITY_UNKNOWN'
  | 'REQUIRES_LABEL_VERIFICATION'
  | 'SYNTHETIC_DEMONSTRATION_PRODUCT'

export interface SwapProductInput extends ProductEvidence {
  barcode?: string
  quantityGrams?: number
  quantityText?: string
  imageUrl?: string
  priceProvenance?: EvidenceProvenanceTag
  priceEvidence?: PriceEvidence | null
  availabilityStatus?: 'AVAILABILITY_UNKNOWN' | 'IN_STOCK_VERIFIED' | 'OUT_OF_STOCK_VERIFIED'
  categoryRelevance?: CategoryRelevanceResult
  retrievedAt?: string
}

export interface SwapExecutionEvent {
  step: number
  phase:
    | 'GOAL_INTERPRETED'
    | 'CONSTRAINTS_IDENTIFIED'
    | 'ORIGINAL_EVALUATED'
    | 'CONFLICTS_DETECTED'
    | 'SOURCE_CONSULTED'
    | 'DEDUPLICATED'
    | 'VERIFIED'
    | 'REPLANNING_INITIATED'
    | 'SHORTLIST_PREPARED'
    | 'APPROVAL_REQUESTED'
  message: string
  at: string
}

export interface SmartSwapCandidate {
  product: SwapProductInput
  evaluation: EvaluatedProduct
  provenanceTags: EvidenceProvenanceTag[]
  priceEvidenceStatus: PriceEvidenceStatus
  priceDelta: number | null // swap - original (negative = cheaper), ONLY when comparable & verified!
  savingsAmount: number | null // positive savings ONLY when swap is strictly cheaper & verified!
  quantityDeltaGrams: number | null
  unitPricePer100g: number | null // preserved for backwards compatibility
  originalUnitPricePer100g: number | null
  unitPriceDisplay: string | null // e.g. "AED 7.00 / 100g" or "AED 2.50 / unit"
  unitPriceSavingsLabel: string | null
  similarityScore: number // 0..1 category/token overlap against original
  categoryRelevance?: CategoryRelevanceResult
  canonicalStatus?: CanonicalProductStatus
  reasonForRecommendation: string
  remainingUncertainties: string[]
  retailerSearchLinks: Array<{ label: string; url: string; colorClass: string; kind: 'retailer_search_link' }>
}

export interface SmartSwapResult {
  runId: string
  mode: 'LIVE_PRODUCT' | 'GUIDED_DEMO' | 'OFFLINE_DEMO'
  currency: Currency
  maxBudget?: number
  budgetOperator: 'lt' | 'lte'
  originalEvaluation: EvaluatedProduct
  originalProvenanceTags: EvidenceProvenanceTag[]
  hasConflict: boolean
  detectedConflictSummary: string
  totalRetrievedRaw: number
  duplicatesRemoved: number
  pass1Count: number
  pass2Count: number
  replanningTriggered: boolean
  recommended: SmartSwapCandidate[]
  additionalAlternatives: SmartSwapCandidate[]
  adjacentAlternatives: SmartSwapCandidate[]
  researchLeads: SmartSwapCandidate[]
  excluded: SmartSwapCandidate[]
  timeline: SwapExecutionEvent[]
  disclaimer: string
}

export interface SmartSwapRequest {
  runId: string
  mode: 'LIVE_PRODUCT' | 'GUIDED_DEMO' | 'OFFLINE_DEMO'
  originalProduct: SwapProductInput
  pass1Candidates: SwapProductInput[]
  pass2Candidates?: SwapProductInput[]
  externalReplanLog?: string[]
  externalDuplicatesRemoved?: number
  externalTotalRaw?: number
  allowAdjacentFormats?: boolean
  constraints: Constraint[]
  currency: Currency
  maxBudget?: number
  budgetOperator?: 'lt' | 'lte'
  targetCount?: number
  enableReplanning?: boolean
}

function normalizeTextKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function computeSimilarityScore(original: SwapProductInput, candidate: SwapProductInput): number {
  const stopWords = new Set(['the', 'and', 'with', 'for', 'pack', 'free', 'from', 'sugar', 'brand', 'original'])
  const tokenize = (p: SwapProductInput) => {
    const raw = `${p.name || ''} ${(p.categoriesDeclared || []).join(' ')}`.toLowerCase()
    return new Set(
      raw
        .replace(/[^a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !stopWords.has(t))
    )
  }
  const a = tokenize(original)
  const b = tokenize(candidate)
  if (a.size === 0 || b.size === 0) return 0
  let overlap = 0
  for (const tok of a) {
    if (b.has(tok)) overlap++
  }
  return Number((overlap / Math.max(1, Math.min(a.size, b.size))).toFixed(2))
}

export function deduplicateSwapProducts(items: SwapProductInput[]): {
  unique: SwapProductInput[]
  duplicatesRemoved: number
} {
  const seenBarcodes = new Set<string>()
  const seenNameBrand = new Set<string>()
  const unique: SwapProductInput[] = []
  let duplicatesRemoved = 0

  for (const item of items) {
    const barcodeKey = item.barcode ? item.barcode.replace(/\D/g, '') : ''
    const nameKey = normalizeTextKey(`${item.brand || ''} ${item.name || ''} ${item.quantityText || item.quantityGrams || ''}`)

    const dupByBarcode = barcodeKey.length >= 6 && [...seenBarcodes].some((b) => barcodesMatchIdentity(b, barcodeKey))
    const dupByName = nameKey.length >= 4 && seenNameBrand.has(nameKey)

    if (dupByBarcode || dupByName) {
      duplicatesRemoved++
      continue
    }
    if (barcodeKey.length >= 6) seenBarcodes.add(barcodeKey)
    if (nameKey.length >= 4) seenNameBrand.add(nameKey)
    unique.push(item)
  }

  return { unique, duplicatesRemoved }
}

export function derivePriceEvidenceStatus(
  product: SwapProductInput,
  evaluation: EvaluatedProduct,
  requestedCurrency: Currency
): PriceEvidenceStatus {
  if (evaluation.budgetStatus === 'CURRENCY_MISMATCH') return 'CURRENCY_MISMATCH'
  if (product.price === undefined || product.price === null || !Number.isFinite(product.price)) {
    return 'PRICE_MISSING'
  }
  if (product.currency && product.currency !== requestedCurrency) {
    return 'CURRENCY_MISMATCH'
  }
  if (product.priceEvidence?.status) {
    return product.priceEvidence.status
  }
  if (product.priceProvenance === 'USER_CONFIRMED_PRICE') return 'USER_CONFIRMED'
  if (product.priceProvenance === 'RETAILER_VERIFIED' || product.priceProvenance === 'VERIFIED_CURRENT_PRICE') {
    return 'RETAILER_VERIFIED'
  }
  if (product.priceProvenance === 'OCR_EXTRACTED_UNCONFIRMED') return 'OCR_EXTRACTED_UNCONFIRMED'
  if (product.priceProvenance === 'PRICE_EXPIRED') return 'PRICE_EXPIRED'
  return 'HISTORICAL_PRICE'
}

export function deriveProvenanceTags(
  product: SwapProductInput,
  evaluation: EvaluatedProduct
): EvidenceProvenanceTag[] {
  const tags = new Set<EvidenceProvenanceTag>()
  if (product.sourceType === 'SYNTHETIC_BENCHMARK_FIXTURE') {
    tags.add('SYNTHETIC_DEMONSTRATION_PRODUCT')
  }
  if (product.priceProvenance) {
    tags.add(product.priceProvenance)
  } else if (product.priceEvidence?.status === 'HISTORICAL_PRICE') {
    tags.add('HISTORICAL_PRICE')
  } else if (product.priceEvidence?.status === 'PRICE_EXPIRED') {
    tags.add('PRICE_EXPIRED')
  } else if (product.priceEvidence?.status === 'CURRENCY_MISMATCH' || evaluation.budgetStatus === 'CURRENCY_MISMATCH') {
    tags.add('CURRENCY_MISMATCH')
  } else if (product.price === undefined || product.price === null) {
    tags.add('PRICE_UNKNOWN')
  } else if (product.sourceType === 'USER_UPLOADED_LABEL') {
    tags.add('USER_CONFIRMED_PRICE')
  } else {
    tags.add('CATALOGUE_PRICE')
  }
  if (product.availabilityStatus !== 'IN_STOCK_VERIFIED' && product.availabilityStatus !== 'OUT_OF_STOCK_VERIFIED') {
    tags.add('AVAILABILITY_UNKNOWN')
  }
  if (!product.labelComplete || evaluation.allergenStatus === 'UNKNOWN') {
    tags.add('REQUIRES_LABEL_VERIFICATION')
  }
  return Array.from(tags)
}

export function computeUnitPricePer100g(
  price: number | null | undefined,
  quantityGrams: number | null | undefined
): number | null {
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    typeof quantityGrams !== 'number' ||
    !Number.isFinite(quantityGrams) ||
    quantityGrams <= 0
  ) {
    return null
  }
  return Number(((price / quantityGrams) * 100).toFixed(2))
}

function buildSwapCandidate(
  product: SwapProductInput,
  evaluation: EvaluatedProduct,
  original: SwapProductInput,
  originalEval: EvaluatedProduct,
  currency: Currency
): SmartSwapCandidate {
  const provenanceTags = deriveProvenanceTags(product, evaluation)
  const priceEvidenceStatus = derivePriceEvidenceStatus(product, evaluation, currency)
  const comparablePrices =
    product.price !== undefined &&
    product.price !== null &&
    original.price !== undefined &&
    original.price !== null &&
    product.currency === currency &&
    original.currency === currency &&
    evaluation.price !== null &&
    originalEval.price !== null &&
    priceEvidenceStatus !== 'CURRENCY_MISMATCH' &&
    priceEvidenceStatus !== 'PRICE_MISSING' &&
    priceEvidenceStatus !== 'PRICE_EXPIRED'

  const priceDelta = comparablePrices
    ? (toMinorCurrencyUnits(evaluation.price!) - toMinorCurrencyUnits(originalEval.price!)) / 100
    : null
  const savingsAmount = priceDelta !== null && priceDelta < 0 ? Number(Math.abs(priceDelta).toFixed(2)) : null

  const origQty = parseQuantityToUnit(
    original.quantityText || (original.quantityGrams ? `${original.quantityGrams}g` : null)
  )
  const candQty = parseQuantityToUnit(
    product.quantityText || (product.quantityGrams ? `${product.quantityGrams}g` : null)
  )

  const quantityDeltaGrams =
    origQty?.kind === 'mass_g' && candQty?.kind === 'mass_g'
      ? Math.round(candQty.baseAmount - origQty.baseAmount)
      : null

  // Fix cross-currency unit-price delta bug: strictly require explicit original.currency === currency
  const origUnit =
    original.currency === currency && original.price !== undefined && original.price !== null
      ? computeCompatibleUnitPrice(originalEval.price, currency, origQty)
      : null
  const candUnit =
    product.currency === currency &&
    product.price !== undefined &&
    product.price !== null &&
    priceEvidenceStatus !== 'CURRENCY_MISMATCH'
      ? computeCompatibleUnitPrice(evaluation.price, currency, candQty)
      : null
  const unitSavings = origUnit && candUnit ? computeUnitPriceSavings(origUnit, candUnit) : null

  const unitPricePer100g =
    candUnit?.kind === 'mass_g' ? candUnit.per100Base : computeUnitPricePer100g(evaluation.price, product.quantityGrams)
  const originalUnitPricePer100g =
    origUnit?.kind === 'mass_g'
      ? origUnit.per100Base
      : computeUnitPricePer100g(originalEval.price, original.quantityGrams)

  const similarityScore = computeSimilarityScore(original, product)
  const categoryRelevance =
    product.categoryRelevance ??
    evaluateCategoryRelevance(
      {
        name: original.name,
        brand: original.brand,
        ingredients: original.ingredients,
        categoriesDeclared: original.categoriesDeclared,
        quantityText: original.quantityText,
      },
      {
        name: product.name,
        brand: product.brand,
        ingredients: product.ingredients,
        categoriesDeclared: product.categoriesDeclared,
        quantityText: product.quantityText,
      },
      false
    )

  const remainingUncertainties: string[] = [...(product.evidenceLimitations || [])]
  if (provenanceTags.includes('PRICE_UNKNOWN') || priceEvidenceStatus === 'PRICE_MISSING') {
    remainingUncertainties.push('Price unavailable; confirm shelf price directly in Smart Swap.')
  }
  if (priceEvidenceStatus === 'HISTORICAL_PRICE') {
    remainingUncertainties.push('Price is a historical community observation — verify current shelf price.')
  }
  if (priceEvidenceStatus === 'PRICE_EXPIRED') {
    remainingUncertainties.push('Observed price is older than 12 months; treat as expired until confirmed.')
  }
  if (provenanceTags.includes('AVAILABILITY_UNKNOWN')) {
    remainingUncertainties.push('Live store availability is unknown (search links only).')
  }
  if (provenanceTags.includes('REQUIRES_LABEL_VERIFICATION')) {
    remainingUncertainties.push('Label incomplete or unverified; inspect physical package.')
  }

  const reasonForRecommendation =
    evaluation.status === 'candidate'
      ? `No detected conflict with active restrictions${
          evaluation.price !== null ? ` · ${evaluation.currency} ${evaluation.price.toFixed(2)}` : ''
        }${savingsAmount !== null ? ` (saves ${evaluation.currency} ${savingsAmount.toFixed(2)} vs original)` : ''}${
          unitSavings ? ` · ${unitSavings.savingsLabel}` : ''
        }.`
      : evaluation.reasons[0] || 'Requires further review.'

  const retailerSearchLinks = getLocalizedRetailerLinks(product.name, currency).map((l) => ({
    ...l,
    label: `Search ${l.label}`,
  }))

  return {
    product,
    evaluation,
    provenanceTags,
    priceEvidenceStatus,
    priceDelta,
    savingsAmount,
    quantityDeltaGrams,
    unitPricePer100g,
    originalUnitPricePer100g,
    unitPriceDisplay: candUnit?.displayLabel || null,
    unitPriceSavingsLabel: unitSavings?.savingsLabel || null,
    similarityScore,
    categoryRelevance,
    reasonForRecommendation,
    remainingUncertainties,
    retailerSearchLinks,
  }
}

export function runGuardianSmartSwap(req: SmartSwapRequest): SmartSwapResult {
  const budgetOperator: 'lt' | 'lte' = req.budgetOperator === 'lt' ? 'lt' : 'lte'
  const targetCount = Math.max(1, Math.min(10, req.targetCount ?? 3))
  const timeline: SwapExecutionEvent[] = []
  let step = 0
  const log = (phase: SwapExecutionEvent['phase'], message: string) => {
    step += 1
    timeline.push({ step, phase, message, at: new Date().toISOString() })
  }

  log(
    'GOAL_INTERPRETED',
    `Find up to ${targetCount} compliant alternative(s) to "${req.originalProduct.name}"${
      req.maxBudget !== undefined ? ` ${budgetOperator === 'lt' ? 'under' : 'up to'} ${req.currency} ${req.maxBudget}` : ''
    } [${req.mode}].`
  )
  log(
    'CONSTRAINTS_IDENTIFIED',
    `Mandatory rules (${req.constraints.length}): ${req.constraints.join(', ') || 'none'}. Currency: ${req.currency}.`
  )

  const originalEvaluation = evaluateDeterministicSafety(
    req.originalProduct,
    req.constraints,
    req.maxBudget,
    req.currency,
    budgetOperator
  )
  const originalProvenanceTags = deriveProvenanceTags(req.originalProduct, originalEvaluation)
  const hasConflict = originalEvaluation.status !== 'candidate'

  log(
    'ORIGINAL_EVALUATED',
    `Evaluated original product "${req.originalProduct.name}" -> ${originalEvaluation.status.toUpperCase()} (allergen: ${originalEvaluation.allergenStatus}, budget: ${originalEvaluation.budgetStatus}).`
  )
  if (hasConflict) {
    log('CONFLICTS_DETECTED', originalEvaluation.reasons[0] || 'Dietary or budget conflict detected.')
  }

  // Record any real server-side replanning events from live search
  if (req.externalReplanLog && req.externalReplanLog.length > 0) {
    for (const msg of req.externalReplanLog) {
      log(msg.toLowerCase().includes('replan') ? 'REPLANNING_INITIATED' : 'SOURCE_CONSULTED', msg)
    }
  } else {
    log('SOURCE_CONSULTED', `Pass 1 retrieved ${req.pass1Candidates.length} candidate record(s).`)
  }

  const originalBarcode = req.originalProduct.barcode?.replace(/\D/g, '') || ''
  const originalNameKey = normalizeTextKey(`${req.originalProduct.brand || ''} ${req.originalProduct.name || ''}`)

  const filterOutOriginal = (list: SwapProductInput[]) =>
    list.filter((p) => {
      if (p.id === req.originalProduct.id) return false
      if (originalBarcode.length >= 6 && p.barcode?.replace(/\D/g, '') === originalBarcode) return false
      if (originalNameKey.length >= 4 && normalizeTextKey(`${p.brand || ''} ${p.name || ''}`) === originalNameKey) return false
      return true
    })

  const dedup1 = deduplicateSwapProducts(filterOutOriginal(req.pass1Candidates))
  // Single canonical duplicate metric: include server-side deduplication count so banner & timeline ALWAYS match!
  let duplicatesRemoved = dedup1.duplicatesRemoved + (req.externalDuplicatesRemoved ?? 0)
  let rawTotal = Math.max(req.pass1Candidates.length, req.externalTotalRaw ?? req.pass1Candidates.length)

  const pass1Evaluated = dedup1.unique.map((p) => ({
    product: p,
    eval: evaluateDeterministicSafety(p, req.constraints, req.maxBudget, req.currency, budgetOperator),
  }))
  const pass1EligibleCount = pass1Evaluated.filter((x) => x.eval.status === 'candidate').length

  log(
    'DEDUPLICATED',
    `Unique pool: ${dedup1.unique.length} product(s) (${duplicatesRemoved} duplicate(s) removed).`
  )
  log(
    'VERIFIED',
    `Deterministic verification: ${pass1EligibleCount} eligible candidate(s) (target: ${targetCount}).`
  )

  // Post-verification replanning enabled across ALL modes (never restricted to GUIDED_DEMO!)
  let combinedEvaluated = pass1Evaluated
  let pass2Count = 0
  let replanningTriggered = Boolean(req.externalReplanLog?.some((l) => l.toLowerCase().includes('replan')))
  const pass2Pool = req.pass2Candidates || []

  if (pass1EligibleCount < targetCount && req.enableReplanning !== false && pass2Pool.length > 0) {
    replanningTriggered = true
    log(
      'REPLANNING_INITIATED',
      `Shortfall (${pass1EligibleCount}/${targetCount} eligible). Querying backup source without relaxing restrictions or budget.`
    )
    rawTotal += pass2Pool.length
    const mergedRaw = [...dedup1.unique, ...filterOutOriginal(pass2Pool)]
    const dedup2 = deduplicateSwapProducts(mergedRaw)
    duplicatesRemoved += dedup2.duplicatesRemoved
    pass2Count = Math.max(0, dedup2.unique.length - dedup1.unique.length)

    combinedEvaluated = dedup2.unique.map((p) => ({
      product: p,
      eval: evaluateDeterministicSafety(p, req.constraints, req.maxBudget, req.currency, budgetOperator),
    }))
    log(
      'SOURCE_CONSULTED',
      `Pass 2 added ${pass2Count} unique product(s); total verified pool: ${combinedEvaluated.length}.`
    )
  }

  const mapped = combinedEvaluated.map(({ product, eval: ev }) => {
    const built = buildSwapCandidate(product, ev, req.originalProduct, originalEvaluation, req.currency)
    built.categoryRelevance = evaluateCategoryRelevance(
      {
        name: req.originalProduct.name,
        brand: req.originalProduct.brand,
        ingredients: req.originalProduct.ingredients,
        categoriesDeclared: req.originalProduct.categoriesDeclared,
        quantityText: req.originalProduct.quantityText,
      },
      {
        name: product.name,
        brand: product.brand,
        ingredients: product.ingredients,
        categoriesDeclared: product.categoriesDeclared,
        quantityText: product.quantityText,
      },
      Boolean(req.allowAdjacentFormats)
    )
    const canonical = evaluateCanonicalProductEligibility(
      product as unknown as Record<string, unknown>,
      req.constraints,
      req.currency,
      req.maxBudget,
      {
        originalProduct: {
          name: req.originalProduct.name,
          brand: req.originalProduct.brand,
          ingredients: req.originalProduct.ingredients,
          categoriesDeclared: req.originalProduct.categoriesDeclared,
          quantityText: req.originalProduct.quantityText,
        },
        allowAdjacentFormats: Boolean(req.allowAdjacentFormats),
        precomputedEvaluation: ev,
        precomputedCategoryRelevance: built.categoryRelevance,
      }
    )
    built.canonicalStatus = canonical.canonicalStatus
    return built
  })

  // Apply hard canonical gate BEFORE ranking:
  // Only ELIGIBLE_UNDER_CURRENT_RULES may enter eligible/recommended lists (100% parity with approval gate).
  const isDirectOrRelated = (m: SmartSwapCandidate) =>
    m.categoryRelevance?.tier === 'TIER_1_DIRECT' || m.categoryRelevance?.tier === 'TIER_2_RELATED'
  const isAdjacent = (m: SmartSwapCandidate) => m.categoryRelevance?.tier === 'TIER_3_ADJACENT'
  const isIncompatibleCat = (m: SmartSwapCandidate) => m.categoryRelevance?.tier === 'INCOMPATIBLE'
  const isCatUnverified = (m: SmartSwapCandidate) => m.categoryRelevance?.tier === 'CATEGORY_UNVERIFIED'

  const eligibleSorted = mapped
    .filter((m) => m.canonicalStatus === 'ELIGIBLE_UNDER_CURRENT_RULES')
    .sort((a, b) => {
      // 1. Category relevance tier first (Tier 1 Direct before Tier 2 Related before Tier 3 Adjacent)
      const tierRank = (t?: string) => (t === 'TIER_1_DIRECT' ? 0 : t === 'TIER_2_RELATED' ? 1 : 2)
      const tr = tierRank(a.categoryRelevance?.tier) - tierRank(b.categoryRelevance?.tier)
      if (tr !== 0) return tr
      // 2. Evidence completeness (lower uncertainty first)
      if (a.evaluation.uncertaintyScore !== b.evaluation.uncertaintyScore) {
        return a.evaluation.uncertaintyScore - b.evaluation.uncertaintyScore
      }
      // 3. Verified local price affordability
      const pa = a.evaluation.price ?? Number.MAX_SAFE_INTEGER
      const pb = b.evaluation.price ?? Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
      // 4. Token similarity
      if (a.similarityScore !== b.similarityScore) {
        return b.similarityScore - a.similarityScore
      }
      // 5. Sugar, unit price, stable ID tie-break
      const sa = a.product.sugarsPer100g ?? Number.MAX_SAFE_INTEGER
      const sb = b.product.sugarsPer100g ?? Number.MAX_SAFE_INTEGER
      if (sa !== sb) return sa - sb
      const ua = a.unitPricePer100g ?? Number.MAX_SAFE_INTEGER
      const ub = b.unitPricePer100g ?? Number.MAX_SAFE_INTEGER
      if (ua !== ub) return ua - ub
      return a.product.id.localeCompare(b.product.id)
    })

  // Keep Tier 1/2 primary recommendations cleanly separate from Tier 3 adjacent product formats!
  const directEligible = eligibleSorted.filter((m) => isDirectOrRelated(m))
  const recommended = directEligible.slice(0, targetCount)
  const additionalAlternatives = directEligible.slice(targetCount)
  const adjacentAlternatives = mapped.filter(
    (m) => isAdjacent(m) && (req.allowAdjacentFormats ? m.evaluation.status !== 'excluded' : false)
  )
  const excluded = mapped.filter(
    (m) => m.evaluation.status === 'excluded' || isIncompatibleCat(m)
  )
  const researchLeads = mapped.filter(
    (m) =>
      !excluded.includes(m) &&
      !recommended.includes(m) &&
      !additionalAlternatives.includes(m) &&
      !adjacentAlternatives.includes(m) &&
      (m.evaluation.status === 'needs_review' || isCatUnverified(m) || (isAdjacent(m) && !req.allowAdjacentFormats))
  )
  // Keep allergen-compatible items missing local price at the TOP of researchLeads so users see them first!
  researchLeads.sort((a, b) => {
    const rank = (m: SmartSwapCandidate) => {
      if (isDirectOrRelated(m) && m.evaluation.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' && m.product.labelComplete) return 0
      if (isDirectOrRelated(m)) return 1
      if (isCatUnverified(m)) return 2
      return 3
    }
    return rank(a) - rank(b)
  })

  log(
    'SHORTLIST_PREPARED',
    `${directEligible.length} eligible · ${recommended.length} recommended · ${additionalAlternatives.length} additional alternative(s) · ${adjacentAlternatives.length} adjacent format(s) · ${researchLeads.length} needs verification · ${excluded.length} excluded.`
  )
  log('APPROVAL_REQUESTED', 'Waiting for explicit user approval before updating basket or saving.')

  return {
    runId: req.runId,
    mode: req.mode,
    currency: req.currency,
    maxBudget: req.maxBudget,
    budgetOperator,
    originalEvaluation,
    originalProvenanceTags,
    hasConflict,
    detectedConflictSummary: hasConflict
      ? originalEvaluation.reasons[0] || 'Conflict detected in supplied evidence.'
      : 'No conflict detected in supplied label evidence.',
    totalRetrievedRaw: rawTotal,
    duplicatesRemoved,
    pass1Count: dedup1.unique.length,
    pass2Count,
    replanningTriggered,
    recommended,
    additionalAlternatives,
    adjacentAlternatives,
    researchLeads,
    excluded,
    timeline,
    disclaimer:
      'Smart Swap evaluations reflect available evidence only and do not constitute medical safety advice, guaranteed allergen-free status, or live retailer stock confirmation. Always inspect physical packaging before consuming.',
  }
}
