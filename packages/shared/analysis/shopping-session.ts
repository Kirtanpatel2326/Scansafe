/**
 * ScanSafe Guardian AI 2.3.4 — Unified Canonical Shopping Session & Basket State
 *
 * Fixes:
 * - v2.3.4 FINAL SAFETY HOTFIX: `undoLastReplacementWithValidation()` & `undoLastReplacement()`
 *   now run the exact same deterministic `validateFinalApprovalGate()` checks used by Smart Swap
 *   approvals & quantity updates BEFORE restoring any `previousEntrySnapshot`. Rejects atomically
 *   with structured English & Arabic explanations and zero mutation to basket/history/revision.
 *   Remove-only undo (no previous entry snapshot) remains safely allowed.
 * - v2.3.3 FIX 1: Deterministic `validateBasketMutation()` enforced inside `updateBasketQuantity()`,
 *   add, replace, direct qty set, and approval gate — IMPOSSIBLE to bypass hard budget with "+".
 * - v2.3.3 FIX 3: Separates `CURRENT_BASKET_SAVINGS` from `HISTORICAL_REPLACEMENT_ACTIVITY`.
 * - Preserves all v2.3.2 invariants + migrates v2.3.1 / v2.3.2 / v2.3.3 sessions cleanly.
 */

import { evaluateDeterministicSafety, toMinorCurrencyUnits } from '../../../lib/guardian-agent/orchestrator/verifier'
import { barcodesMatchIdentity } from '../../../lib/guardian-agent/barcode'
import { validateFinalApprovalGate, type ApprovalRejectionCode } from '../../../lib/guardian-agent/approval-gate'
import type { GuardianEventRecord } from '../../../lib/guardian-agent/rescue-engine'
import type { Constraint, Currency } from '../../../lib/guardian-agent/orchestrator/types'
import type { SwapProductInput } from '../../../lib/guardian-agent/smart-swap-engine'
import type { PriceEvidenceStatus } from '../../../lib/guardian-agent/price-evidence'

export type ShoppingSessionMode = 'LIVE_MODE' | 'GUIDED_DEMO' | 'OFFLINE_DEMO'

export interface BasketEntry {
  id: string
  productId: string
  name: string
  brand?: string
  barcode?: string
  imageUrl?: string
  ingredients: string
  allergenStatement: string
  labelComplete: boolean
  quantity: number
  unitPrice: number | null
  currency: Currency | null
  priceStatus: PriceEvidenceStatus
  priceSource: string
  priceObservedAt?: string | null
  quantityGrams?: number
  quantityText?: string
  evidenceSource: string
  mode: ShoppingSessionMode
  approvalId?: string
  /** Root original baseline for chained-replacement-safe active savings (Fix 3). */
  rootOriginalProductId?: string
  rootOriginalName?: string
  rootOriginalUnitPrice?: number | null
  rootOriginalCurrency?: Currency | null
  originalBaselineQty?: number
  replacedFromName?: string
  replacedFromPrice?: number | null
  flaggedForReviewReasons?: string[]
  addedAt: string
}

export interface ReplacementRecord {
  opId: string
  timestamp: string
  sessionRevision: number
  originalProductId: string
  originalName: string
  originalPrice: number | null
  replacementProductId: string
  replacementName: string
  replacementPrice: number | null
  currency: Currency | null
  savingsAmount: number | null
  approvalId: string
  previousEntrySnapshot: BasketEntry | null
}

export interface UnifiedShoppingSession {
  version: '2.3.11'
  sessionId: string
  revision: number
  mode: ShoppingSessionMode
  activeProfileName: string
  region: string
  missionGoal: string
  currency: Currency
  /** Total basket budget ceiling (null = unset; NEVER silently defaulted). */
  maxBudget: number | null
  /** Optional explicit per-item ceiling distinct from total basket budget. */
  itemBudgetCap: number | null
  /** Active mandatory restrictions (empty array stays empty!). */
  constraints: Constraint[]
  /** Explicit user opt-in before Tier 3 adjacent formats (e.g. chocolate drinks) may appear. */
  allowAdjacentFormats?: boolean
  activeScannedProduct: SwapProductInput | null
  basket: BasketEntry[]
  replacementHistory: ReplacementRecord[]
  processedOpIds: string[]
  agentEvents: GuardianEventRecord[]
  updatedAt: string
}

export const SESSION_STORAGE_KEY = 'scansafe_shopping_session_v2311'
export const LEGACY_SESSION_KEY_2310 = 'scansafe_shopping_session_v2310'
export const LEGACY_SESSION_KEY_239 = 'scansafe_shopping_session_v239'
export const LEGACY_SESSION_KEY_238 = 'scansafe_shopping_session_v238'
export const LEGACY_SESSION_KEY_237 = 'scansafe_shopping_session_v237'
export const LEGACY_SESSION_KEY_236 = 'scansafe_shopping_session_v236'
export const LEGACY_SESSION_KEY_235 = 'scansafe_shopping_session_v235'
export const LEGACY_SESSION_KEY_234 = 'scansafe_shopping_session_v234'
export const LEGACY_SESSION_KEY_233 = 'scansafe_shopping_session_v233'
export const LEGACY_SESSION_KEY_232 = 'scansafe_shopping_session_v232'
export const LEGACY_SESSION_KEY_231 = 'scansafe_shopping_session_v231'
export const MAX_BASKET_ITEM_QUANTITY = 20

/**
 * Isolates persisted shopping sessions across authenticated user accounts
 * and anonymous guests to guarantee zero cross-account data leakage.
 */
export function getScopedSessionStorageKey(userId?: string | null): string {
  const clean = typeof userId === 'string' ? userId.trim().replace(/[^a-zA-Z0-9_-]/g, '') : ''
  return clean ? `${SESSION_STORAGE_KEY}_user_${clean}` : `${SESSION_STORAGE_KEY}_anon`
}

export function createOperationId(prefix: string = 'op'): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now()}_${rand}`
}

export function createInitialShoppingSession(
  mode: ShoppingSessionMode = 'LIVE_MODE',
  currency: Currency = 'AED',
  maxBudget: number | null = null,
  constraints: Constraint[] = []
): UnifiedShoppingSession {
  return {
    version: '2.3.11',
    sessionId: createOperationId('sess'),
    revision: 1,
    mode,
    activeProfileName: 'Primary Shopper',
    region: currency === 'AED' ? 'UAE (Dubai)' : currency === 'INR' ? 'India' : currency === 'GBP' ? 'UK' : 'Global / US',
    missionGoal: '',
    currency,
    maxBudget: typeof maxBudget === 'number' && Number.isFinite(maxBudget) && maxBudget >= 0 ? Number(maxBudget.toFixed(2)) : null,
    itemBudgetCap: null,
    constraints: [...new Set(constraints)],
    allowAdjacentFormats: false,
    activeScannedProduct: null,
    basket: [],
    replacementHistory: [],
    processedOpIds: [],
    agentEvents: [],
    updatedAt: new Date().toISOString(),
  }
}

export function revalidateBasketAgainstConstraints(
  basket: BasketEntry[],
  constraints: Constraint[],
  currency: Currency
): BasketEntry[] {
  return basket.map((item) => {
    const ev = evaluateDeterministicSafety(
      {
        id: item.productId,
        name: item.name,
        brand: item.brand,
        ingredients: item.ingredients || '',
        allergenStatement: item.allergenStatement || '',
        labelComplete: item.labelComplete,
        evidenceSource: item.evidenceSource,
        sourceType: item.mode === 'LIVE_MODE' ? 'OPEN_FOOD_FACTS_CROWDSOURCED' : 'SYNTHETIC_BENCHMARK_FIXTURE',
        verificationStatus: item.mode === 'LIVE_MODE' ? 'CROWDSOURCED_COMMUNITY' : 'SYNTHETIC_FIXTURE',
        evidenceLimitations: [],
        price: item.unitPrice ?? undefined,
        currency: item.currency ?? undefined,
      },
      constraints,
      undefined,
      currency,
      'lte'
    )
    const reasons: string[] = []
    if (ev.allergenStatus === 'CONTAINS') {
      reasons.push(`Conflicts with updated restriction(s): ${ev.allergenHits.join(', ')}`)
    } else if (ev.allergenStatus === 'MAY_CONTAIN') {
      reasons.push('Precautionary cross-contact warning matches updated restriction(s).')
    } else if (ev.allergenStatus === 'CONFLICTING') {
      reasons.push('Unverified free-from claim under updated restriction(s).')
    } else if (ev.allergenStatus === 'UNKNOWN' || !ev.labelComplete || !item.labelComplete || !item.ingredients.trim() || !item.allergenStatement.trim()) {
      reasons.push(
        ev.reasons.find((r) => r.includes('UNSUPPORTED_LANGUAGE') || r.includes('INCOMPLETE_LABEL') || r.includes('UNKNOWN')) ||
          'Incomplete label or unsupported language evidence — inspect physical package.'
      )
    }
    if (item.unitPrice === null || !Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      reasons.push('Price missing or invalid — confirm local shelf price.')
    } else if (item.currency !== currency || item.priceStatus === 'CURRENCY_MISMATCH' || item.priceStatus === 'CURRENCY_UNKNOWN') {
      reasons.push(`Price currency (${item.currency || 'unknown'}) does not match shopping currency ${currency}.`)
    } else if (item.priceStatus === 'PRICE_EXPIRED') {
      reasons.push('Price observation expired (>12 months) — re-confirm shelf price.')
    }
    return {
      ...item,
      flaggedForReviewReasons: reasons.length > 0 ? reasons : undefined,
    }
  })
}

export function updateSessionConstraints(
  session: UnifiedShoppingSession,
  nextConstraints: Constraint[]
): UnifiedShoppingSession {
  const unique = [...new Set(nextConstraints)]
  return {
    ...session,
    revision: session.revision + 1,
    constraints: unique,
    basket: revalidateBasketAgainstConstraints(session.basket, unique, session.currency),
    updatedAt: new Date().toISOString(),
  }
}

export function switchActiveProfile(
  session: UnifiedShoppingSession,
  profileName: string,
  profileConstraints: Constraint[]
): UnifiedShoppingSession {
  const unique = [...new Set(profileConstraints)]
  return {
    ...session,
    revision: session.revision + 1,
    activeProfileName: profileName.trim() || session.activeProfileName,
    constraints: unique,
    basket: revalidateBasketAgainstConstraints(session.basket, unique, session.currency),
    updatedAt: new Date().toISOString(),
  }
}

export function updateSessionBudget(
  session: UnifiedShoppingSession,
  patch: {
    maxBudget?: number | null
    itemBudgetCap?: number | null
    currency?: Currency
    region?: string
  }
): UnifiedShoppingSession {
  const nextMax =
    patch.maxBudget === undefined
      ? session.maxBudget
      : patch.maxBudget === null
      ? null
      : Number.isFinite(patch.maxBudget) && patch.maxBudget >= 0
      ? Number(patch.maxBudget.toFixed(2))
      : session.maxBudget

  const nextCap =
    patch.itemBudgetCap === undefined
      ? session.itemBudgetCap
      : patch.itemBudgetCap === null
      ? null
      : Number.isFinite(patch.itemBudgetCap) && patch.itemBudgetCap >= 0
      ? Number(patch.itemBudgetCap.toFixed(2))
      : session.itemBudgetCap

  const nextCur = patch.currency ?? session.currency
  return {
    ...session,
    revision: session.revision + 1,
    maxBudget: nextMax,
    itemBudgetCap: nextCap,
    currency: nextCur,
    region:
      patch.region ??
      (nextCur === 'AED' ? 'UAE (Dubai)' : nextCur === 'INR' ? 'India' : nextCur === 'GBP' ? 'UK' : 'Global / US'),
    basket:
      patch.currency && patch.currency !== session.currency
        ? revalidateBasketAgainstConstraints(session.basket, session.constraints, nextCur)
        : session.basket,
    updatedAt: new Date().toISOString(),
  }
}

export function setSessionScannedProduct(
  session: UnifiedShoppingSession,
  product: SwapProductInput | null
): UnifiedShoppingSession {
  // Preserve existing original product price when barcode lookup matches the SAME identity!
  // Clear previous price/stale fields when switching to a genuinely DIFFERENT product.
  // NEVER modify shopping budget, currency, or dietary restrictions.
  let resolvedProduct = product
  if (product && session.activeScannedProduct) {
    const sameIdentity =
      product.id === session.activeScannedProduct.id ||
      barcodesMatchIdentity(product.barcode, session.activeScannedProduct.barcode)
    if (
      sameIdentity &&
      (product.price === undefined || product.price === null) &&
      typeof session.activeScannedProduct.price === 'number' &&
      Number.isFinite(session.activeScannedProduct.price)
    ) {
      resolvedProduct = {
        ...product,
        price: session.activeScannedProduct.price,
        currency: session.activeScannedProduct.currency ?? product.currency,
        priceProvenance: session.activeScannedProduct.priceProvenance ?? product.priceProvenance,
        priceEvidence: session.activeScannedProduct.priceEvidence ?? product.priceEvidence,
      }
    }
  }
  return {
    ...session,
    revision: session.revision + 1,
    activeScannedProduct: resolvedProduct,
    updatedAt: new Date().toISOString(),
  }
}

export function updateSessionSearchPreferences(
  session: UnifiedShoppingSession,
  patch: { allowAdjacentFormats?: boolean; missionGoal?: string }
): UnifiedShoppingSession {
  return {
    ...session,
    revision: session.revision + 1,
    allowAdjacentFormats:
      patch.allowAdjacentFormats !== undefined ? patch.allowAdjacentFormats : Boolean(session.allowAdjacentFormats),
    missionGoal: patch.missionGoal !== undefined ? patch.missionGoal : session.missionGoal,
    updatedAt: new Date().toISOString(),
  }
}

export function appendSessionEvents(
  session: UnifiedShoppingSession,
  events: GuardianEventRecord[]
): UnifiedShoppingSession {
  if (!events.length) return session
  return {
    ...session,
    agentEvents: [...events, ...session.agentEvents].slice(0, 80),
    updatedAt: new Date().toISOString(),
  }
}

export function switchSessionMode(
  session: UnifiedShoppingSession,
  nextMode: ShoppingSessionMode
): UnifiedShoppingSession {
  if (session.mode === nextMode) return session
  return {
    ...session,
    mode: nextMode,
    revision: session.revision + 1,
    activeScannedProduct: null,
    basket: session.basket.filter((item) => item.mode === nextMode),
    replacementHistory: [],
    processedOpIds: [],
    agentEvents: [],
    updatedAt: new Date().toISOString(),
  }
}

/**
 * FIX 1 — Shared Deterministic Basket Mutation Validator.
 * Checks projected integer minor-unit basket total before EVERY quantity increase/set!
 */
export interface BasketMutationCheckResult {
  ok: boolean
  code?: ApprovalRejectionCode
  message?: string
  projectedTotalMinor: number
  remainingBeforeMinor: number | null
  exceedByMinor: number | null
}

export function validateBasketQuantityMutation(
  session: UnifiedShoppingSession,
  productId: string,
  nextQty: number
): BasketMutationCheckResult {
  const item = session.basket.find((b) => b.productId === productId)
  if (!item) {
    return { ok: false, code: 'INVALID_QUANTITY', message: 'Item not found in basket.', projectedTotalMinor: 0, remainingBeforeMinor: null, exceedByMinor: null }
  }
  if (!Number.isInteger(nextQty) || nextQty < 0 || nextQty > MAX_BASKET_ITEM_QUANTITY) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: `Quantity must be a whole number between 0 and ${MAX_BASKET_ITEM_QUANTITY}.`,
      projectedTotalMinor: 0,
      remainingBeforeMinor: null,
      exceedByMinor: null,
    }
  }

  // Always allow decreasing quantity or removing (nextQty === 0 or nextQty < item.quantity)
  if (nextQty <= item.quantity) {
    return { ok: true, projectedTotalMinor: 0, remainingBeforeMinor: null, exceedByMinor: null }
  }

  // Validate price evidence & currency on increments
  if (item.unitPrice === null || !Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
    return {
      ok: false,
      code: 'PRICE_MISSING',
      message: 'Confirm a valid local price before adding more units.',
      projectedTotalMinor: 0,
      remainingBeforeMinor: null,
      exceedByMinor: null,
    }
  }
  if (item.currency !== session.currency) {
    return {
      ok: false,
      code: 'CURRENCY_MISMATCH',
      message: `Cannot add units: item is priced in ${item.currency || 'unknown currency'}, not ${session.currency}.`,
      projectedTotalMinor: 0,
      remainingBeforeMinor: null,
      exceedByMinor: null,
    }
  }

  // Exact integer minor-unit arithmetic
  const otherMinor = session.basket.reduce((acc, b) => {
    if (b.productId === productId) return acc
    if (b.unitPrice !== null && Number.isFinite(b.unitPrice) && b.currency === session.currency) {
      return acc + toMinorCurrencyUnits(b.unitPrice) * b.quantity
    }
    return acc
  }, 0)
  const unitMinor = toMinorCurrencyUnits(item.unitPrice)
  const currentTotalMinor = otherMinor + unitMinor * item.quantity
  const projectedTotalMinor = otherMinor + unitMinor * nextQty

  if (session.maxBudget !== null && Number.isFinite(session.maxBudget)) {
    const budgetMinor = toMinorCurrencyUnits(session.maxBudget)
    const remainingBeforeMinor = budgetMinor - currentTotalMinor
    if (projectedTotalMinor > budgetMinor) {
      const exceedByMinor = projectedTotalMinor - budgetMinor
      const remDisplay = Math.max(0, remainingBeforeMinor) / 100
      return {
        ok: false,
        code: 'OVER_BASKET_BUDGET',
        message: `Adding another unit would exceed your ${session.currency} ${session.maxBudget.toFixed(2)} budget by ${session.currency} ${(exceedByMinor / 100).toFixed(2)}. You have ${session.currency} ${remDisplay.toFixed(2)} remaining.`,
        projectedTotalMinor,
        remainingBeforeMinor,
        exceedByMinor,
      }
    }
    return {
      ok: true,
      projectedTotalMinor,
      remainingBeforeMinor,
      exceedByMinor: 0,
    }
  }

  return { ok: true, projectedTotalMinor, remainingBeforeMinor: null, exceedByMinor: null }
}

export interface SwapBasketApplyResult {
  session: UnifiedShoppingSession
  applied: boolean
  rejectionCodes: ApprovalRejectionCode[]
  rejectionMessages: string[]
}

export function applyApprovedSwapToBasket(
  session: UnifiedShoppingSession,
  params: {
    opId: string
    approvalId: string
    expectedSessionRevision?: number
    approvalExpiresAt?: string | null
    original: SwapProductInput
    replacement: SwapProductInput
    replacementPrice: number | null
    replacementCurrency: Currency | null
    priceStatus: PriceEvidenceStatus
    priceSource: string
    quantity?: number
  }
): SwapBasketApplyResult {
  const qty = params.quantity ?? 1
  const origIdx = session.basket.findIndex((b) => b.productId === params.original.id)
  const prevSnapshot = origIdx >= 0 ? { ...session.basket[origIdx] } : null

  const existingBasketOtherMinor = session.basket.reduce((acc, item) => {
    if (item.productId === params.original.id || item.productId === params.replacement.id) return acc
    if (item.unitPrice !== null && item.currency === session.currency) {
      return acc + toMinorCurrencyUnits(item.unitPrice) * item.quantity
    }
    return acc
  }, 0)

  const gate = validateFinalApprovalGate({
    opId: params.opId,
    processedOpIds: session.processedOpIds,
    expectedSessionRevision: params.expectedSessionRevision,
    currentSessionRevision: session.revision,
    originalProductId: params.original.id,
    originalProduct: params.original,
    allowAdjacentFormats: Boolean(session.allowAdjacentFormats),
    replacement: params.replacement,
    replacementPrice: params.replacementPrice,
    replacementCurrency: params.replacementCurrency,
    priceStatus: params.priceStatus,
    quantity: qty,
    activeConstraints: session.constraints,
    shoppingCurrency: session.currency,
    itemBudgetCap: session.itemBudgetCap,
    basketBudget: session.maxBudget,
    existingBasketOtherMinor,
    approvalExpiresAt: params.approvalExpiresAt,
  })

  if (!gate.ok) {
    return {
      session,
      applied: false,
      rejectionCodes: gate.codes,
      rejectionMessages: gate.messages,
    }
  }

  // FIX 3: Preserve ROOT original product baseline across chained replacements (AED 21 -> AED 15 -> AED 10 = AED 11 saved!)
  const rootOriginalProductId = prevSnapshot?.rootOriginalProductId ?? params.original.id
  const rootOriginalName = prevSnapshot?.rootOriginalName ?? params.original.name
  const rootOriginalUnitPrice =
    prevSnapshot?.rootOriginalUnitPrice !== undefined
      ? prevSnapshot.rootOriginalUnitPrice
      : typeof params.original.price === 'number' && params.original.currency === session.currency
      ? params.original.price
      : null
  const rootOriginalCurrency: Currency | null =
    prevSnapshot?.rootOriginalCurrency ??
    (params.original.currency === session.currency ? params.original.currency : null)
  const originalBaselineQty = prevSnapshot?.originalBaselineQty ?? 1

  const comparableQty = Math.min(qty, originalBaselineQty)
  const recordSavings =
    rootOriginalUnitPrice !== null &&
    rootOriginalCurrency === session.currency &&
    params.replacementPrice !== null &&
    params.replacementCurrency === session.currency
      ? Number(
          (((toMinorCurrencyUnits(rootOriginalUnitPrice) - toMinorCurrencyUnits(params.replacementPrice)) * comparableQty) / 100).toFixed(2)
        )
      : null

  const newEntry: BasketEntry = {
    id: `bk_${params.replacement.id}`,
    productId: params.replacement.id,
    name: params.replacement.name,
    brand: params.replacement.brand,
    barcode: params.replacement.barcode,
    imageUrl: params.replacement.imageUrl,
    ingredients: params.replacement.ingredients || '',
    allergenStatement: params.replacement.allergenStatement || '',
    labelComplete: params.replacement.labelComplete,
    quantity: qty,
    unitPrice: params.replacementPrice,
    currency: params.replacementCurrency,
    priceStatus: params.priceStatus,
    priceSource: params.priceSource,
    priceObservedAt: new Date().toISOString(),
    quantityGrams: params.replacement.quantityGrams,
    quantityText: params.replacement.quantityText,
    evidenceSource: params.replacement.evidenceSource,
    mode: session.mode,
    approvalId: params.approvalId,
    rootOriginalProductId,
    rootOriginalName,
    rootOriginalUnitPrice,
    rootOriginalCurrency,
    originalBaselineQty,
    replacedFromName: params.original.name,
    replacedFromPrice: typeof params.original.price === 'number' ? params.original.price : null,
    addedAt: new Date().toISOString(),
  }

  let nextBasket: BasketEntry[]
  if (origIdx >= 0) {
    nextBasket = session.basket.map((b, i) => (i === origIdx ? newEntry : b))
  } else {
    const existingRepIdx = session.basket.findIndex((b) => b.productId === params.replacement.id)
    if (existingRepIdx >= 0) {
      nextBasket = session.basket.map((b, i) => (i === existingRepIdx ? newEntry : b))
    } else {
      nextBasket = [...session.basket, newEntry]
    }
  }

  const record: ReplacementRecord = {
    opId: params.opId,
    timestamp: new Date().toISOString(),
    sessionRevision: session.revision + 1,
    originalProductId: params.original.id,
    originalName: params.original.name,
    originalPrice: typeof params.original.price === 'number' ? params.original.price : null,
    replacementProductId: params.replacement.id,
    replacementName: params.replacement.name,
    replacementPrice: params.replacementPrice,
    currency: params.replacementCurrency,
    savingsAmount: recordSavings !== null && recordSavings > 0 ? recordSavings : 0,
    approvalId: params.approvalId,
    previousEntrySnapshot: prevSnapshot,
  }

  return {
    applied: true,
    rejectionCodes: [],
    rejectionMessages: [],
    session: {
      ...session,
      revision: session.revision + 1,
      basket: nextBasket,
      replacementHistory: [record, ...session.replacementHistory].slice(0, 50),
      processedOpIds: [...session.processedOpIds.slice(-100), params.opId],
      updatedAt: new Date().toISOString(),
    },
  }
}

export interface UndoReplacementOptions {
  opId?: string
  expectedSessionId?: string
  expectedReplacementOpId?: string
  expectedSessionRevision?: number
  nowMs?: number
}

export interface UndoReplacementResult {
  session: UnifiedShoppingSession
  applied: boolean
  mode: 'REMOVE_ONLY' | 'RESTORE_PREVIOUS' | 'NO_HISTORY' | 'BLOCKED'
  rejectionCodes: ApprovalRejectionCode[]
  rejectionMessages: string[]
  rejectionMessagesAr: string[]
  explanation: string | null
  explanationAr: string | null
  restoredProductId: string | null
  removedProductId: string | null
}

function formatMinorTrimmed(minor: number): string {
  const abs = Math.abs(minor)
  return abs % 100 === 0 ? String(abs / 100) : (abs / 100).toFixed(2)
}

function buildUndoRejectionExplanations(
  codes: ApprovalRejectionCode[],
  prev: BasketEntry,
  session: UnifiedShoppingSession,
  allergenHits: string[],
  exceedByMinor: number | null
): {
  explanation: string
  explanationAr: string
  rejectionMessagesAr: string[]
} {
  const enParts: string[] = []
  const arParts: string[] = []
  const messagesAr: string[] = []
  const arAllergenMap: Record<string, string> = {
    milk: 'الحليب',
    dairy: 'الألبان',
    egg: 'البيض',
    peanut: 'الفول السوداني',
    peanuts: 'الفول السوداني',
    gluten: 'الجلوتين',
    wheat: 'القمح',
    soy: 'الصويا',
    sesame: 'السمسم',
    tree_nut: 'المكسرات',
    nuts: 'المكسرات',
  }

  if (codes.includes('ALLERGEN_CONFLICT')) {
    const rawHits = allergenHits.length
      ? allergenHits.map((h) => h.split(':')[0].trim()).filter((v, i, a) => a.indexOf(v) === i)
      : session.constraints.length
      ? [...session.constraints]
      : ['restricted ingredient']
    const cleanHits = rawHits.join(', ')
    const cleanHitsAr = rawHits.map((h) => arAllergenMap[h.toLowerCase()] || h).join('، ')
    enParts.push(`contains ${cleanHits}`)
    arParts.push(`يحتوي على ${cleanHitsAr}`)
    messagesAr.push(`محظور (ALLERGEN_CONFLICT): يحتوي المنتج على مكون محظور (${cleanHitsAr}).`)
  }
  if (codes.includes('PRECAUTIONARY_ALLERGEN_REVIEW')) {
    enParts.push('carries a precautionary cross-contact warning matching your restrictions')
    arParts.push('يحمل تحذير تلامس عرضي يتعارض مع قيودك')
    messagesAr.push('محظور (PRECAUTIONARY_ALLERGEN_REVIEW): تحذير تلامس عرضي يطابق قيودك النشطة.')
  }
  if (codes.includes('INSUFFICIENT_LABEL_EVIDENCE')) {
    enParts.push('has incomplete ingredient or allergen evidence')
    arParts.push('بيانات مكوناته أو مسببات الحساسية غير مكتملة')
    messagesAr.push('محظور (INSUFFICIENT_LABEL_EVIDENCE): إعلان المكونات أو مسببات الحساسية غير مكتمل ويتطلب مراجعة.')
  }
  if (codes.includes('PRICE_MISSING')) {
    enParts.push('has a missing or invalid price')
    arParts.push('سعره مفقود أو غير صالح')
    messagesAr.push('محظور (PRICE_MISSING): سعر المنتج مفقود أو غير صالح.')
  }
  if (codes.includes('PRICE_EXPIRED')) {
    enParts.push('has an expired price observation')
    arParts.push('سعره منتهي الصلاحية')
    messagesAr.push('محظور (PRICE_EXPIRED): مرّ أكثر من 12 شهرًا على رصد السعر.')
  }
  if (codes.includes('CURRENCY_MISMATCH')) {
    const curLabel = prev.currency || 'an unverified currency'
    enParts.push(`is priced in ${curLabel} instead of ${session.currency}`)
    arParts.push(`سعره بعملة ${prev.currency || 'غير مؤكدة'} بدلاً من ${session.currency}`)
    messagesAr.push(`محظور (CURRENCY_MISMATCH): عملة المنتج (${prev.currency || 'غير مؤكدة'}) لا تطابق عملة التسوق (${session.currency}).`)
  }
  if (codes.includes('OVER_ITEM_BUDGET') && session.itemBudgetCap !== null && prev.unitPrice !== null) {
    const overItem = `${session.currency} ${prev.unitPrice.toFixed(2)}`
    enParts.push(`has a unit price (${overItem}) above your item limit (${session.currency} ${session.itemBudgetCap.toFixed(2)})`)
    arParts.push(`سعر الوحدة (${overItem}) يتجاوز حد المنتج (${session.currency} ${session.itemBudgetCap.toFixed(2)})`)
    messagesAr.push(`محظور (OVER_ITEM_BUDGET): يتجاوز سعر الوحدة حد المنتج المحدد.`)
  }
  if (codes.includes('OVER_BASKET_BUDGET')) {
    if (exceedByMinor !== null && exceedByMinor > 0) {
      const overStr = `${session.currency} ${formatMinorTrimmed(exceedByMinor)}`
      enParts.push(`exceeds your current budget by ${overStr}`)
      arParts.push(`يتجاوز ميزانيتك الحالية بمقدار ${overStr}`)
      messagesAr.push(`محظور (OVER_BASKET_BUDGET): يتجاوز الميزانية الحالية بمقدار ${overStr}.`)
    } else {
      enParts.push('exceeds your current basket budget')
      arParts.push('يتجاوز ميزانية السلة الحالية')
      messagesAr.push('محظور (OVER_BASKET_BUDGET): يتجاوز ميزانية السلة الحالية.')
    }
  }
  if (codes.includes('INVALID_QUANTITY')) {
    enParts.push('has an invalid quantity')
    arParts.push('كميته غير صالحة')
    messagesAr.push('محظور (INVALID_QUANTITY): الكمية غير صالحة.')
  }
  if (codes.includes('SESSION_REVISION_CHANGED')) {
    enParts.push('cannot run because the shopping session changed before undo completed')
    arParts.push('تغيّرت جلسة التسوق قبل إتمام التراجع')
    messagesAr.push('محظور (SESSION_REVISION_CHANGED): تغيّرت جلسة التسوق؛ أعد المحاولة.')
  }
  if (codes.includes('DUPLICATE_ACTION')) {
    enParts.push('already ran this undo action')
    arParts.push('تم تنفيذ عملية التراجع هذه مسبقًا')
    messagesAr.push('محظور (DUPLICATE_ACTION): تم تنفيذ عملية التراجع هذه مسبقًا.')
  }

  const explanation = enParts.length > 0
    ? `Cannot restore this product because it ${enParts.join(' and ')}.`
    : 'Cannot restore this product under your current safety and budget rules.'
  const explanationAr = arParts.length > 0
    ? `لا يمكن استعادة هذا المنتج لأنه ${arParts.join(' و')}.`
    : 'لا يمكن استعادة هذا المنتج وفق قواعد الأمان والميزانية الحالية.'

  return { explanation, explanationAr, rejectionMessagesAr: messagesAr }
}

/**
 * v2.3.4 FINAL SAFETY HOTFIX — Universal Validated Undo.
 * Re-validates any `previousEntrySnapshot` through `validateFinalApprovalGate()` against
 * current restrictions, household profile rules, label completeness, currency, price freshness,
 * projected basket total, item cap, session revision, and idempotency BEFORE mutating state.
 * Remove-only undo (no previous entry) always remains safely allowed.
 */
export function undoLastReplacementWithValidation(
  session: UnifiedShoppingSession,
  options?: UndoReplacementOptions
): UndoReplacementResult {
  if (session.replacementHistory.length === 0) {
    return {
      session,
      applied: false,
      mode: 'NO_HISTORY',
      rejectionCodes: [],
      rejectionMessages: [],
      rejectionMessagesAr: [],
      explanation: null,
      explanationAr: null,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  const [latest, ...rest] = session.replacementHistory
  const effectiveOpId = options?.opId ?? `undo_${options?.expectedReplacementOpId ?? latest.opId}`

  // Guard 0a: Session ID binding
  if (
    options?.expectedSessionId !== undefined &&
    options.expectedSessionId !== session.sessionId
  ) {
    const msg = 'Undo target session changed before execution. Review basket before undoing.'
    const msgAr = 'تغيّرت جلسة التسوق المستهدفة قبل التنفيذ. راجع السلة قبل التراجع.'
    return {
      session,
      applied: false,
      mode: 'BLOCKED',
      rejectionCodes: ['SESSION_REVISION_CHANGED'],
      rejectionMessages: [msg],
      rejectionMessagesAr: [msgAr],
      explanation: msg,
      explanationAr: msgAr,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  // Guard 1: Duplicate undo / idempotency (checks both effectiveOpId and targeted replacement record)
  if (
    !effectiveOpId ||
    session.processedOpIds.includes(effectiveOpId) ||
    (options?.expectedReplacementOpId !== undefined &&
      session.processedOpIds.includes(`undo_${options.expectedReplacementOpId}`))
  ) {
    const msg = 'This undo operation was already executed (duplicate action blocked).'
    const msgAr = 'تم تنفيذ عملية التراجع هذه مسبقًا (تم منع التكرار).'
    return {
      session,
      applied: false,
      mode: 'BLOCKED',
      rejectionCodes: ['DUPLICATE_ACTION'],
      rejectionMessages: [msg],
      rejectionMessagesAr: [msgAr],
      explanation: msg,
      explanationAr: msgAr,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  // Guard 1b: Target replacement record binding
  if (
    options?.expectedReplacementOpId !== undefined &&
    options.expectedReplacementOpId !== latest.opId
  ) {
    const msg = 'The targeted replacement record changed before undo completed. Review basket before undoing.'
    const msgAr = 'تغيّر سجل الاستبدال المستهدف قبل إتمام التراجع. راجع السلة قبل التراجع.'
    return {
      session,
      applied: false,
      mode: 'BLOCKED',
      rejectionCodes: ['SESSION_REVISION_CHANGED'],
      rejectionMessages: [msg],
      rejectionMessagesAr: [msgAr],
      explanation: msg,
      explanationAr: msgAr,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  // Guard 2: Stale session revision
  if (
    options?.expectedSessionRevision !== undefined &&
    options.expectedSessionRevision !== session.revision
  ) {
    const msg = `Session changed (expected revision #${options.expectedSessionRevision}, current #${session.revision}). Review basket before undoing.`
    const msgAr = `تغيّرت الجلسة (المراجعة المتوقعة #${options.expectedSessionRevision}، الحالية #${session.revision}). راجع السلة قبل التراجع.`
    return {
      session,
      applied: false,
      mode: 'BLOCKED',
      rejectionCodes: ['SESSION_REVISION_CHANGED'],
      rejectionMessages: [msg],
      rejectionMessagesAr: [msgAr],
      explanation: msg,
      explanationAr: msgAr,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  const filtered = session.basket.filter((b) => b.productId !== latest.replacementProductId)

  // Case A: Remove-only undo (no earlier product snapshot to restore) — always safe & allowed!
  if (!latest.previousEntrySnapshot) {
    return {
      applied: true,
      mode: 'REMOVE_ONLY',
      rejectionCodes: [],
      rejectionMessages: [],
      rejectionMessagesAr: [],
      explanation: null,
      explanationAr: null,
      restoredProductId: null,
      removedProductId: latest.replacementProductId,
      session: {
        ...session,
        revision: session.revision + 1,
        basket: filtered,
        replacementHistory: rest,
        processedOpIds: [...session.processedOpIds.slice(-100), effectiveOpId],
        updatedAt: new Date().toISOString(),
      },
    }
  }

  // Case B: Restore previous entry snapshot — MUST pass universal deterministic safety & budget gate!
  const prev = latest.previousEntrySnapshot
  const existingBasketOtherMinor = filtered.reduce((acc, item) => {
    if (item.productId === prev.productId) return acc
    if (item.unitPrice !== null && Number.isFinite(item.unitPrice) && item.currency === session.currency) {
      return acc + toMinorCurrencyUnits(item.unitPrice) * item.quantity
    }
    return acc
  }, 0)

  const prevSafety = evaluateDeterministicSafety(
    {
      id: prev.productId,
      name: prev.name,
      brand: prev.brand,
      ingredients: prev.ingredients || '',
      allergenStatement: prev.allergenStatement || '',
      labelComplete: prev.labelComplete,
      evidenceSource: prev.evidenceSource,
      sourceType: prev.mode === 'LIVE_MODE' ? 'OPEN_FOOD_FACTS_CROWDSOURCED' : 'SYNTHETIC_BENCHMARK_FIXTURE',
      verificationStatus: prev.mode === 'LIVE_MODE' ? 'CROWDSOURCED_COMMUNITY' : 'SYNTHETIC_FIXTURE',
      evidenceLimitations: [],
      price: prev.unitPrice ?? undefined,
      currency: prev.currency ?? undefined,
    },
    session.constraints,
    undefined,
    session.currency,
    'lte'
  )

  const gate = validateFinalApprovalGate({
    opId: effectiveOpId,
    processedOpIds: session.processedOpIds,
    expectedSessionRevision: options?.expectedSessionRevision,
    currentSessionRevision: session.revision,
    originalProductId: latest.replacementProductId,
    replacement: {
      id: prev.productId,
      name: prev.name,
      brand: prev.brand,
      ingredients: prev.ingredients || '',
      allergenStatement: prev.allergenStatement || '',
      labelComplete: prev.labelComplete,
      evidenceSource: prev.evidenceSource,
      sourceType: prev.mode === 'LIVE_MODE' ? 'OPEN_FOOD_FACTS_CROWDSOURCED' : 'SYNTHETIC_BENCHMARK_FIXTURE',
      verificationStatus: prev.mode === 'LIVE_MODE' ? 'CROWDSOURCED_COMMUNITY' : 'SYNTHETIC_FIXTURE',
      evidenceLimitations: [],
    },
    replacementPrice: prev.unitPrice,
    replacementCurrency: prev.currency,
    priceStatus: prev.priceStatus,
    quantity: prev.quantity,
    activeConstraints: session.constraints,
    shoppingCurrency: session.currency,
    itemBudgetCap: session.itemBudgetCap,
    basketBudget: session.maxBudget,
    existingBasketOtherMinor,
    priceObservedAt: prev.priceObservedAt ?? prev.addedAt ?? null,
    nowMs: options?.nowMs,
  })

  if (!gate.ok) {
    const exceedByMinor =
      gate.remainingBasketMinor !== null && gate.remainingBasketMinor < 0
        ? Math.abs(gate.remainingBasketMinor)
        : null
    const formatted = buildUndoRejectionExplanations(gate.codes, prev, session, prevSafety.allergenHits, exceedByMinor)
    // Atomic rejection: return exact unmodified session!
    return {
      session,
      applied: false,
      mode: 'BLOCKED',
      rejectionCodes: gate.codes,
      rejectionMessages: gate.messages,
      rejectionMessagesAr: formatted.rejectionMessagesAr,
      explanation: formatted.explanation,
      explanationAr: formatted.explanationAr,
      restoredProductId: null,
      removedProductId: null,
    }
  }

  // Compatible & within budget — restore cleanly at previous slot (preserving rest of basket)
  const restoredEntry: BasketEntry = {
    ...prev,
    flaggedForReviewReasons: undefined,
  }
  const repIdx = session.basket.findIndex((b) => b.productId === latest.replacementProductId)
  const withoutPrevDup = session.basket.filter((b) => b.productId !== prev.productId)
  let nextBasket: BasketEntry[]
  if (repIdx >= 0) {
    nextBasket = session.basket
      .map((b, i) => (i === repIdx ? restoredEntry : b))
      .filter((b, i) => i === repIdx || b.productId !== prev.productId)
  } else {
    nextBasket = [restoredEntry, ...withoutPrevDup]
  }

  return {
    applied: true,
    mode: 'RESTORE_PREVIOUS',
    rejectionCodes: [],
    rejectionMessages: [],
    rejectionMessagesAr: [],
    explanation: null,
    explanationAr: null,
    restoredProductId: prev.productId,
    removedProductId: latest.replacementProductId,
    session: {
      ...session,
      revision: session.revision + 1,
      basket: nextBasket,
      replacementHistory: rest,
      processedOpIds: [...session.processedOpIds.slice(-100), effectiveOpId],
      updatedAt: new Date().toISOString(),
    },
  }
}

/** Backwards-compatible wrapper that strictly enforces universal safety & budget validation! */
export function undoLastReplacement(session: UnifiedShoppingSession): UnifiedShoppingSession {
  return undoLastReplacementWithValidation(session).session
}

export interface QuantityUpdateResult {
  session: UnifiedShoppingSession
  applied: boolean
  code?: ApprovalRejectionCode
  message?: string
}

/**
 * FIX 1 — Enforces hard budget & quantity validation INSIDE the shared mutation layer!
 * Never allows "+" to push basket total past `session.maxBudget`.
 */
export function updateBasketQuantityWithValidation(
  session: UnifiedShoppingSession,
  productId: string,
  delta: number
): QuantityUpdateResult {
  const item = session.basket.find((b) => b.productId === productId)
  if (!item) return { session, applied: false, code: 'INVALID_QUANTITY', message: 'Item not found in basket.' }
  const nextQty = item.quantity + delta
  const check = validateBasketQuantityMutation(session, productId, nextQty)
  if (!check.ok) {
    return { session, applied: false, code: check.code, message: check.message }
  }
  const nextBasket = session.basket
    .map((b) => (b.productId === productId ? { ...b, quantity: nextQty } : b))
    .filter((b) => b.quantity > 0)
  return {
    applied: true,
    session: {
      ...session,
      revision: session.revision + 1,
      basket: nextBasket,
      updatedAt: new Date().toISOString(),
    },
  }
}

/** Backwards-compatible wrapper that strictly enforces the budget gate! */
export function updateBasketQuantity(
  session: UnifiedShoppingSession,
  productId: string,
  delta: number
): UnifiedShoppingSession {
  return updateBasketQuantityWithValidation(session, productId, delta).session
}

export function removeBasketItem(session: UnifiedShoppingSession, productId: string): UnifiedShoppingSession {
  return {
    ...session,
    revision: session.revision + 1,
    basket: session.basket.filter((b) => b.productId !== productId),
    updatedAt: new Date().toISOString(),
  }
}

export function clearBasket(session: UnifiedShoppingSession): UnifiedShoppingSession {
  return {
    ...session,
    revision: session.revision + 1,
    basket: [],
    updatedAt: new Date().toISOString(),
  }
}

export interface BasketTotalsSummary {
  totalItems: number
  verifiedTotal: number
  /** FIX 3: Computed EXCLUSIVELY from active replacement items currently in `session.basket`! */
  verifiedSavings: number
  /** Additional cost if active replacement(s) cost more than original baseline. */
  additionalCost: number
  /** Separate audit-only sum from historical replacements (NEVER shown as current savings!). */
  historicalSavingsTotal: number
  remainingBudget: number | null
  overBudgetBy: number | null
  unpricedItemCount: number
  mismatchedCurrencyCount: number
  flaggedItemCount: number
  withinBudget: boolean
}

export function computeBasketTotals(session: UnifiedShoppingSession): BasketTotalsSummary {
  let totalItems = 0
  let verifiedTotalMinor = 0
  let currentSavingsMinor = 0
  let additionalCostMinor = 0
  let unpricedItemCount = 0
  let mismatchedCurrencyCount = 0
  let flaggedItemCount = 0

  for (const item of session.basket) {
    totalItems += item.quantity
    if (item.flaggedForReviewReasons && item.flaggedForReviewReasons.length > 0) flaggedItemCount += 1
    if (item.unitPrice === null || !Number.isFinite(item.unitPrice)) {
      unpricedItemCount += 1
    } else if (item.currency !== session.currency) {
      mismatchedCurrencyCount += 1
    } else {
      verifiedTotalMinor += toMinorCurrencyUnits(item.unitPrice) * item.quantity

      // FIX 3: Active basket savings ONLY when item replaced a compatible-currency original baseline
      if (
        typeof item.rootOriginalUnitPrice === 'number' &&
        Number.isFinite(item.rootOriginalUnitPrice) &&
        item.rootOriginalCurrency === session.currency
      ) {
        const baselineQty = item.originalBaselineQty ?? 1
        const comparableQty = Math.min(item.quantity, baselineQty)
        const diffMinor =
          (toMinorCurrencyUnits(item.rootOriginalUnitPrice) - toMinorCurrencyUnits(item.unitPrice)) * comparableQty
        if (diffMinor > 0) currentSavingsMinor += diffMinor
        else if (diffMinor < 0) additionalCostMinor += Math.abs(diffMinor)
      }
    }
  }

  // Audit-only historical replacement activity (NEVER included in `verifiedSavings`!)
  const historicalSavingsMinor = session.replacementHistory.reduce((acc, rec) => {
    if (rec.currency === session.currency && typeof rec.savingsAmount === 'number' && rec.savingsAmount > 0) {
      return acc + toMinorCurrencyUnits(rec.savingsAmount)
    }
    return acc
  }, 0)

  const verifiedTotal = verifiedTotalMinor / 100
  let remainingBudget: number | null = null
  let overBudgetBy: number | null = null
  if (session.maxBudget !== null && Number.isFinite(session.maxBudget)) {
    const diffMinor = toMinorCurrencyUnits(session.maxBudget) - verifiedTotalMinor
    remainingBudget = Number((diffMinor / 100).toFixed(2))
    if (diffMinor < 0) overBudgetBy = Number((Math.abs(diffMinor) / 100).toFixed(2))
  }

  return {
    totalItems,
    verifiedTotal: Number(verifiedTotal.toFixed(2)),
    verifiedSavings: Number((currentSavingsMinor / 100).toFixed(2)),
    additionalCost: Number((additionalCostMinor / 100).toFixed(2)),
    historicalSavingsTotal: Number((historicalSavingsMinor / 100).toFixed(2)),
    remainingBudget,
    overBudgetBy,
    unpricedItemCount,
    mismatchedCurrencyCount,
    flaggedItemCount,
    withinBudget:
      unpricedItemCount === 0 &&
      mismatchedCurrencyCount === 0 &&
      flaggedItemCount === 0 &&
      (remainingBudget === null || remainingBudget >= 0),
  }
}

export function migrateLegacySession(raw: Record<string, unknown>): UnifiedShoppingSession | null {
  try {
    if ((raw.version === '2.3.11' || raw.version === '2.3.10' || raw.version === '2.3.9' || raw.version === '2.3.8' || raw.version === '2.3.7' || raw.version === '2.3.6' || raw.version === '2.3.5' || raw.version === '2.3.4' || raw.version === '2.3.3' || raw.version === '2.3.2' || raw.version === '2.3.1') && Array.isArray(raw.basket)) {
      const currency = (raw.currency as Currency) || 'AED'
      const constraints = Array.isArray(raw.constraints) ? (raw.constraints as Constraint[]) : []
      const maxBudget = typeof raw.maxBudget === 'number' && Number.isFinite(raw.maxBudget) ? raw.maxBudget : null
      const migratedBasket: BasketEntry[] = (raw.basket as Array<Record<string, unknown>>).map((b) => ({
        id: String(b.id || `bk_${b.productId}`),
        productId: String(b.productId || ''),
        name: String(b.name || 'Saved Product'),
        brand: b.brand ? String(b.brand) : undefined,
        barcode: b.barcode ? String(b.barcode) : undefined,
        imageUrl: b.imageUrl ? String(b.imageUrl) : undefined,
        ingredients: String(b.ingredients || ''),
        allergenStatement: String(b.allergenStatement || ''),
        labelComplete: Boolean(b.labelComplete),
        quantity: typeof b.quantity === 'number' && b.quantity >= 1 ? Math.round(b.quantity) : 1,
        unitPrice: typeof b.unitPrice === 'number' && Number.isFinite(b.unitPrice) ? b.unitPrice : null,
        currency: typeof b.currency === 'string' ? (b.currency as Currency) : null,
        priceStatus: (b.priceStatus as PriceEvidenceStatus) || 'PRICE_MISSING',
        priceSource: String(b.priceSource || 'Migrated session'),
        priceObservedAt: typeof b.priceObservedAt === 'string' ? b.priceObservedAt : null,
        evidenceSource: String(b.evidenceSource || 'Migrated session'),
        mode: (b.mode as ShoppingSessionMode) || 'LIVE_MODE',
        rootOriginalProductId: typeof b.rootOriginalProductId === 'string' ? b.rootOriginalProductId : undefined,
        rootOriginalName: typeof b.rootOriginalName === 'string' ? b.rootOriginalName : (typeof b.replacedFromName === 'string' ? b.replacedFromName : undefined),
        rootOriginalUnitPrice:
          typeof b.rootOriginalUnitPrice === 'number'
            ? b.rootOriginalUnitPrice
            : typeof b.replacedFromPrice === 'number'
            ? b.replacedFromPrice
            : null,
        rootOriginalCurrency:
          typeof b.rootOriginalCurrency === 'string'
            ? (b.rootOriginalCurrency as Currency)
            : typeof b.replacedFromPrice === 'number' && typeof b.currency === 'string'
            ? (b.currency as Currency)
            : null,
        originalBaselineQty: typeof b.originalBaselineQty === 'number' ? b.originalBaselineQty : 1,
        replacedFromName: typeof b.replacedFromName === 'string' ? b.replacedFromName : undefined,
        replacedFromPrice: typeof b.replacedFromPrice === 'number' ? b.replacedFromPrice : null,
        addedAt: String(b.addedAt || new Date().toISOString()),
      }))
      return {
        version: '2.3.11',
        sessionId: String(raw.sessionId || createOperationId('sess')),
        revision: (typeof raw.revision === 'number' ? raw.revision : 1),
        mode: (raw.mode as ShoppingSessionMode) || 'LIVE_MODE',
        activeProfileName: typeof raw.activeProfileName === 'string' ? raw.activeProfileName : 'Primary Shopper',
        region: typeof raw.region === 'string' ? raw.region : currency === 'AED' ? 'UAE (Dubai)' : 'Global',
        missionGoal: typeof raw.missionGoal === 'string' ? raw.missionGoal : '',
        currency,
        maxBudget,
        itemBudgetCap: typeof raw.itemBudgetCap === 'number' ? raw.itemBudgetCap : null,
        constraints,
        allowAdjacentFormats: Boolean(raw.allowAdjacentFormats),
        activeScannedProduct: (raw.activeScannedProduct as SwapProductInput) || null,
        basket: revalidateBasketAgainstConstraints(migratedBasket, constraints, currency),
        replacementHistory: Array.isArray(raw.replacementHistory) ? (raw.replacementHistory as ReplacementRecord[]) : [],
        processedOpIds: Array.isArray(raw.processedOpIds) ? (raw.processedOpIds as string[]) : [],
        agentEvents: Array.isArray(raw.agentEvents) ? (raw.agentEvents as GuardianEventRecord[]) : [],
        updatedAt: new Date().toISOString(),
      }
    }
  } catch {
    return null
  }
  return null
}

export function loadStoredSession(userId?: string | null): UnifiedShoppingSession | null {
  if (typeof window === 'undefined') return null
  try {
    const scopedKey = getScopedSessionStorageKey(userId)
    // Authenticated accounts ONLY load their own scoped key (prevents cross-account leakage!)
    const clean = typeof userId === 'string' ? userId.trim().replace(/[^a-zA-Z0-9_-]/g, '') : ''
    const raw = userId
      ? window.localStorage.getItem(scopedKey) ||
        (clean ? window.localStorage.getItem(`${LEGACY_SESSION_KEY_2310}_user_${clean}`) : null) ||
        (clean ? window.localStorage.getItem(`${LEGACY_SESSION_KEY_239}_user_${clean}`) : null) ||
        (clean ? window.localStorage.getItem(`${LEGACY_SESSION_KEY_238}_user_${clean}`) : null) ||
        (clean ? window.localStorage.getItem(`${LEGACY_SESSION_KEY_237}_user_${clean}`) : null)
      : window.localStorage.getItem(scopedKey) ||
        window.localStorage.getItem(SESSION_STORAGE_KEY) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_2310) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_239) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_238) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_237) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_236) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_235) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_234) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_233) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_232) ||
        window.localStorage.getItem(LEGACY_SESSION_KEY_231)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return migrateLegacySession(parsed)
  } catch {
    return null
  }
}

export function saveStoredSession(session: UnifiedShoppingSession, userId?: string | null, consented: boolean = true): boolean {
  if (typeof window === 'undefined' || !consented) return false
  try {
    window.localStorage.setItem(getScopedSessionStorageKey(userId), JSON.stringify(session))
    return true
  } catch {
    return false
  }
}
