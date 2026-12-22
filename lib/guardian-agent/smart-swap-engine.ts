/**
 * ScanSafe Guardian AI 2.3.0 — Flagship Guardian Smart Swap Engine
 *
 * Pure, deterministic, platform-independent engine powering Scan-to-Smart-Swap:
 *   Original Product -> Conflict Detection -> Deduplication -> Independent
 *   Verification -> Post-Verification Replanning -> Top-N Ranking ->
 *   Separated Alternatives / Research Leads / Exclusions -> Comparable Deltas
 *
 * Never relaxes mandatory restrictions or budget.
 * Never fabricates prices, savings, certifications, or live retailer stock.
 */

import { evaluateDeterministicSafety, toMinorCurrencyUnits } from './orchestrator/verifier'
import { getLocalizedRetailerLinks } from './basket-optimizer'
import type { Constraint, Currency, EvaluatedProduct, ProductEvidence } from './orchestrator/types'

export type EvidenceProvenanceTag =
  | 'VERIFIED_CURRENT_PRICE'
  | 'USER_CONFIRMED_PRICE'
  | 'CATALOGUE_PRICE'
  | 'PRICE_UNKNOWN'
  | 'AVAILABILITY_UNKNOWN'
  | 'REQUIRES_LABEL_VERIFICATION'
  | 'SYNTHETIC_DEMONSTRATION_PRODUCT'

export interface SwapProductInput extends ProductEvidence {
  barcode?: string
  quantityGrams?: number
  imageUrl?: string
  priceProvenance?: EvidenceProvenanceTag
  availabilityStatus?: 'AVAILABILITY_UNKNOWN' | 'IN_STOCK_VERIFIED' | 'OUT_OF_STOCK_VERIFIED'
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
  priceDelta: number | null // swap - original (negative = cheaper), ONLY when comparable & verified!
  savingsAmount: number | null // positive savings ONLY when swap is strictly cheaper & verified!
  quantityDeltaGrams: number | null
  unitPricePer100g: number | null
  originalUnitPricePer100g: number | null
  reasonForRecommendation: string
  remainingUncertainties: string[]
  retailerSearchLinks: Array<{ label: string; url: string; colorClass: string; kind: 'retailer_search_link' }>
}

export interface SmartSwapResult {
  runId: string
  mode: 'LIVE_PRODUCT' | 'GUIDED_DEMO'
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
  researchLeads: SmartSwapCandidate[]
  excluded: SmartSwapCandidate[]
  timeline: SwapExecutionEvent[]
  disclaimer: string
}

export interface SmartSwapRequest {
  runId: string
  mode: 'LIVE_PRODUCT' | 'GUIDED_DEMO'
  originalProduct: SwapProductInput
  pass1Candidates: SwapProductInput[]
  pass2Candidates?: SwapProductInput[]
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
    const nameKey = normalizeTextKey(`${item.brand || ''} ${item.name || ''}`)

    const dupByBarcode = barcodeKey.length >= 6 && seenBarcodes.has(barcodeKey)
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
  const comparablePrices =
    evaluation.price !== null &&
    originalEval.price !== null &&
    evaluation.currency === originalEval.currency &&
    evaluation.currency === currency

  const priceDelta = comparablePrices
    ? (toMinorCurrencyUnits(evaluation.price!) - toMinorCurrencyUnits(originalEval.price!)) / 100
    : null
  const savingsAmount = priceDelta !== null && priceDelta < 0 ? Number(Math.abs(priceDelta).toFixed(2)) : null

  const quantityDeltaGrams =
    typeof product.quantityGrams === 'number' &&
    product.quantityGrams > 0 &&
    typeof original.quantityGrams === 'number' &&
    original.quantityGrams > 0
      ? product.quantityGrams - original.quantityGrams
      : null

  const unitPricePer100g =
    evaluation.currency === currency
      ? computeUnitPricePer100g(evaluation.price, product.quantityGrams)
      : null
  const originalUnitPricePer100g =
    originalEval.currency === currency
      ? computeUnitPricePer100g(originalEval.price, original.quantityGrams)
      : null

  const remainingUncertainties: string[] = [...(product.evidenceLimitations || [])]
  if (provenanceTags.includes('PRICE_UNKNOWN')) {
    remainingUncertainties.push('Price unavailable; confirm shelf price before purchase.')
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
        }${savingsAmount !== null ? ` (saves ${evaluation.currency} ${savingsAmount.toFixed(2)} vs original)` : ''}.`
      : evaluation.reasons[0] || 'Requires further review.'

  const retailerSearchLinks = getLocalizedRetailerLinks(product.name, currency).map((l) => ({
    ...l,
    label: `Search ${l.label}`,
  }))

  return {
    product,
    evaluation,
    provenanceTags,
    priceDelta,
    savingsAmount,
    quantityDeltaGrams,
    unitPricePer100g,
    originalUnitPricePer100g,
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
    }.`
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

  // Pass 1: Deduplicate & verify
  log('SOURCE_CONSULTED', `Pass 1 retrieved ${req.pass1Candidates.length} candidate record(s).`)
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
  let duplicatesRemoved = dedup1.duplicatesRemoved
  let rawTotal = req.pass1Candidates.length

  const pass1Evaluated = dedup1.unique.map((p) => ({
    product: p,
    eval: evaluateDeterministicSafety(p, req.constraints, req.maxBudget, req.currency, budgetOperator),
  }))
  const pass1EligibleCount = pass1Evaluated.filter((x) => x.eval.status === 'candidate').length

  log(
    'DEDUPLICATED',
    `Pass 1 unique products: ${dedup1.unique.length} (${dedup1.duplicatesRemoved} duplicate(s) removed).`
  )
  log(
    'VERIFIED',
    `Pass 1 deterministic check: ${pass1EligibleCount} eligible candidate(s) (target: ${targetCount}).`
  )

  // Post-verification replanning (never relaxes rules or budget!)
  let combinedEvaluated = pass1Evaluated
  let pass2Count = 0
  let replanningTriggered = false
  const pass2Pool = req.pass2Candidates || []

  if (pass1EligibleCount < targetCount && req.enableReplanning !== false && pass2Pool.length > 0) {
    replanningTriggered = true
    log(
      'REPLANNING_INITIATED',
      `Shortfall (${pass1EligibleCount}/${targetCount} eligible). Querying Pass 2 backup source without relaxing restrictions or budget.`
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

  const mapped = combinedEvaluated.map(({ product, eval: ev }) =>
    buildSwapCandidate(product, ev, req.originalProduct, originalEvaluation, req.currency)
  )

  // Deterministic ranking: lowest verified price -> lowest uncertainty -> stable ID
  const eligibleSorted = mapped
    .filter((m) => m.evaluation.status === 'candidate')
    .sort((a, b) => {
      const pa = a.evaluation.price ?? Number.MAX_SAFE_INTEGER
      const pb = b.evaluation.price ?? Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
      if (a.evaluation.uncertaintyScore !== b.evaluation.uncertaintyScore) {
        return a.evaluation.uncertaintyScore - b.evaluation.uncertaintyScore
      }
      return a.product.id.localeCompare(b.product.id)
    })

  const recommended = eligibleSorted.slice(0, targetCount)
  const additionalAlternatives = eligibleSorted.slice(targetCount)
  const researchLeads = mapped.filter((m) => m.evaluation.status === 'needs_review')
  const excluded = mapped.filter((m) => m.evaluation.status === 'excluded')

  log(
    'SHORTLIST_PREPARED',
    `${eligibleSorted.length} eligible found · ${recommended.length} recommended · ${additionalAlternatives.length} additional alternative(s) · ${researchLeads.length} research lead(s) · ${excluded.length} excluded.`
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
    researchLeads,
    excluded,
    timeline,
    disclaimer:
      'Smart Swap evaluations reflect available evidence only and do not constitute medical safety advice, guaranteed allergen-free status, or live retailer stock confirmation. Always inspect physical packaging before consuming.',
  }
}
