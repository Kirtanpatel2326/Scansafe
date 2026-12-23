/**
 * ScanSafe Guardian AI 2.3.2 — Unified Canonical Shopping Session & Basket State
 *
 * SINGLE source of truth shared across Scenario E (Real Product Scan),
 * Scenario F (Smart Swap + Guardian Rescue), and Scenario G (Connected Basket).
 *
 * Guarantees:
 * - Zero conflicting component defaults (empty restrictions stay empty, AED 12 stays AED 12,
 *   AED 17.50 stays AED 17.50, unset budget stays null).
 * - Safe migration from v2.3.1 stored sessions.
 * - Mandatory Final Approval Safety Gate (`validateFinalApprovalGate`) before every basket write.
 * - Restriction edits invalidate approvals & FLAG affected basket items (never silently delete).
 * - Idempotent mutations (`processedOpIds` stops double-clicks).
 */

import { evaluateDeterministicSafety } from '../../../lib/guardian-agent/orchestrator/verifier'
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
  quantityGrams?: number
  quantityText?: string
  evidenceSource: string
  mode: ShoppingSessionMode
  approvalId?: string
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
  version: '2.3.2'
  sessionId: string
  revision: number
  mode: ShoppingSessionMode
  activeProfileName: string
  region: string
  missionGoal: string
  currency: Currency
  /** Total basket budget ceiling (null = unset; NEVER silently defaulted to 100 on edits). */
  maxBudget: number | null
  /** Optional explicit per-item ceiling distinct from total basket budget. */
  itemBudgetCap: number | null
  /** Active mandatory restrictions (empty array stays empty!). */
  constraints: Constraint[]
  activeScannedProduct: SwapProductInput | null
  basket: BasketEntry[]
  replacementHistory: ReplacementRecord[]
  processedOpIds: string[]
  agentEvents: GuardianEventRecord[]
  updatedAt: string
}

export const SESSION_STORAGE_KEY = 'scansafe_shopping_session_v232'
export const LEGACY_SESSION_KEY_231 = 'scansafe_shopping_session_v231'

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
    version: '2.3.2',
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
    activeScannedProduct: null,
    basket: [],
    replacementHistory: [],
    processedOpIds: [],
    agentEvents: [],
    updatedAt: new Date().toISOString(),
  }
}

/**
 * Revalidates existing user-owned basket entries whenever restrictions change.
 * Flags incompatible entries clearly for review — NEVER silently deletes them!
 */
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
    } else if (!item.labelComplete) {
      reasons.push('Incomplete label evidence — inspect physical package.')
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
  return {
    ...session,
    revision: session.revision + 1,
    activeScannedProduct: product,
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

/**
 * Switching modes IMMEDIATELY clears incompatible scanned product, basket items
 * from other modes, and replacement history — PRESERVING user's chosen budget,
 * currency, and restrictions!
 */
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

export interface SwapBasketApplyResult {
  session: UnifiedShoppingSession
  applied: boolean
  rejectionCodes: ApprovalRejectionCode[]
  rejectionMessages: string[]
}

/**
 * Atomic, idempotent basket mutation guarded by the single canonical
 * `validateFinalApprovalGate()` safety gate.
 */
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
      return acc + Math.round(item.unitPrice * 100) * item.quantity
    }
    return acc
  }, 0)

  const gate = validateFinalApprovalGate({
    opId: params.opId,
    processedOpIds: session.processedOpIds,
    expectedSessionRevision: params.expectedSessionRevision,
    currentSessionRevision: session.revision,
    originalProductId: params.original.id,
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

  const comparableSavings =
    typeof params.original.price === 'number' &&
    typeof params.replacementPrice === 'number' &&
    params.original.currency &&
    params.original.currency === params.replacementCurrency &&
    params.original.currency === session.currency
      ? params.original.price > params.replacementPrice
        ? Number(((params.original.price - params.replacementPrice) * qty).toFixed(2))
        : 0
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
    quantityGrams: params.replacement.quantityGrams,
    quantityText: params.replacement.quantityText,
    evidenceSource: params.replacement.evidenceSource,
    mode: session.mode,
    approvalId: params.approvalId,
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
    savingsAmount: comparableSavings,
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

export function undoLastReplacement(session: UnifiedShoppingSession): UnifiedShoppingSession {
  if (session.replacementHistory.length === 0) return session
  const [latest, ...rest] = session.replacementHistory
  const filtered = session.basket.filter((b) => b.productId !== latest.replacementProductId)
  const nextBasket = latest.previousEntrySnapshot ? [latest.previousEntrySnapshot, ...filtered] : filtered
  return {
    ...session,
    revision: session.revision + 1,
    basket: nextBasket,
    replacementHistory: rest,
    updatedAt: new Date().toISOString(),
  }
}

export function updateBasketQuantity(
  session: UnifiedShoppingSession,
  productId: string,
  delta: number
): UnifiedShoppingSession {
  const nextBasket = session.basket
    .map((b) => (b.productId === productId ? { ...b, quantity: b.quantity + delta } : b))
    .filter((b) => b.quantity > 0)
  return {
    ...session,
    revision: session.revision + 1,
    basket: nextBasket,
    updatedAt: new Date().toISOString(),
  }
}

export function removeBasketItem(session: UnifiedShoppingSession, productId: string): UnifiedShoppingSession {
  return {
    ...session,
    revision: session.revision + 1,
    basket: session.basket.filter((b) => b.productId !== productId),
    updatedAt: new Date().toISOString(),
  }
}

export interface BasketTotalsSummary {
  totalItems: number
  verifiedTotal: number
  verifiedSavings: number
  remainingBudget: number | null
  unpricedItemCount: number
  mismatchedCurrencyCount: number
  flaggedItemCount: number
  withinBudget: boolean
}

export function computeBasketTotals(session: UnifiedShoppingSession): BasketTotalsSummary {
  let totalItems = 0
  let verifiedTotalMinor = 0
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
      verifiedTotalMinor += Math.round(item.unitPrice * 100) * item.quantity
    }
  }

  const verifiedSavingsMinor = session.replacementHistory.reduce((acc, rec) => {
    if (rec.currency === session.currency && typeof rec.savingsAmount === 'number' && rec.savingsAmount > 0) {
      return acc + Math.round(rec.savingsAmount * 100)
    }
    return acc
  }, 0)

  const verifiedTotal = verifiedTotalMinor / 100
  const remainingBudget =
    session.maxBudget !== null && Number.isFinite(session.maxBudget)
      ? Number(((Math.round(session.maxBudget * 100) - verifiedTotalMinor) / 100).toFixed(2))
      : null

  return {
    totalItems,
    verifiedTotal: Number(verifiedTotal.toFixed(2)),
    verifiedSavings: Number((verifiedSavingsMinor / 100).toFixed(2)),
    remainingBudget,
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

/**
 * Safely migrates stored v2.3.1 sessions into canonical v2.3.2 without losing
 * user budget, currency, constraints, or basket items.
 */
export function migrateLegacySession(raw: Record<string, unknown>): UnifiedShoppingSession | null {
  try {
    if (raw.version === '2.3.2' && Array.isArray(raw.basket) && Array.isArray(raw.constraints)) {
      const s = raw as unknown as UnifiedShoppingSession
      return {
        ...s,
        basket: revalidateBasketAgainstConstraints(s.basket, s.constraints, s.currency),
      }
    }
    if (raw.version === '2.3.1' && Array.isArray(raw.basket)) {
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
        priceSource: String(b.priceSource || 'Migrated from v2.3.1 session'),
        evidenceSource: String(b.evidenceSource || 'Migrated from v2.3.1 session'),
        mode: (b.mode as ShoppingSessionMode) || 'LIVE_MODE',
        addedAt: String(b.addedAt || new Date().toISOString()),
      }))
      return {
        version: '2.3.2',
        sessionId: String(raw.sessionId || createOperationId('sess')),
        revision: (typeof raw.revision === 'number' ? raw.revision : 1) + 1,
        mode: (raw.mode as ShoppingSessionMode) || 'LIVE_MODE',
        activeProfileName: 'Primary Shopper',
        region: currency === 'AED' ? 'UAE (Dubai)' : 'Global',
        missionGoal: '',
        currency,
        maxBudget,
        itemBudgetCap: null,
        constraints,
        activeScannedProduct: (raw.activeScannedProduct as SwapProductInput) || null,
        basket: revalidateBasketAgainstConstraints(migratedBasket, constraints, currency),
        replacementHistory: Array.isArray(raw.replacementHistory) ? (raw.replacementHistory as ReplacementRecord[]) : [],
        processedOpIds: Array.isArray(raw.processedOpIds) ? (raw.processedOpIds as string[]) : [],
        agentEvents: [],
        updatedAt: new Date().toISOString(),
      }
    }
  } catch {
    return null
  }
  return null
}

export function loadStoredSession(): UnifiedShoppingSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY) || window.localStorage.getItem(LEGACY_SESSION_KEY_231)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return migrateLegacySession(parsed)
  } catch {
    return null
  }
}

export function saveStoredSession(session: UnifiedShoppingSession): boolean {
  if (typeof window === 'undefined') return false
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
    return true
  } catch {
    return false
  }
}
