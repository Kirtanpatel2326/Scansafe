/**
 * ScanSafe Guardian AI 2.3.7 — Canonical Final Approval & Mutation Safety Gate
 *
 * Single deterministic validator shared across guest sessions, Smart Swap UI,
 * connected basket operations (add, replace, quantity, undo), and persisted state.
 *
 * Independently enforces:
 * - Allergen conflicts (17-language canonical KB + underscore/diacritic folding)
 * - Precautionary warnings, conflicting free-from claims, unsupported scripts
 * - Category compatibility (rejects INCOMPATIBLE & unauthorized adjacent formats)
 * - Label completeness & placeholder allergen statements
 * - Price provenance, freshness, currency compatibility, item & basket budget
 * - Session revision, approval expiry, and opId idempotency
 */

import { evaluateDeterministicSafety, toMinorCurrencyUnits } from './orchestrator/verifier'
import { evaluateCategoryRelevance } from './category-taxonomy'
import {
  isPlaceholderAllergenStatement,
  isPlaceholderIngredientsText,
  isTruncatedIngredientsText,
  isTruncatedStatementText,
} from './multilingual-allergens'
import type { Constraint, Currency, ProductEvidence } from './orchestrator/types'
import type { PriceEvidenceStatus } from './price-evidence'

export type ApprovalRejectionCode =
  | 'ALLERGEN_CONFLICT'
  | 'PRECAUTIONARY_ALLERGEN_REVIEW'
  | 'INCOMPATIBLE_CATEGORY'
  | 'UNSUPPORTED_LANGUAGE'
  | 'OVER_ITEM_BUDGET'
  | 'OVER_BASKET_BUDGET'
  | 'PRICE_MISSING'
  | 'PRICE_EXPIRED'
  | 'CURRENCY_MISMATCH'
  | 'INSUFFICIENT_LABEL_EVIDENCE'
  | 'STALE_APPROVAL'
  | 'SESSION_REVISION_CHANGED'
  | 'DUPLICATE_ACTION'
  | 'INVALID_QUANTITY'

export interface ApprovalGateInput {
  opId: string
  processedOpIds: string[]
  expectedSessionRevision?: number
  currentSessionRevision: number
  originalProductId: string
  originalProduct?: ProductEvidence
  allowAdjacentFormats?: boolean
  replacement: ProductEvidence & {
    priceEvidenceStatus?: PriceEvidenceStatus
  }
  replacementPrice: number | null
  replacementCurrency: Currency | null
  priceStatus: PriceEvidenceStatus
  quantity: number
  activeConstraints: Constraint[]
  shoppingCurrency: Currency
  /** Optional explicit per-item price ceiling. */
  itemBudgetCap?: number | null
  /** Total basket ceiling (null = unset). */
  basketBudget?: number | null
  /** Sum in minor currency units of existing basket items (EXCLUDING replaced original item). */
  existingBasketOtherMinor: number
  approvalExpiresAt?: string | null
  priceObservedAt?: string | null
  nowMs?: number
}

export interface ApprovalGateResult {
  ok: boolean
  codes: ApprovalRejectionCode[]
  messages: string[]
  lineTotalMinor: number | null
  projectedBasketTotalMinor: number | null
  remainingBasketMinor: number | null
}

export function validateFinalApprovalGate(input: ApprovalGateInput): ApprovalGateResult {
  const codes = new Set<ApprovalRejectionCode>()
  const messages: string[] = []
  const nowMs = input.nowMs ?? Date.now()

  // 1. Idempotency / duplicate operation guard
  if (!input.opId || input.processedOpIds.includes(input.opId)) {
    codes.add('DUPLICATE_ACTION')
    messages.push('This approval action was already executed (duplicate operation blocked).')
  }

  // 2. Session revision freshness guard
  if (
    input.expectedSessionRevision !== undefined &&
    input.expectedSessionRevision !== input.currentSessionRevision
  ) {
    codes.add('SESSION_REVISION_CHANGED')
    messages.push(
      `Session changed (expected revision #${input.expectedSessionRevision}, current #${input.currentSessionRevision}). Re-review before approving.`
    )
  }

  // 3. Approval TTL / expiry guard
  if (input.approvalExpiresAt) {
    const exp = Date.parse(input.approvalExpiresAt)
    if (!Number.isFinite(exp) || nowMs > exp) {
      codes.add('STALE_APPROVAL')
      messages.push('Approval expired or invalid timestamp. Please review and approve again.')
    }
  }

  // 4. Product identity & quantity check
  if (!input.replacement.id || !input.replacement.id.trim()) {
    codes.add('INSUFFICIENT_LABEL_EVIDENCE')
    messages.push('Blocked (INSUFFICIENT_LABEL_EVIDENCE): Product identity is missing.')
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 20) {
    codes.add('INVALID_QUANTITY')
    messages.push('Quantity must be a whole number between 1 and 20.')
  }

  // 5. Re-run deterministic allergen & label completeness check from raw evidence
  const safetyEval = evaluateDeterministicSafety(
    {
      ...input.replacement,
      price: input.replacementPrice ?? undefined,
      currency: input.replacementCurrency ?? undefined,
    },
    input.activeConstraints,
    input.itemBudgetCap ?? undefined,
    input.shoppingCurrency,
    'lte'
  )

  if (safetyEval.allergenStatus === 'CONTAINS') {
    codes.add('ALLERGEN_CONFLICT')
    messages.push(
      `Blocked (ALLERGEN_CONFLICT): ${safetyEval.allergenHits.join(', ') || 'restricted ingredient detected'}.`
    )
  } else if (safetyEval.allergenStatus === 'MAY_CONTAIN') {
    codes.add('PRECAUTIONARY_ALLERGEN_REVIEW')
    messages.push(
      'Blocked (PRECAUTIONARY_ALLERGEN_REVIEW): Precautionary cross-contact warning matches active restriction.'
    )
  } else if (safetyEval.allergenStatus === 'CONFLICTING') {
    codes.add('INSUFFICIENT_LABEL_EVIDENCE')
    messages.push('Blocked (INSUFFICIENT_LABEL_EVIDENCE): Unverified or contradictory free-from claim requires review.')
  } else if (safetyEval.allergenStatus === 'UNKNOWN') {
    if (safetyEval.reasons.some((r) => r.includes('UNSUPPORTED_LANGUAGE'))) {
      codes.add('UNSUPPORTED_LANGUAGE')
      messages.push('Blocked (UNSUPPORTED_LANGUAGE): Ingredient script is outside verified 17-language coverage.')
    } else {
      codes.add('INSUFFICIENT_LABEL_EVIDENCE')
      messages.push('Blocked (INSUFFICIENT_LABEL_EVIDENCE): Ingredient or allergen evidence is incomplete or ambiguous.')
    }
  } else if (
    !input.replacement.labelComplete ||
    !safetyEval.labelComplete ||
    safetyEval.status !== 'candidate' ||
    !input.replacement.ingredients.trim() ||
    !input.replacement.allergenStatement.trim() ||
    isPlaceholderIngredientsText(input.replacement.ingredients) ||
    isTruncatedIngredientsText(input.replacement.ingredients) ||
    isPlaceholderAllergenStatement(input.replacement.allergenStatement) ||
    isTruncatedStatementText(input.replacement.allergenStatement)
  ) {
    codes.add('INSUFFICIENT_LABEL_EVIDENCE')
    messages.push(
      safetyEval.reasons.find((r) => r.includes('days old') || r.includes('AMBIGUOUS') || r.includes('INCOMPLETE')) ||
        'Blocked (INSUFFICIENT_LABEL_EVIDENCE): Missing, truncated, stale, or placeholder label/allergen declaration is insufficient for approval.'
    )
  }

  // 5b. Independent category compatibility check (when original product evidence is supplied)
  if (input.originalProduct) {
    const rel = evaluateCategoryRelevance(
      {
        name: input.originalProduct.name,
        brand: input.originalProduct.brand,
        ingredients: input.originalProduct.ingredients,
        categoriesDeclared: input.originalProduct.categoriesDeclared,
      },
      {
        name: input.replacement.name,
        brand: input.replacement.brand,
        ingredients: input.replacement.ingredients,
        categoriesDeclared: input.replacement.categoriesDeclared,
      },
      Boolean(input.allowAdjacentFormats)
    )
    if (!rel.allowed) {
      codes.add('INCOMPATIBLE_CATEGORY')
      messages.push(`Blocked (INCOMPATIBLE_CATEGORY): ${rel.explanation}`)
    }
  }

  // 6. Price evidence, currency, and freshness checks
  if (input.replacementPrice === null || !Number.isFinite(input.replacementPrice) || input.replacementPrice < 0) {
    codes.add('PRICE_MISSING')
    messages.push('Blocked (PRICE_MISSING): Confirm a valid shelf price before approving.')
  }
  const MAX_PRICE_AGE_MS = 365 * 24 * 60 * 60 * 1000
  const obsMs = input.priceObservedAt ? Date.parse(input.priceObservedAt) : NaN
  const isObservedExpired = Number.isFinite(obsMs) && nowMs - obsMs > MAX_PRICE_AGE_MS
  if (input.priceStatus === 'PRICE_EXPIRED' || isObservedExpired) {
    codes.add('PRICE_EXPIRED')
    messages.push('Blocked (PRICE_EXPIRED): Price observation is older than 12 months. Confirm current shelf price.')
  }
  if (
    input.replacementPrice !== null &&
    (!input.replacementCurrency ||
      input.replacementCurrency !== input.shoppingCurrency ||
      input.priceStatus === 'CURRENCY_MISMATCH' ||
      input.priceStatus === 'CURRENCY_UNKNOWN')
  ) {
    codes.add('CURRENCY_MISMATCH')
    messages.push(
      `Blocked (CURRENCY_MISMATCH): Product price is in ${input.replacementCurrency || 'unverified currency'}, not shopping currency ${input.shoppingCurrency}.`
    )
  }

  // 7. Exact integer minor-unit item & basket budget enforcement
  let lineTotalMinor: number | null = null
  let projectedBasketTotalMinor: number | null = null
  let remainingBasketMinor: number | null = null

  if (
    input.replacementPrice !== null &&
    Number.isFinite(input.replacementPrice) &&
    input.replacementPrice >= 0 &&
    input.replacementCurrency === input.shoppingCurrency &&
    Number.isInteger(input.quantity) &&
    input.quantity >= 1
  ) {
    const unitMinor = toMinorCurrencyUnits(input.replacementPrice)
    lineTotalMinor = unitMinor * input.quantity
    projectedBasketTotalMinor = input.existingBasketOtherMinor + lineTotalMinor

    if (typeof input.itemBudgetCap === 'number' && Number.isFinite(input.itemBudgetCap) && input.itemBudgetCap >= 0) {
      const capMinor = toMinorCurrencyUnits(input.itemBudgetCap)
      if (unitMinor > capMinor) {
        codes.add('OVER_ITEM_BUDGET')
        messages.push(
          `Blocked (OVER_ITEM_BUDGET): Unit price ${input.shoppingCurrency} ${input.replacementPrice.toFixed(2)} exceeds item limit ${input.shoppingCurrency} ${input.itemBudgetCap.toFixed(2)}.`
        )
      }
    }

    if (typeof input.basketBudget === 'number' && Number.isFinite(input.basketBudget) && input.basketBudget >= 0) {
      const budgetMinor = toMinorCurrencyUnits(input.basketBudget)
      remainingBasketMinor = budgetMinor - projectedBasketTotalMinor
      if (projectedBasketTotalMinor > budgetMinor) {
        codes.add('OVER_BASKET_BUDGET')
        messages.push(
          `Blocked (OVER_BASKET_BUDGET): ${input.quantity}× ${input.shoppingCurrency} ${input.replacementPrice.toFixed(2)} brings basket to ${input.shoppingCurrency} ${(projectedBasketTotalMinor / 100).toFixed(2)}, exceeding budget ${input.shoppingCurrency} ${input.basketBudget.toFixed(2)}.`
        )
      }
    }
  }

  return {
    ok: codes.size === 0,
    codes: Array.from(codes),
    messages,
    lineTotalMinor,
    projectedBasketTotalMinor,
    remainingBasketMinor,
  }
}
