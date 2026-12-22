/**
 * ScanSafe Guardian AI 2.2.2 — Autonomous Smart Basket Optimizer
 *
 * Constrained household basket optimization using integer minor currency units.
 * Priority order:
 *   1. Mandatory family & dietary restrictions (fail-closed deterministic verifier)
 *   2. Verified evidence completeness & matching currency
 *   3. Total basket budget (NEVER exceeded; respects strict `<` or inclusive `<=`)
 *   4. Per-item budget (when specified) & required item coverage
 *   5. Distinct item count (up to targetItemCount)
 *   6. Optional nutrition preference (lower added sugar when opted in)
 *   7. Category diversity & cost efficiency
 *
 * Uses bounded exact branch-and-bound / subset search when candidate pool <= 16
 * (`EXACT_BOUNDED_SEARCH`, provably optimal over the stated lexicographic objective),
 * falling back to deterministic diversity-first greedy for larger pools (`GREEDY_FALLBACK`).
 */

import {
  evaluateDeterministicSafety,
  combineSafetyAndGoalStatus,
  toMinorCurrencyUnits,
} from './orchestrator/verifier'
import type { Constraint, Currency, ProductEvidence, EvaluatedProduct } from './orchestrator/types'

export const EXACT_SEARCH_MAX_CANDIDATES = 16

export interface BasketMemberProfile {
  id: string
  name: string
  constraints: Constraint[]
  preferLowSugar?: boolean
  preferLowSodium?: boolean
}

export interface BasketOptimizationRequest {
  products: ProductEvidence[]
  members: BasketMemberProfile[]
  totalBudget: number
  perItemBudget?: number
  budgetOperator?: 'lt' | 'lte'
  currency: Currency
  targetItemCount?: number
  preferLowSugar?: boolean
  excludedIds?: string[]
  excludedIngredients?: string[]
  requiredProductIds?: string[]
  itemQuantities?: Record<string, number>
}

export interface BasketMemberVerdict {
  memberId: string
  memberName: string
  status: 'candidate' | 'excluded' | 'needs_review'
  reasons: string[]
}

export interface BasketItemEvaluation {
  product: ProductEvidence
  overallStatus: 'candidate' | 'excluded' | 'needs_review'
  evaluation: EvaluatedProduct
  memberVerdicts: BasketMemberVerdict[]
  quantity: number
  unitPriceMinor: number | null
  lineTotalMinor: number | null
  priceMinor: number | null
  sugarScore: number
  isRequired: boolean
}

export interface SelectedBasketItem {
  productId: string
  name: string
  brand?: string
  category?: string
  price: number
  currency: Currency
  quantity: number
  lineTotal: number
  sugarsPer100g?: number
  evidenceSource: string
  sourceType: string
  isRequired?: boolean
}

export interface SmartBasketResult {
  feasible: boolean
  currency: Currency
  totalBudget: number
  totalSpent: number
  remainingBudget: number
  budgetOperator: 'lt' | 'lte'
  optimizationMethod: 'EXACT_BOUNDED_SEARCH' | 'GREEDY_FALLBACK'
  isOptimalForConstraints: boolean
  unmetRequiredIds: string[]
  selected: SelectedBasketItem[]
  excluded: BasketItemEvaluation[]
  needsReview: BasketItemEvaluation[]
  unselectedCandidates: BasketItemEvaluation[]
  alternatives: BasketItemEvaluation[]
  householdConstraints: Constraint[]
  explanation: string
  suggestedChanges: string[]
}

export function getLocalizedRetailerLinks(
  productName: string,
  currency: Currency
): Array<{ label: string; url: string; colorClass: string; kind: 'retailer_search_link' }> {
  const q = encodeURIComponent(productName)
  if (currency === 'AED') {
    return [
      { label: 'Carrefour UAE', url: `https://www.carrefouruae.com/mafuae/en/search?keyword=${q}`, colorClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30', kind: 'retailer_search_link' },
      { label: 'Lulu UAE', url: `https://www.luluhypermarket.com/en-ae/search/?text=${q}`, colorClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', kind: 'retailer_search_link' },
      { label: 'Noon UAE', url: `https://www.noon.com/uae-en/search/?q=${q}`, colorClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30', kind: 'retailer_search_link' },
      { label: 'Amazon.ae', url: `https://www.amazon.ae/s?k=${q}`, colorClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30', kind: 'retailer_search_link' },
    ]
  }
  if (currency === 'USD') {
    return [
      { label: 'Amazon.com', url: `https://www.amazon.com/s?k=${q}`, colorClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30', kind: 'retailer_search_link' },
      { label: 'Whole Foods', url: `https://www.wholefoodsmarket.com/search?text=${q}`, colorClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', kind: 'retailer_search_link' },
      { label: 'Target', url: `https://www.target.com/s?searchTerm=${q}`, colorClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30', kind: 'retailer_search_link' },
    ]
  }
  if (currency === 'GBP') {
    return [
      { label: 'Tesco', url: `https://www.tesco.com/groceries/en-GB/search?query=${q}`, colorClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30', kind: 'retailer_search_link' },
      { label: 'Sainsbury’s', url: `https://www.sainsburys.co.uk/gol-ui/SearchResults/${q}`, colorClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30', kind: 'retailer_search_link' },
      { label: 'Amazon.co.uk', url: `https://www.amazon.co.uk/s?k=${q}`, colorClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30', kind: 'retailer_search_link' },
    ]
  }
  return [
    { label: 'Blinkit', url: `https://blinkit.com/s/?q=${q}`, colorClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30', kind: 'retailer_search_link' },
    { label: 'Zepto', url: `https://www.zeptonow.com/search?query=${q}`, colorClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30', kind: 'retailer_search_link' },
    { label: 'BigBasket', url: `https://www.bigbasket.com/ps/?q=${q}`, colorClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', kind: 'retailer_search_link' },
    { label: 'Amazon.in', url: `https://www.amazon.in/s?k=${q}`, colorClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30', kind: 'retailer_search_link' },
  ]
}

interface SearchScore {
  requiredCount: number
  itemCount: number
  diversityCount: number
  totalSugar: number
  spentMinor: number
  tieKey: string
}

function isBetterScore(a: SearchScore, b: SearchScore, preferLowSugar: boolean): boolean {
  if (a.requiredCount !== b.requiredCount) return a.requiredCount > b.requiredCount
  if (a.itemCount !== b.itemCount) return a.itemCount > b.itemCount
  if (preferLowSugar && Math.abs(a.totalSugar - b.totalSugar) > 1e-6) return a.totalSugar < b.totalSugar
  if (a.diversityCount !== b.diversityCount) return a.diversityCount > b.diversityCount
  if (a.spentMinor !== b.spentMinor) return a.spentMinor < b.spentMinor
  return a.tieKey < b.tieKey
}

function categoryKey(item: BasketItemEvaluation): string {
  return item.product.categoriesDeclared?.[0] || item.product.name.split(' ')[0].toLowerCase()
}

export function optimizeSmartBasket(req: BasketOptimizationRequest): SmartBasketResult {
  if (!Number.isFinite(req.totalBudget) || req.totalBudget <= 0) {
    throw new Error('Smart Basket totalBudget must be a positive finite number.')
  }
  const budgetOperator: 'lt' | 'lte' = req.budgetOperator === 'lt' ? 'lt' : 'lte'
  const totalBudgetMinor = toMinorCurrencyUnits(req.totalBudget)
  const fitsBudget = (minor: number) =>
    budgetOperator === 'lt' ? minor < totalBudgetMinor : minor <= totalBudgetMinor

  const householdConstraints = Array.from(
    new Set(req.members.flatMap((m) => m.constraints))
  )
  const excludedSet = new Set(req.excludedIds || [])
  const requiredSet = new Set(req.requiredProductIds || [])
  const customAvoidTokens = (req.excludedIngredients || [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const preferLowSugar = Boolean(
    req.preferLowSugar || req.members.some((m) => m.preferLowSugar)
  )

  const candidates: BasketItemEvaluation[] = []
  const excluded: BasketItemEvaluation[] = []
  const needsReview: BasketItemEvaluation[] = []

  for (const product of req.products) {
    const rawQty = req.itemQuantities?.[product.id] ?? 1
    const quantity = Number.isInteger(rawQty) && rawQty > 0 ? Math.min(rawQty, 20) : 1
    const isRequired = requiredSet.has(product.id)

    if (excludedSet.has(product.id)) {
      const baseEval = evaluateDeterministicSafety(product, householdConstraints, req.perItemBudget, req.currency, budgetOperator)
      excluded.push({
        product,
        overallStatus: 'excluded',
        evaluation: {
          ...baseEval,
          status: 'excluded',
          reasons: [...baseEval.reasons, 'Excluded by user request (replacement/removal).'],
        },
        memberVerdicts: [],
        quantity,
        unitPriceMinor: baseEval.price !== null ? toMinorCurrencyUnits(baseEval.price) : null,
        lineTotalMinor: null,
        priceMinor: baseEval.price !== null ? toMinorCurrencyUnits(baseEval.price) : null,
        sugarScore: 0,
        isRequired,
      })
      continue
    }

    const ingLower = `${product.ingredients} ${product.allergenStatement}`.toLowerCase()
    const customHit = customAvoidTokens.find((tok) => ingLower.includes(tok))

    const effectivePerItem = req.perItemBudget ?? req.totalBudget
    const combinedEval = evaluateDeterministicSafety(
      product,
      householdConstraints,
      effectivePerItem,
      req.currency,
      budgetOperator
    )

    const memberVerdicts: BasketMemberVerdict[] = req.members.map((member) => {
      const mEval = evaluateDeterministicSafety(
        product,
        member.constraints,
        effectivePerItem,
        req.currency,
        budgetOperator
      )
      return {
        memberId: member.id,
        memberName: member.name,
        status: mEval.status,
        reasons: mEval.reasons,
      }
    })

    if (customHit) {
      combinedEval.status = 'excluded'
      combinedEval.reasons.push(`Excluded (CUSTOM AVOID): Contains user-excluded ingredient "${customHit}".`)
    }

    const overallStatus = customHit
      ? 'excluded'
      : combineSafetyAndGoalStatus(combinedEval, undefined, false, effectivePerItem)

    const unitPriceMinor =
      combinedEval.budgetStatus === 'WITHIN_BUDGET' && combinedEval.price !== null
        ? toMinorCurrencyUnits(combinedEval.price)
        : null
    const lineTotalMinor = unitPriceMinor !== null ? unitPriceMinor * quantity : null

    const sugarVal = product.sugarsPer100g
    const sugarScore =
      preferLowSugar && typeof sugarVal === 'number' && Number.isFinite(sugarVal)
        ? sugarVal
        : 50

    const entry: BasketItemEvaluation = {
      product,
      overallStatus,
      evaluation: combinedEval,
      memberVerdicts,
      quantity,
      unitPriceMinor,
      lineTotalMinor,
      priceMinor: lineTotalMinor,
      sugarScore,
      isRequired,
    }

    if (overallStatus === 'excluded') excluded.push(entry)
    else if (overallStatus === 'needs_review') needsReview.push(entry)
    else if (lineTotalMinor === null || !fitsBudget(lineTotalMinor)) {
      if (lineTotalMinor === null) {
        needsReview.push({ ...entry, overallStatus: 'needs_review' })
      } else {
        excluded.push({
          ...entry,
          overallStatus: 'excluded',
          evaluation: {
            ...combinedEval,
            status: 'excluded',
            budgetStatus: 'OVER_BUDGET',
            reasons: [
              ...combinedEval.reasons,
              `Line total (${quantity} × ${(unitPriceMinor! / 100).toFixed(2)} = ${(lineTotalMinor / 100).toFixed(2)} ${req.currency}) exceeds total basket budget (${req.totalBudget} ${req.currency}).`,
            ],
          },
        })
      }
    } else candidates.push(entry)
  }

  // Deterministic base ranking for tie-breaking & greedy fallback
  const rankedCandidates = [...candidates].sort((a, b) => {
    if (a.isRequired !== b.isRequired) return a.isRequired ? -1 : 1
    if (preferLowSugar && a.sugarScore !== b.sugarScore) return a.sugarScore - b.sugarScore
    if (a.evaluation.uncertaintyScore !== b.evaluation.uncertaintyScore) {
      return a.evaluation.uncertaintyScore - b.evaluation.uncertaintyScore
    }
    if ((a.lineTotalMinor ?? Number.MAX_SAFE_INTEGER) !== (b.lineTotalMinor ?? Number.MAX_SAFE_INTEGER)) {
      return (a.lineTotalMinor ?? Number.MAX_SAFE_INTEGER) - (b.lineTotalMinor ?? Number.MAX_SAFE_INTEGER)
    }
    return a.product.id.localeCompare(b.product.id)
  })

  const targetCount = Math.min(
    rankedCandidates.length,
    req.targetItemCount !== undefined ? Math.max(0, req.targetItemCount) : rankedCandidates.length
  )

  let selectedEntries: BasketItemEvaluation[] = []
  let optimizationMethod: 'EXACT_BOUNDED_SEARCH' | 'GREEDY_FALLBACK' = 'GREEDY_FALLBACK'
  let isOptimalForConstraints = false

  if (rankedCandidates.length <= EXACT_SEARCH_MAX_CANDIDATES) {
    optimizationMethod = 'EXACT_BOUNDED_SEARCH'
    isOptimalForConstraints = true

    let bestMask: number[] = []
    let bestScore: SearchScore = {
      requiredCount: -1,
      itemCount: -1,
      diversityCount: -1,
      totalSugar: Number.POSITIVE_INFINITY,
      spentMinor: Number.POSITIVE_INFINITY,
      tieKey: '\uffff',
    }

    const totalReqRemaining = new Array<number>(rankedCandidates.length + 1).fill(0)
    for (let i = rankedCandidates.length - 1; i >= 0; i--) {
      totalReqRemaining[i] = totalReqRemaining[i + 1] + (rankedCandidates[i].isRequired ? 1 : 0)
    }

    const chosenIdx: number[] = []

    const dfs = (
      idx: number,
      spent: number,
      reqCnt: number,
      totalSugar: number,
      cats: Map<string, number>
    ) => {
      // Upper-bound pruning: even taking every remaining required item cannot beat bestScore.requiredCount
      if (reqCnt + totalReqRemaining[idx] < bestScore.requiredCount) return
      // Upper-bound pruning: cannot beat bestScore.itemCount if required tied
      const remSlots = Math.min(targetCount - chosenIdx.length, rankedCandidates.length - idx)
      if (reqCnt + totalReqRemaining[idx] === bestScore.requiredCount && chosenIdx.length + remSlots < bestScore.itemCount) {
        return
      }

      if (idx === rankedCandidates.length || chosenIdx.length === targetCount) {
        const sc: SearchScore = {
          requiredCount: reqCnt,
          itemCount: chosenIdx.length,
          diversityCount: cats.size,
          totalSugar,
          spentMinor: spent,
          tieKey: chosenIdx.map((i) => rankedCandidates[i].product.id).sort().join('|'),
        }
        if (isBetterScore(sc, bestScore, preferLowSugar)) {
          bestScore = sc
          bestMask = [...chosenIdx]
        }
        return
      }

      const item = rankedCandidates[idx]
      const cost = item.lineTotalMinor!
      // Branch 1: take item if within budget
      if (fitsBudget(spent + cost)) {
        const cat = categoryKey(item)
        cats.set(cat, (cats.get(cat) ?? 0) + 1)
        chosenIdx.push(idx)
        dfs(
          idx + 1,
          spent + cost,
          reqCnt + (item.isRequired ? 1 : 0),
          totalSugar + item.sugarScore * item.quantity,
          cats
        )
        chosenIdx.pop()
        const prev = cats.get(cat)! - 1
        if (prev <= 0) cats.delete(cat)
        else cats.set(cat, prev)
      }
      // Branch 2: skip item
      dfs(idx + 1, spent, reqCnt, totalSugar, cats)
    }

    dfs(0, 0, 0, 0, new Map())
    selectedEntries = bestMask.map((i) => rankedCandidates[i])
  } else {
    // Deterministic diversity-first greedy fallback for large catalogues (> 16 candidates)
    const usedCategories = new Set<string>()
    let spentMinor = 0
    const leftover: BasketItemEvaluation[] = []

    for (const item of rankedCandidates) {
      if (selectedEntries.length >= targetCount) {
        leftover.push(item)
        continue
      }
      const cat = categoryKey(item)
      const cost = item.lineTotalMinor!
      if ((item.isRequired || !usedCategories.has(cat)) && fitsBudget(spentMinor + cost)) {
        selectedEntries.push(item)
        usedCategories.add(cat)
        spentMinor += cost
      } else {
        leftover.push(item)
      }
    }
    if (selectedEntries.length < targetCount) {
      for (const item of leftover) {
        const cost = item.lineTotalMinor!
        if (selectedEntries.length < targetCount && fitsBudget(spentMinor + cost)) {
          selectedEntries.push(item)
          spentMinor += cost
        }
      }
    }
  }

  const selectedIds = new Set(selectedEntries.map((e) => e.product.id))
  const unselectedCandidates = rankedCandidates.filter((e) => !selectedIds.has(e.product.id))
  const spentMinor = selectedEntries.reduce((acc, e) => acc + (e.lineTotalMinor ?? 0), 0)
  const unmetRequiredIds = Array.from(requiredSet).filter((id) => !selectedIds.has(id))

  const selected: SelectedBasketItem[] = selectedEntries.map((e) => {
    const unitPrice = e.unitPriceMinor! / 100
    const lineTotal = e.lineTotalMinor! / 100
    return {
      productId: e.product.id,
      name: e.product.name,
      brand: e.product.brand,
      category: e.product.categoriesDeclared?.[0],
      price: unitPrice,
      currency: req.currency,
      quantity: e.quantity,
      lineTotal,
      sugarsPer100g: e.product.sugarsPer100g,
      evidenceSource: e.product.evidenceSource,
      sourceType: e.product.sourceType,
      isRequired: e.isRequired,
    }
  })

  const totalSpent = spentMinor / 100
  const remainingBudget = (totalBudgetMinor - spentMinor) / 100
  const feasible = selected.length > 0 && fitsBudget(spentMinor) && unmetRequiredIds.length === 0

  const suggestedChanges: string[] = []
  if (unmetRequiredIds.length > 0) {
    suggestedChanges.push(
      `Required item(s) could not be included within restrictions and budget: ${unmetRequiredIds.join(', ')}.`
    )
  }
  if (!feasible) {
    if (needsReview.length > 0) {
      suggestedChanges.push(
        `Verify missing label, price, or currency details on ${needsReview.length} item(s) currently held in Needs Review.`
      )
    }
    const overBudgetItems = excluded.filter((e) => e.evaluation.budgetStatus === 'OVER_BUDGET')
    if (overBudgetItems.length > 0) {
      const cheapest = Math.min(...overBudgetItems.map((e) => e.evaluation.price ?? Infinity))
      if (Number.isFinite(cheapest)) {
        suggestedChanges.push(
          `Increase total budget to at least ${cheapest} ${req.currency} to unlock ${overBudgetItems.length} otherwise compliant item(s).`
        )
      }
    }
  } else if (selected.length < (req.targetItemCount ?? 0)) {
    suggestedChanges.push(
      `Only ${selected.length} of ${req.targetItemCount} requested items fit both restrictions and the ${budgetOperator === 'lt' ? 'under' : 'up to'} ${req.totalBudget} ${req.currency} budget.`
    )
  }

  const limitLabel = budgetOperator === 'lt' ? `under ${req.totalBudget}` : `up to ${req.totalBudget}`
  const explanation = feasible
    ? `Selected ${selected.length} compliant item(s) via ${optimizationMethod === 'EXACT_BOUNDED_SEARCH' ? 'exact bounded search' : 'greedy fallback'} totaling ${totalSpent.toFixed(2)} ${req.currency} (${remainingBudget.toFixed(2)} ${req.currency} remaining of ${limitLabel} ${req.currency}). Excluded ${excluded.length}; held ${needsReview.length} for review.`
    : unmetRequiredIds.length > 0
    ? `Basket incomplete: required item(s) (${unmetRequiredIds.join(', ')}) could not be satisfied within mandatory restrictions and ${limitLabel} ${req.currency}.`
    : `No compliant basket could be assembled ${limitLabel} ${req.currency} without violating mandatory household restrictions. Excluded ${excluded.length}; held ${needsReview.length} for review.`

  return {
    feasible,
    currency: req.currency,
    totalBudget: req.totalBudget,
    totalSpent,
    remainingBudget,
    budgetOperator,
    optimizationMethod,
    isOptimalForConstraints,
    unmetRequiredIds,
    selected,
    excluded,
    needsReview,
    unselectedCandidates,
    alternatives: unselectedCandidates.slice(0, 4),
    householdConstraints,
    explanation,
    suggestedChanges,
  }
}
